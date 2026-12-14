import { spawn } from 'child_process';
import fs from 'fs';

import { SCANNER_DIR, SCANNER_SCRIPT, TEMPLATE_PATH, pythonSpawnArgs, resetPythonBinCache } from './omrPythonEnv.js';
import { detectLiveViaWorker, isWorkerHealthy, processViaWorker } from './omrWorker.js';

export { SCANNER_DIR, TEMPLATE_PATH };

/** Physical bubble labels printed on the sheet, in on-page order. Kept in
 * sync with backend/scripts/omr/omr_template.json. */
export const OMR_PROGRAM_LABELS = ['Eduapt', 'Risers+', 'Winners+', 'Prime+', 'Risers 1.0', 'Winners 1.0'];
export const OMR_TEST_NAME_LABELS = ['OT-1', 'OT-2', 'OT-3', 'OT-4', 'COT-1', 'COT-2', 'GT-1'];

// Raised from 20s: _localize_best_orientation can now spend up to 2 extra
// SIFT-feature attempts (~3-4s each) rescuing photos where legacy corner
// detection can't confidently place any of the 4 rotation candidates (see
// its docstring in omr/scanner.py) — measured worst case ~17s on a real
// low-quality capture, too close to the old 20s ceiling for safety margin
// on slower hardware. Mobile's fetch() has no client-side timeout, so this
// is safe to raise without a corresponding client-side change.
const PROCESS_TIMEOUT_MS = 30000;
const DETECT_TIMEOUT_MS = 4000;

let availabilityCache = null;

/** Cheap one-time check so callers can short-circuit with a clear error
 * instead of waiting out a spawn ENOENT on every single sheet. */
export function isScannerAvailable() {
  if (availabilityCache != null) return availabilityCache;
  availabilityCache = fs.existsSync(SCANNER_SCRIPT) && fs.existsSync(TEMPLATE_PATH);
  return availabilityCache;
}

/**
 * Spawns omr_scanner.py and parses its JSON stdout. Never throws — always
 * resolves to { ok: true, ...fields } or { ok: false, error }.
 */
function runScanner(imagePath, extraArgs, timeoutMs, { retried = false } = {}) {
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
      if (!retried && err?.code === 'ENOENT') {
        resetPythonBinCache();
        resolve(runScanner(imagePath, extraArgs, timeoutMs, { retried: true }));
        return;
      }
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
      // Stale absolute path (common after Python reinstall) — re-probe once.
      if (!retried && err?.code === 'ENOENT') {
        settled = true;
        clearTimeout(timer);
        resetPythonBinCache();
        resolve(runScanner(imagePath, extraArgs, timeoutMs, { retried: true }));
        return;
      }
      settled = true;
      clearTimeout(timer);
      const hint = err.code === 'ENOENT' ? ` (is "${pythonBin}" installed and on PATH?)` : '';
      resolve({ ok: false, error: `Failed to run OMR scanner: ${err.message}${hint}` });
    });

    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);

      // Cold-spawn stderr carries [omr-debug]/[omr-trace] prints too — echo
      // them regardless of outcome, not just on the no-output failure path.
      if (stderr.trim()) process.stderr.write(stderr);

      const jsonLine = stdout.trim().split('\n').filter(Boolean).pop();
      if (!jsonLine) {
        const stderrText = stderr.trim().slice(0, 500);
        const storeHint =
          /python was not found|microsoft store|app execution aliases/i.test(stderrText)
            ? ' Set OMR_PYTHON_BIN to your real Python path (use forward slashes), e.g. C:/Users/YOU/AppData/Local/Programs/Python/Python312/python.exe.'
            : '';
        resolve({
          ok: false,
          error: `OMR scanner produced no output (exit ${code}). ${stderrText}${storeHint}`,
        });
        return;
      }
      try {
        resolve(JSON.parse(jsonLine));
      } catch {
        resolve({ ok: false, error: `OMR scanner returned invalid JSON: ${jsonLine.slice(0, 300)}` });
      }
    });
  });
}

/**
 * Cheap live-detection check for the camera's live overlay loop. Never
 * persists any file. Prefers the warm worker; falls back to a cold spawn
 * when the worker is unavailable.
 */
export async function detectLive(imagePath) {
  if (isWorkerHealthy()) {
    const result = await detectLiveViaWorker(imagePath, DETECT_TIMEOUT_MS);
    if (result && result.ok !== false) return result;
  }
  return runScanner(imagePath, ['--mode', 'detect'], DETECT_TIMEOUT_MS);
}

/**
 * The full pipeline — perspective-correct, template-align, enhance,
 * read roll number + bubbles, validate, assemble results. Used identically
 * for camera captures and gallery uploads; `manualQuad` (4 normalized
 * [x,y] points) replaces automatic document detection when supplied.
 */
export async function processOmrSheet(
  imagePath,
  { manualQuad, correctedOutputPath, rollLength, rollAlignment, totalQuestions, onProgress } = {},
) {
  const manualQuadArg = Array.isArray(manualQuad) && manualQuad.length === 4
    ? manualQuad.map(([x, y]) => `${x},${y}`).join(',')
    : null;

  if (isWorkerHealthy()) {
    console.log('[omr-debug] PROCESS_START path=warm-worker');
    const result = await processViaWorker(
      imagePath,
      { manualQuad: manualQuadArg ? manualQuad : null, correctedOutputPath, rollLength, rollAlignment, totalQuestions, onProgress },
      PROCESS_TIMEOUT_MS,
    );
    console.log(
      `[omr-debug] WORKER_RESULT ok=${result?.ok} status=${result?.status ?? '-'} error=${result?.error ?? '-'}`
        + ` timings=${JSON.stringify(result?.timings ?? null)}`, // OMR-05: per-stage ms, cold = first job of this worker
    );
    const workerError = String(result?.error || '');
    const infrastructureFailure =
      !result ||
      workerError === 'OMR worker not available' ||
      workerError === 'OMR worker process exited' ||
      workerError.startsWith('Failed to write to OMR worker:');
    // A timeout is returned for explicit job retry, rather than immediately
    // repeating the same expensive image in another 30-second process.
    // A valid scanner rejection (bad corners, unreadable roll, etc.) is a
    // completed result. Running the same image again in a cold Python process
    // only doubles the teacher's wait and cannot improve that deterministic
    // result. Cold fallback is reserved for worker infrastructure failures.
    if (!infrastructureFailure) return result;
    console.log('[omr-debug] WORKER_INFRA_FAILURE_FALLING_BACK_TO_COLD_SPAWN');
  }

  console.log('[omr-debug] PROCESS_START path=cold-spawn');
  const extraArgs = [];
  if (manualQuadArg) extraArgs.push('--manual-quad', manualQuadArg);
  if (correctedOutputPath) extraArgs.push('--save-corrected', correctedOutputPath);
  if (Number.isInteger(rollLength)) extraArgs.push('--roll-length', String(rollLength));
  if (rollAlignment === 'right') extraArgs.push('--roll-alignment', 'right');
  if (Number.isInteger(totalQuestions)) extraArgs.push('--total-questions', String(totalQuestions));
  const coldStarted = Date.now();
  const coldResult = await runScanner(imagePath, extraArgs, PROCESS_TIMEOUT_MS);
  console.log(
    `[omr-debug] COLD_SPAWN_RESULT ok=${coldResult?.ok} status=${coldResult?.status ?? '-'} error=${coldResult?.error ?? '-'}`
      + ` totalMs=${Date.now() - coldStarted}`, // OMR-05: includes Python start-up
  );
  return coldResult;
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
