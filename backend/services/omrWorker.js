import { spawn } from 'node:child_process';
import path from 'node:path';
import { SCANNER_DIR, TEMPLATE_PATH, pythonSpawnArgs } from './omrPythonEnv.js';

// One dedicated detection process and a bounded recognition pool. Requests
// wait in JS, not Python stdin: timeout starts only when a worker accepts work.
function createWorker() {
  let child = null, pending = null, buffer = '', nextId = 0, restarting = false, closed = false;
  const queue = [];
  function start() {
    if (child || restarting || closed) return;
    const { bin, args } = pythonSpawnArgs([path.join(SCANNER_DIR, 'omr_worker.py')]);
    const proc = spawn(bin, args, { windowsHide: true,
      env: { ...process.env, OMP_NUM_THREADS: '1', OPENBLAS_NUM_THREADS: '1' } });
    child = proc;
    buffer = '';
    proc.stdin.on('error', () => proc.kill());
    proc.stderr.on('data', chunk => process.stderr.write(chunk));
    proc.stdout.on('data', chunk => {
      buffer += chunk;
      let index;
      while ((index = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, index); buffer = buffer.slice(index + 1);
        let value;
        try { value = JSON.parse(line); } catch { continue; }
        if (!pending || value.id !== pending.id) continue;
        if (value.event === 'progress') { pending.onProgress?.(value.progress, value.stage); continue; }
        const entry = pending; pending = null;
        clearTimeout(entry.timer); entry.resolve(value); pump();
      }
    });
    const exited = () => {
      if (child !== proc) return;
      child = null;
      if (pending) { clearTimeout(pending.timer); pending.resolve({ ok: false, error: 'OMR worker process exited' }); pending = null; }
      if (closed) return;
      restarting = true;
      const timer = setTimeout(() => { restarting = false; start(); pump(); }, 1000);
      timer.unref();
    };
    proc.on('error', exited);
    proc.on('exit', exited);
    pump();
  }
  function pump() {
    if (pending || !child || child.killed || !queue.length) return;
    const entry = queue.shift();
    pending = entry;
    entry.timer = setTimeout(() => {
      if (pending !== entry) return;
      pending = null;
      entry.resolve({ ok: false, error: 'OMR worker request timed out' });
      child?.kill(); // A timed-out computation must not continue occupying the worker.
    }, entry.timeoutMs);
    child.stdin.write(`${JSON.stringify({ id: entry.id, ...entry.payload })}\n`, error => {
      if (error && pending === entry) child?.kill();
    });
  }
  start();
  return {
    healthy: () => Boolean(child && !child.killed && !closed),
    close() {
      closed = true;
      for (const entry of queue.splice(0)) entry.resolve({ ok: false, error: 'OMR worker stopped' });
      child?.kill();
    },
    load: () => queue.length + (pending ? 1 : 0),
    request(payload, timeoutMs, onProgress) {
      if (closed) return Promise.resolve({ ok: false, error: 'OMR worker stopped' });
      if (queue.length >= 32) return Promise.resolve({ ok: false, error: 'OMR worker queue full' });
      return new Promise(resolve => {
        queue.push({ id: ++nextId, payload, timeoutMs, onProgress, resolve });
        start(); pump();
      });
    },
  };
}
const detector = createWorker();
const processors = Array.from({ length: Math.max(1, Math.min(4, Number(process.env.OMR_JOB_CONCURRENCY) || 2)) }, createWorker);
export function closeOmrWorkers() { detector.close(); processors.forEach(worker => worker.close()); }
export function isWorkerHealthy() { return detector.healthy() && processors.some(worker => worker.healthy()); }
export function detectLiveViaWorker(imagePath, timeoutMs) {
  return detector.request({ mode: 'detect', image_path: imagePath }, timeoutMs);
}
export function processViaWorker(imagePath, { manualQuad, correctedOutputPath, rollLength, rollAlignment, totalQuestions, onProgress } = {}, timeoutMs) {
  const worker = processors.reduce((a, b) => a.load() <= b.load() ? a : b);
  return worker.request({ mode: 'process', image_path: imagePath, template_path: TEMPLATE_PATH,
    manual_quad: manualQuad || null, save_corrected_path: correctedOutputPath || null,
    roll_length: rollLength || null, roll_alignment: rollAlignment || 'left', total_questions: totalQuestions || null,
  }, timeoutMs, onProgress);
}
