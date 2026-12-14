import test from 'node:test';
import assert from 'node:assert/strict';
import { readServerStorage } from '../services/serverStorage.js';

test('server disk reading carries figures but never a folder path', async () => {
  const { volumes } = await readServerStorage();
  assert.ok(volumes.length >= 1);
  for (const v of volumes) {
    assert.equal('path' in v, false);
    assert.ok(v.totalBytes > 0 && v.availableBytes >= 0);
    assert.doesNotMatch(JSON.stringify(v), /[\/\\]/); // no path separators anywhere
  }
});
