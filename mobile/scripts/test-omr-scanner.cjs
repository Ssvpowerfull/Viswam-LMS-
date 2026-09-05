const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
function load(file) {
  const source = fs.readFileSync(path.join(__dirname, '../src/components/omr/scanner', file), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  const sandbox = { exports: {}, require, Date, console };
  vm.runInNewContext(compiled, sandbox);
  return sandbox.exports;
}
const { AutoCaptureEngine, evaluateReadiness } = load('AutoCaptureEngine.ts');
const { scannerReducer } = load('ScannerStateMachine.ts');
const valid = () => ({ ok: true, status: 'ready', sheetRecognized: true, allCornersFound: true, cornersFound: 4, fillFraction: 0.65, confidence: 0.8, overlay: { imageWidth: 1000, imageHeight: 1400, documentQuad: [[.1,.1],[.9,.1],[.9,.9],[.1,.9]] } });
let passed = 0;
function test(name, fn) { fn(); passed++; console.log('PASS', name); }
test('stable document fires after three spaced samples', () => {
  const engine = new AutoCaptureEngine();
  assert.equal(engine.evaluate(valid(), 1000).shouldFire, false);
  assert.equal(engine.evaluate(valid(), 1600).shouldFire, false);
  assert.equal(engine.evaluate(valid(), 2200).shouldFire, true);
});
test('response count alone cannot auto capture', () => {
  const engine = new AutoCaptureEngine();
  for (let n = 0; n < 8; n++) assert.equal(engine.evaluate(valid(), 1000 + n).shouldFire, false);
});
test('movement and slow cumulative drift reset stability', () => {
  const engine = new AutoCaptureEngine();
  for (let n = 0; n < 8; n++) {
    const tick = valid(); tick.overlay.documentQuad = tick.overlay.documentQuad.map(([x,y]) => [x + n*.012,y]);
    assert.equal(engine.evaluate(tick, 1000+n*600).shouldFire, false);
  }
});
test('network gaps require a fresh stability window', () => {
  const engine = new AutoCaptureEngine(); engine.evaluate(valid(), 1000); engine.evaluate(valid(),1600);
  assert.equal(engine.evaluate(valid(), 10000).shouldFire, false);
});
test('quality, identity, geometry and missing metadata fail closed', () => {
  const overrides = [{status:'blurry'}, {status:'dark'}, {status:'glare'}, {status:'unstable'}, {status:'partial-corners'}, {status:'error'}, {sheetRecognized:false}, {fillFraction:undefined}, {fillFraction:.2}, {confidence:.1}, {overlay:null}, {allCornersFound:false}];
  for (const override of overrides) assert.equal(evaluateReadiness({...valid(), ...override}).fullyReady, false);
  const tick = valid(); tick.overlay.documentQuad[0][0] = NaN;
  assert.equal(evaluateReadiness(tick).fullyReady, false);
});
test('review requires explicit use-image before processing', () => {
  const initial = {capturedCount:0};
  const review = scannerReducer(initial, {type:'REVIEW_CAPTURE', uri:'file://sheet.jpg'});
  assert.equal(review.phase, 'review-capture');
  assert.equal(review.capturedCount, 0);
  assert.equal(scannerReducer(review,{type:'CAPTURED',uri:review.photoUri}).phase,'processing');
  assert.equal(scannerReducer(review,{type:'RETAKE'}).photoUri,null);
});
console.log(`${passed} scanner tests passed`);
