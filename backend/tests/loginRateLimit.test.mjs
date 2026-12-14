import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { loginRateLimit, loginAccountKey } from '../middleware/loginRateLimit.js';

test('the account key ignores username case and spacing', () => {
  const k = (username) => loginAccountKey({ ip: '10.0.0.1', body: { username } });
  assert.equal(k(' Alice '), k('alice'));
  assert.notEqual(k('alice'), k('bob'));
});

test('failed sign-ins are capped at 10 per account; good sign-ins do not count (S-4)', async () => {
  const app = express();
  app.use(express.json());
  app.post('/login', loginRateLimit, (req, res) =>
    req.body.password === 'right' ? res.json({ ok: true }) : res.status(401).json({ ok: false }));
  const server = app.listen(0);
  const url = `http://127.0.0.1:${server.address().port}/login`;
  const post = async (username, password) =>
    (await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username, password }) })).status;
  try {
    for (let i = 0; i < 20; i++) assert.equal(await post('alice', 'right'), 200);
    for (let i = 0; i < 10; i++) assert.equal(await post('alice', 'wrong'), 401);
    assert.equal(await post('alice', 'wrong'), 429);
    assert.equal(await post('ALICE', 'right'), 429, 'locked even with the right password');
    assert.equal(await post('bob', 'wrong'), 401, 'other accounts are not locked');
  } finally {
    server.close();
  }
});
