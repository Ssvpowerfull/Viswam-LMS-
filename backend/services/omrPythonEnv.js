import { spawnSync } from 'child_process';
import path from 'path';
import fs from 'fs';
import os from 'os';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// omrWorker starts at import time (before index.js dotenv). Load .env here so
// OMR_PYTHON_BIN is available when resolvePythonBin() first runs.
dotenv.config({ path: path.join(__dirname, '../.env') });

export const SCANNER_DIR = path.join(__dirname, '../scripts/omr');
export const SCANNER_SCRIPT = path.join(SCANNER_DIR, 'omr_scanner.py');
export const TEMPLATE_PATH = path.join(SCANNER_DIR, 'omr_template.json');

let resolvedPythonBin = null;

/** Windows Store `python.exe` stubs live under WindowsApps and exit 9009
 * when Python isn't installed from the Store — skip those. */
function isWindowsStorePythonStub(binPath) {
  const normalized = String(binPath || '').toLowerCase().replace(/\//g, '\\');
  return normalized.includes('\\windowsapps\\');
}

/** Normalize env paths (forward slashes / quoted values from .env). */
function normalizeBinPath(value) {
  let v = String(value || '').trim().replace(/^["']|["']$/g, '');
  if (!v) return '';
  // dotenv can mangle unquoted Windows backslashes — accept forward slashes.
  if (/^[A-Za-z]:[\\/]/.test(v) || v.startsWith('\\\\') || v.startsWith('/')) {
    try {
      v = path.normalize(v);
    } catch {
      /* keep raw */
    }
  }
  return v;
}

function pathExistsAsFile(binPath) {
  const v = String(binPath || '');
  // Named commands on PATH (py / python) are not absolute files.
  if (!v.includes('\\') && !v.includes('/') && !/^[A-Za-z]:/.test(v)) return true;
  try {
    return fs.existsSync(v) && fs.statSync(v).isFile();
  } catch {
    return false;
  }
}

function pythonLooksUsable(binPath) {
  if (!binPath) return false;
  if (process.platform === 'win32' && isWindowsStorePythonStub(binPath)) return false;
  if (!pathExistsAsFile(binPath)) return false;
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
    const v = normalizeBinPath(value);
    if (v && !out.includes(v)) out.push(v);
  };

  // On Windows prefer the launcher first — absolute Python312 paths often go
  // missing after reinstalls and then surface as spawn ENOENT in the app.
  if (process.platform === 'win32') {
    push('py');
  }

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
    push('python');
    push('python3');
  } else {
    // Prefer the DigitalOcean OMR venv when present (production droplet).
    push('/opt/omr-venv/bin/python');
    push('/opt/omr-venv/bin/python3');
    push('python3');
    push('python');
  }

  return out;
}

export function resolvePythonBin() {
  if (resolvedPythonBin) return resolvedPythonBin;

  for (const candidate of candidatePythonBins()) {
    if (candidate === 'py') {
      try {
        const probe = spawnSync('py', ['-3', '-c', 'import cv2,numpy; print("ok")'], {
          encoding: 'utf8',
          windowsHide: true,
          timeout: 8000,
        });
        if (probe.status === 0 && String(probe.stdout || '').includes('ok')) {
          resolvedPythonBin = 'py';
          console.log('[omr-python] using launcher: py -3');
          return resolvedPythonBin;
        }
      } catch {
        /* continue */
      }
      continue;
    }

    if (pythonLooksUsable(candidate)) {
      resolvedPythonBin = candidate;
      console.log(`[omr-python] using: ${candidate}`);
      return resolvedPythonBin;
    }
  }

  // Last resort: named command only (never a missing absolute path → ENOENT).
  resolvedPythonBin = process.platform === 'win32' ? 'py' : 'python3';
  console.warn(`[omr-python] fallback (unverified): ${resolvedPythonBin}`);
  return resolvedPythonBin;
}

/** Clear cached bin after spawn ENOENT so the next request re-probes. */
export function resetPythonBinCache() {
  resolvedPythonBin = null;
}

export function pythonSpawnArgs(scriptArgs) {
  const bin = resolvePythonBin();
  if (bin === 'py') return { bin: 'py', args: ['-3', ...scriptArgs] };
  return { bin, args: scriptArgs };
}
