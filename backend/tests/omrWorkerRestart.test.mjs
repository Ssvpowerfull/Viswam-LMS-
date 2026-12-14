import test from 'node:test';
import assert from 'node:assert/strict';

process.env.OMR_PYTHON_BIN = '/nonexistent/python';
process.env.OMR_JOB_CONCURRENCY = '1';
const { restartDelayMs, closeOmrWorkers } = await import('../services/omrWorker.js');
closeOmrWorkers();

test('failed starts back off, then give up', () => {
  assert.equal(restartDelayMs(0), 1000); // a long-running worker that died: plain 1 s restart
  assert.deepEqual([1, 2, 3, 4].map(restartDelayMs), [500, 1000, 2000, 4000]);
  assert.equal(restartDelayMs(5), null);
  assert.equal(restartDelayMs(9), null);
});
