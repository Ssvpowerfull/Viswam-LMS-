import { spawn, spawnSync } from 'child_process';
import path from 'path';
import fs from 'fs';
import os from 'os';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const SCANNER_DIR = path.join(__dirname, '../scripts/omr');
const SCANNER_SCRIPT = path.join(SCANNER_DIR, 'omr_scanner.py');
const TEMPLATE_PATH = path.join(SCANNER_DIR, 'omr_template.json');

/** Physical bubble labels printed on the sheet, in on-page order. Kept in
 * sync with backend/scripts/omr/omr_template.json — used by callers that
 * need the fixed option lists without invoking Python (e.g. building the
 * Super Admin Program/Test Name pickers). */
export const OMR_PROGRAM_LABELS = ['Eduapt', 'Risers+', 'Winners+', 'Prime+', 'Risers 1.0', 'Winners 1.0'];
export const OMR_TEST_NAME_LABELS = ['OT-1', 'OT-2', 'OT-3', 'OT-4', 'COT-1', 'COT-2', 'GT-1'];

const SCAN_TIMEOUT_MS = 60000;
const QUICK_CHECK_TIMEOUT_MS = 12000;

let resolvedPythonBin = null;

/** Windows Store `python.exe` stubs live under WindowsApps and exit 9009
 * when Python isn't installed from the Store — skip those. */
function isWindowsStorePythonStub(binPath) {
  const normalized = String(binPath || '').toLowerCase().replace(/\//g, '\\');
  return normalized.includes('\\windowsapps\\');
}

function pythonLooksUsable(binPath) {
  if (!binPath) return false;
  if (process.platform === 'win32' && isWindowsStorePythonStub(binPath)) return false;
  try {
    const probe = spawnSync(binPath, ['-c', 'import cv2,numpy; print("ok")'], {
      encoding: 'utf8',
      windowsHide: true,
      timeout: 8000,
    });
    return probe.status === 0 && String(probe.stdout || '').includes('ok');
  } catch {
    return false;
  }
}

function candidatePythonBins() {
  const out = [];
  const push = (value) => {
    const v = String(value || '').trim();
    if (v && !out.includes(v)) out.push(v);
  };

  push(process.env.OMR_PYTHON_BIN);
  push(process.env.PYTHON_BIN);

  if (process.platform === 'win32') {
    const local = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    const programFiles = process.env.ProgramFiles || 'C:\\Program Files';
    const roots = [
      path.join(local, 'Programs', 'Python'),
      path.join(programFiles, 'Python'),
      path.join(programFiles, 'Python312'),
      path.join(programFiles, 'Python311'),
      path.join(programFiles, 'Python310'),
    ];
    for (const root of roots) {
      if (!fs.existsSync(root)) continue;
      try {
        const entries = fs.readdirSync(root, { withFileTypes: true });
        // Prefer higher versions first when scanning Python3xx folders.
        const dirs = entries
          .filter((e) => e.isDirectory() && /^Python3\d+/i.test(e.name))
          .map((e) => e.name)
          .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
        for (const dir of dirs) {
          push(path.join(root, dir, 'python.exe'));
        }
        push(path.join(root, 'python.exe'));
      } catch {
        /* ignore unreadable roots */
      }
    }
    push('py');
    push('python');
    push('python3');
  } else {
    push('python3');
    push('python');
  }

  return out;
}

function resolvePythonBin() {
  if (resolvedPythonBin) return resolvedPythonBin;

  for (const candidate of candidatePythonBins()) {
    if (candidate === 'py') {
      // Windows Python launcher — prefer 3.x explicitly.
      try {
        const probe = spawnSync('py', ['-3', '-c', 'import cv2,numpy; print("ok")'], {
          encoding: 'utf8',
          windowsHide: true,
          timeout: 8000,
        });
        if (probe.status === 0 && String(probe.stdout || '').includes('ok')) {
          resolvedPythonBin = 'py';
          return resolvedPythonBin;
        }
      } catch {
        /* continue */
      }
      continue;
    }

    if (pythonLooksUsable(candidate)) {
      resolvedPythonBin = candidate;
      return resolvedPythonBin;
    }
  }

  // Last resort: whatever PATH says (may still be the Store stub on Windows).
  resolvedPythonBin =
    process.env.OMR_PYTHON_BIN ||
    process.env.PYTHON_BIN ||
    (process.platform === 'win32' ? 'python' : 'python3');
  return resolvedPythonBin;
}

function pythonSpawnArgs(scriptArgs) {
  const bin = resolvePythonBin();
  if (bin === 'py') return { bin: 'py', args: ['-3', ...scriptArgs] };
  return { bin, args: scriptArgs };
}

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
 */
export function scanOmrSheet(imagePath, correctedOutputPath) {
  const extraArgs = correctedOutputPath ? ['--save-corrected', correctedOutputPath] : [];
  return runScanner(imagePath, extraArgs, SCAN_TIMEOUT_MS);
}

/**
 * Fast per-frame check (document/corner detection + blur/lighting only, no
 * bubble read) for the live auto-capture polling loop. When
 * `correctedOutputPath` is set, also writes the Adobe-style perspective crop.
 * Never throws.
 */
export function quickCheckOmrSheet(imagePath, correctedOutputPath) {
  const extraArgs = ['--mode', 'quick'];
  if (correctedOutputPath) extraArgs.push('--save-corrected', correctedOutputPath);
  return runScanner(imagePath, extraArgs, QUICK_CHECK_TIMEOUT_MS);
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
