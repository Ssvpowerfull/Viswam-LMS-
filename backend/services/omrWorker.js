import { spawn } from 'child_process';
import path from 'path';

import { SCANNER_DIR, TEMPLATE_PATH, pythonSpawnArgs } from './omrPythonEnv.js';

const WORKER_SCRIPT = path.join(SCANNER_DIR, 'omr_worker.py');

/** Backoff schedule for respawn attempts after a crash. */
const RESPAWN_BACKOFF_MS = [250, 500, 1000, 2000];
/** A run this stable resets the backoff schedule back to the start. */
const HEALTHY_RUN_RESET_MS = 30000;

let child = null;
let stdoutBuf = '';
const pending = new Map(); // id -> { resolve, timer }
let nextId = 1;
let respawnAttempt = 0;
let respawnTimer = null;
let healthyTimer = null;
let starting = false;

function rejectAllPending(reason) {
  for (const [, entry] of pending) {
    clearTimeout(entry.timer);
    entry.resolve({ ok: false, error: reason });
  }
  pending.clear();
}

function scheduleRespawn() {
  if (respawnTimer) return;
  const delay = RESPAWN_BACKOFF_MS[Math.min(respawnAttempt, RESPAWN_BACKOFF_MS.length - 1)];
  respawnAttempt += 1;
  respawnTimer = setTimeout(() => {
    respawnTimer = null;
    startWorker();
  }, delay);
}

function startWorker() {
  if (starting || (child && !child.killed)) return;
  starting = true;

  const { bin, args } = pythonSpawnArgs([WORKER_SCRIPT]);
  let proc;
  try {
    proc = spawn(bin, args, { windowsHide: true });
  } catch {
    starting = false;
    scheduleRespawn();
    return;
  }

  child = proc;
  stdoutBuf = '';
  starting = false;

  if (healthyTimer) clearTimeout(healthyTimer);
  healthyTimer = setTimeout(() => {
    respawnAttempt = 0;
  }, HEALTHY_RUN_RESET_MS);

  proc.stderr.on('data', (chunk) => {
    // Worker's stderr carries [omr-debug]/[omr-trace] prints (see
    // omr_processor.py / scanner.py) — surface them so the warm-worker path
    // (the default, healthy path) isn't a debugging black hole.
    process.stderr.write(chunk);
  });

  proc.stdout.on('data', (chunk) => {
    stdoutBuf += chunk.toString('utf8');
    let idx;
    // eslint-disable-next-line no-cond-assign
    while ((idx = stdoutBuf.indexOf('\n')) >= 0) {
      const line = stdoutBuf.slice(0, idx).trim();
      stdoutBuf = stdoutBuf.slice(idx + 1);
      if (!line) continue;
      let parsed;
      try {
        parsed = JSON.parse(line);
      } catch {
        continue; // malformed line — drop it, worker keeps running
      }
      const entry = pending.get(parsed.id);
      if (!entry) continue;
      pending.delete(parsed.id);
      clearTimeout(entry.timer);
      entry.resolve(parsed);
    }
  });

  proc.on('error', () => {});

  proc.on('exit', () => {
    if (child === proc) child = null;
    if (healthyTimer) clearTimeout(healthyTimer);
    rejectAllPending('OMR worker process exited');
    scheduleRespawn();
  });
}

/** Cheap sync check so callers can decide worker vs. cold-spawn fallback. */
export function isWorkerHealthy() {
  return Boolean(child && !child.killed);
}

function sendRequest(payload, timeoutMs) {
  return new Promise((resolve) => {
    if (!isWorkerHealthy()) {
      resolve({ ok: false, error: 'OMR worker not available' });
      return;
    }
    const id = nextId++;
    const timer = setTimeout(() => {
      pending.delete(id);
      resolve({ ok: false, error: 'OMR worker request timed out' });
    }, timeoutMs);
    pending.set(id, { resolve, timer });
    try {
      child.stdin.write(`${JSON.stringify({ id, ...payload })}\n`);
    } catch (err) {
      clearTimeout(timer);
      pending.delete(id);
      resolve({ ok: false, error: `Failed to write to OMR worker: ${err.message}` });
    }
  });
}

/** Warm-worker "detect" — the live camera loop's cheap per-frame check.
 * Never persists a file. Never throws. */
export function detectLiveViaWorker(imagePath, timeoutMs) {
  return sendRequest({ mode: 'detect', image_path: imagePath }, timeoutMs);
}

/** Warm-worker "process" — the full pipeline, same shape as
 * omrScanService.js's processOmrSheet(). Never throws. */
export function processViaWorker(
  imagePath,
  { manualQuad, correctedOutputPath, rollLength, rollAlignment, totalQuestions } = {},
  timeoutMs,
) {
  return sendRequest(
    {
      mode: 'process',
      image_path: imagePath,
      template_path: TEMPLATE_PATH,
      manual_quad: Array.isArray(manualQuad) && manualQuad.length === 4 ? manualQuad : null,
      save_corrected_path: correctedOutputPath || null,
      roll_length: Number.isInteger(rollLength) ? rollLength : null,
      roll_alignment: rollAlignment === 'right' ? 'right' : 'left',
      total_questions: Number.isInteger(totalQuestions) ? totalQuestions : null,
    },
    timeoutMs,
  );
}

// Start eagerly at module load so the first real request doesn't pay the
// cold-start cost — the whole point of this module.
startWorker();
