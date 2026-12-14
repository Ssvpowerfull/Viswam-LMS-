import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { trackOttTransfer } from '../services/ottTransferLedger.js';

function fakeRes(statusCode) {
  const res = new EventEmitter();
  res.statusCode = statusCode;
  res.write = () => true;
  res.end = () => { res.emit('finish'); };
  return res;
}

async function run(statusCode, drive) {
  const calls = [];
  const res = fakeRes(statusCode);
  trackOttTransfer(res, { userId: 'u1', contentId: 'c1' }, async (row) => { calls.push(row); });
  drive(res);
  await new Promise((r) => setImmediate(r));
  return calls;
}

test('HUI-103: a completed download counts every byte written', async () => {
  const calls = await run(200, (res) => { res.write(Buffer.alloc(1000)); res.write(new Uint8Array(24)); res.end('ab'); });
  assert.deepEqual(calls, [{ userId: 'u1', contentId: 'c1', bytes: 1026 }]);
});

test('HUI-103: a resumed (206) slice counts only its own bytes', async () => {
  const calls = await run(206, (res) => { res.write(Buffer.alloc(500)); res.end(); });
  assert.equal(calls[0].bytes, 500);
});

test('HUI-103: an aborted transfer or an error response counts nothing', async () => {
  assert.deepEqual(await run(200, (res) => { res.write(Buffer.alloc(800)); res.emit('close'); }), []);
  assert.deepEqual(await run(404, (res) => { res.end('{"message":"Video not found"}'); }), []);
});
