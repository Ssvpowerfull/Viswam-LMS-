const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const source = fs.readFileSync(path.join(__dirname, '../src/components/omr/scanner/cameraDeadline.ts'), 'utf8');
const sandbox = { exports: {}, setTimeout, clearTimeout };
vm.runInNewContext(ts.transpileModule(source, { compilerOptions: {
  module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020,
} }).outputText, sandbox);
const { cameraDeadline } = sandbox.exports;
(async () => {
  const photo = { uri: 'file://sheet.jpg' };
  assert.equal(await cameraDeadline(Promise.resolve(photo), 100), photo);
  const failure = new Error('camera busy');
  await assert.rejects(cameraDeadline(Promise.reject(failure), 100), error => error === failure);
  let finish;
  const nativeCapture = new Promise(resolve => { finish = resolve; });
  const cleaned = [];
  await assert.rejects(cameraDeadline(nativeCapture, 5, value => cleaned.push(value.uri)), /Camera timed out/);
  assert.equal(cleaned.length, 0);
  finish(photo);
  await Promise.resolve();
  assert.deepEqual(cleaned, [photo.uri]);
  let failLate;
  const lateFailure = new Promise((_, reject) => { failLate = reject; });
  await assert.rejects(cameraDeadline(lateFailure, 5), /Camera timed out/);
  failLate(failure);
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(await cameraDeadline(Promise.resolve(photo), 100), photo);
  console.log('PASS camera completion, failure, timeout, late-file cleanup, late rejection and retry');
})().catch(error => { console.error(error); process.exitCode = 1; });
