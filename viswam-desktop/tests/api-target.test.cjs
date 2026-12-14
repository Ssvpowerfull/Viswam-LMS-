'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { resolveApiProxyTarget, PRODUCTION_API_URL } = require('../electron/api-target.cjs');

const quiet = { error() {} };
const resolve = (opts) => resolveApiProxyTarget({ log: quiet, ...opts });

test('HUI-018: production default is HTTPS', () => {
  assert.match(PRODUCTION_API_URL, /^https:\/\//);
  assert.equal(resolve({ isPackaged: true, isDev: false }), PRODUCTION_API_URL);
});

test('HUI-018: packaged build never proxies over plain HTTP', () => {
  for (const target of ['http://68.183.90.4:5000', 'http://192.168.1.5:5000', 'http://localhost:5000']) {
    assert.equal(resolve({ isPackaged: true, isDev: false, configTarget: target }), PRODUCTION_API_URL, target);
    assert.equal(resolve({ isPackaged: true, isDev: false, env: { VISWAM_API_URL: target } }), PRODUCTION_API_URL, target);
  }
  assert.equal(resolve({ isPackaged: true, isDev: false, env: { VISWAM_USE_LOCAL_API: '1' } }), PRODUCTION_API_URL);
  assert.equal(resolve({ isPackaged: true, isDev: false, env: { VISWAM_API_URL: 'https://api.example.org/' } }), 'https://api.example.org');
});

test('HUI-018: development may use local plain HTTP', () => {
  assert.equal(resolve({ isPackaged: false, isDev: true }), 'http://localhost:5000');
  assert.equal(resolve({ isPackaged: false, isDev: false, env: { VISWAM_API_URL: 'http://192.168.1.5:5000' } }), 'http://192.168.1.5:5000');
});
