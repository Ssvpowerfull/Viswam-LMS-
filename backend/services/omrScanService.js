import { spawn } from 'child_process';
import fs from 'fs';

import { SCANNER_DIR, SCANNER_SCRIPT, TEMPLATE_PATH, pythonSpawnArgs } from './omrPythonEnv.js';
import { isWorkerHealthy, quickCheckViaWorker, peekViaWorker } from './omrWorker.js';

export { SCANNER_DIR, TEMPLATE_PATH };

/** Physical bubble labels printed on the sheet, in on-page order. Kept in
 * sync with backend/scripts/omr/omr_template.json — used by callers that
 * need the fixed option lists without invoking Python (e.g. building the
 * Super Admin Program/Test Name pickers). */
export const OMR_PROGRAM_LABELS = ['Eduapt', 'Risers+', 'Winners+', 'Prime+', 'Risers 1.0', 'Winners 1.0'];
export const OMR_TEST_NAME_LABELS = ['OT-1', 'OT-2', 'OT-3', 'OT-4', 'COT-1', 'COT-2', 'GT-1'];

const SCAN_TIMEOUT_MS = 60000;
const QUICK_CHECK_TIMEOUT_MS = 12000;
// A peek that's still running after this long is stale anyway — a newer
// peek from the live framing loop will supersede it within ~750ms.
const PEEK_TIMEOUT_MS = 4000;

let availabilityCache = null;

/** Cheap one-time check so callers can short-circuit with a clear error
 * instead of waiting out a spawn ENOENT on every single sheet. */
export function isScannerAvailable() {
  if (availabilityCache != null) return availabilityCache;
  availabilityCache = fs.existsSync(SCANNER_SCRIPT) && fs.existsSync(TEMPLATE_PATH);
  return availabilityCache;
}

/**
 * Spawns omr_scanner.py against an uploaded sheet image and parses its JSON
 * stdout. Never throws — always resolves to { ok: true, ...fields } or
 * { ok: false, error }, so callers can fall back to manual entry.
 */
function runScanner(imagePath, extraArgs, timeoutMs) {
  return new Promise((resolve) => {
    if (!isScannerAvailable()) {
      resolve({ ok: false, error: 'OMR scanner script not available on this server' });
      return;
    }
    if (!imagePath || !fs.existsSync(imagePath)) {
      resolve({ ok: false, error: `Sheet image not found: ${imagePath}` });
      return;
    }

    const scriptArgs = [SCANNER_SCRIPT, imagePath, '--template', TEMPLATE_PATH, ...extraArgs];
    const { bin: pythonBin, args } = pythonSpawnArgs(scriptArgs);
    let child;
    try {
      child = spawn(pythonBin, args, { windowsHide: true });
    } catch (err) {
      resolve({ ok: false, error: `Failed to start Python (${pythonBin}): ${err.message}` });
      return;
    }

    let stdout = '';
    let stderr = '';
    let settled = false;

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      child.kill('SIGKILL');
      resolve({ ok: false, error: 'OMR scan timed out' });
    }, timeoutMs);

    child.stdout.on('data', (d) => {
      stdout += d.toString('utf8');
    });
    child.stderr.on('data', (d) => {
      stderr += d.toString('utf8');
    });

    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const hint = err.code === 'ENOENT' ? ` (is "${pythonBin}" installed and on PATH?)` : '';
      resolve({ ok: false, error: `Failed to run OMR scanner: ${err.message}${hint}` });
    });

    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);

      const jsonLine = stdout.trim().split('\n').filter(Boolean).pop();
      if (!jsonLine) {
        const stderrText = stderr.trim().slice(0, 500);
        const storeHint =
          /python was not found|microsoft store|app execution aliases/i.test(stderrText)
            ? ' Set OMR_PYTHON_BIN to your real Python path (e.g. %LOCALAPPDATA%\\Programs\\Python\\Python312\\python.exe).'
            : '';
        resolve({
          ok: false,
          error: `OMR scanner produced no output (exit ${code}). ${stderrText}${storeHint}`,
        });
        return;
      }
      try {
        const parsed = JSON.parse(jsonLine);
        resolve(parsed);
      } catch {
        resolve({ ok: false, error: `OMR scanner returned invalid JSON: ${jsonLine.slice(0, 300)}` });
      }
    });
  });
}

/**
 * Full bubble-sheet read: roll number, program, test name, all 100 answers.
 * Never throws — see runScanner().
 * Used by BOTH gallery upload and camera (after camera-prep). Do not change
 * recognition behaviour here for camera-only work.
 */
export function scanOmrSheet(imagePath, correctedOutputPath) {
  const extraArgs = correctedOutputPath ? ['--save-corrected', correctedOutputPath] : [];
  return runScanner(imagePath, extraArgs, SCAN_TIMEOUT_MS);
}

/**
 * Camera-only: Adobe Scan document prep → flat whitened JPEG.
 * Gallery/upload must never call this. On failure, do NOT run OMR.
 */
export function prepareCameraOmrSheet(imagePath, preparedOutputPath) {
  if (!preparedOutputPath) {
    return Promise.resolve({
      ok: false,
      error: 'Scan quality is too low. Please scan again.',
      status: 'error',
    });
  }
  const extraArgs = ['--mode', 'camera-prep', '--save-corrected', preparedOutputPath];
  return runScanner(imagePath, extraArgs, SCAN_TIMEOUT_MS);
}

/**
 * Fast per-frame check (document/corner detection + blur/lighting only, no
 * bubble read) for the live auto-capture polling loop. When
 * `correctedOutputPath` is set, also writes the Adobe-style perspective crop.
 * Never throws.
 *
 * Prefers the warm worker (backend/services/omrWorker.js — a single
 * long-lived Python process, avoiding per-call interpreter/cv2/numpy import
 * cost) when it's healthy; falls back to the existing cold-spawn path
 * unchanged otherwise, so nothing regresses if the worker is unavailable.
 */
export async function quickCheckOmrSheet(imagePath, correctedOutputPath) {
  if (isWorkerHealthy()) {
    const result = await quickCheckViaWorker(imagePath, correctedOutputPath, QUICK_CHECK_TIMEOUT_MS);
    // ok:false only means the worker call itself failed (unavailable, timed
    // out, crashed mid-request) — any completed check (ready/dark/blurry/...)
    // resolves with ok:true and should NOT fall through to a redundant
    // cold-spawn re-check.
    if (result && result.ok !== false) return result;
  }
  const extraArgs = ['--mode', 'quick'];
  if (correctedOutputPath) extraArgs.push('--save-corrected', correctedOutputPath);
  return runScanner(imagePath, extraArgs, QUICK_CHECK_TIMEOUT_MS);
}

/**
 * Cheap per-frame check for the live camera framing loop — no crop file is
 * ever produced (peeks are thrown-away frames, most will never be the
 * accepted one). Prefers the warm worker; falls back to cold-spawn
 * `--mode peek` unchanged if the worker is unavailable. Never throws.
 */
export async function peekOmrSheet(imagePath) {
  if (isWorkerHealthy()) {
    const result = await peekViaWorker(imagePath, PEEK_TIMEOUT_MS);
    if (result && result.ok !== false) return result;
  }
  return runScanner(imagePath, ['--mode', 'peek'], PEEK_TIMEOUT_MS);
}

/** Normalizes a scanned/typed program label against the fixed sheet options. */
export function normalizeProgramLabel(value) {
  const v = String(value || '').trim().toLowerCase();
  if (!v) return null;
  return OMR_PROGRAM_LABELS.find((label) => label.toLowerCase() === v) || null;
}

/** Normalizes a scanned/typed test-name label against the fixed sheet options. */
export function normalizeTestNameLabel(value) {
  const v = String(value || '').trim().toLowerCase().replace(/\s+/g, '');
  if (!v) return null;
  return (
    OMR_TEST_NAME_LABELS.find((label) => label.toLowerCase().replace(/\s+/g, '') === v) || null
  );
}
