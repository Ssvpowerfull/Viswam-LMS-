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
test('stable document fires quickly after a short hold', () => {
  const engine = new AutoCaptureEngine();
  assert.equal(engine.evaluate(valid(), 1000).shouldFire, false);
  assert.equal(engine.evaluate(valid(), 1300).shouldFire, false);
  assert.equal(engine.evaluate(valid(), 1600).shouldFire, true);
});
test('response count alone cannot auto capture', () => {
  const engine = new AutoCaptureEngine();
  for (let n = 0; n < 8; n++) assert.equal(engine.evaluate(valid(), 1000 + n).shouldFire, false);
});
test('movement and slow cumulative drift reset stability', () => {
  const engine = new AutoCaptureEngine();
  for (let n = 0; n < 8; n++) {
    const tick = valid(); tick.overlay.documentQuad = tick.overlay.documentQuad.map(([x,y]) => [x + n*.06,y]);
    assert.equal(engine.evaluate(tick, 1000+n*600).shouldFire, false);
  }
});
test('network gaps require a fresh stability window', () => {
  const engine = new AutoCaptureEngine(); engine.evaluate(valid(), 1000);
  assert.equal(engine.evaluate(valid(), 10000).shouldFire, false);
  assert.equal(engine.evaluate(valid(), 10400).shouldFire, false);
  assert.equal(engine.evaluate(valid(), 10800).shouldFire, true);
});
test('quality, geometry and missing metadata fail closed', () => {
  const overrides = [
    {status:'dark'}, {status:'glare'}, {status:'error'},
    {status:'no-document', cornersFound:0, overlay:null},
    {fillFraction:.1}, {confidence:.01}, {overlay:null},
    {cornersFound:2, allCornersFound:false, status:'partial-corners'},
    {overlay:{imageWidth:1000,imageHeight:1400,documentQuad:[[.1,.1],[.9,.05],[.55,.9],[.05,.55]]}},
  ];
  for (const override of overrides) assert.equal(evaluateReadiness({...valid(), ...override}).fullyReady, false);
  const tick = valid(); tick.overlay.documentQuad[0][0] = NaN;
  assert.equal(evaluateReadiness(tick).fullyReady, false);
});
test('incomplete or low-quality detections wait; soft preview alone does not block a full still', () => {
  assert.equal(evaluateReadiness({...valid(), status: 'partial-corners', sheetRecognized: false, cornersFound: 3, allCornersFound: false}).fullyReady, false);
  assert.equal(evaluateReadiness({...valid(), status: 'low-quality', sheetRecognized: false}).fullyReady, false);
  assert.equal(evaluateReadiness({...valid(), status: 'blurry'}).fullyReady, true);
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

test('same paper stays latched through readiness, blur and API errors', () => {
  const engine = new AutoCaptureEngine(); engine.markCaptured();
  for (let n = 0; n < 100; n++) {
    const tick = n % 3 ? valid() : {ok:false,status:'error'};
    assert.equal(engine.evaluate(tick, 1000+n*600).shouldFire, false);
  }
  engine.reset(); // App background/foreground must not release paper latch.
  assert.equal(engine.waitingForRemoval, true);
});
test('twelve consecutive sheets need confirmed removal and a fresh hold', () => {
  const engine = new AutoCaptureEngine(); let now = 1000;
  const absent = {ok:true,status:'no-document',cornersFound:0};
  for (let sheet=0; sheet<12; sheet++) {
    assert.equal(engine.evaluate(valid(),now).shouldFire,false);
    assert.equal(engine.evaluate(valid(),now+300).shouldFire,false);
    assert.equal(engine.evaluate(valid(),now+600).shouldFire,true);
    engine.markCaptured();
    assert.equal(engine.evaluate(valid(),now+900).shouldFire,false);
    engine.evaluate(absent,now+1500);
    assert.equal(engine.waitingForRemoval,true);
    engine.evaluate(absent,now+2100);
    assert.equal(engine.waitingForRemoval,false);
    now += 3000;
  }
});
test('one missing frame or a long network gap cannot unlock a captured sheet', () => {
  const engine = new AutoCaptureEngine(); engine.markCaptured();
  const absent = {ok:true,status:'no-document',cornersFound:0};
  engine.evaluate(absent,1000); engine.evaluate(valid(),1600); engine.evaluate(absent,2200);
  assert.equal(engine.waitingForRemoval,true);
  engine.evaluate(absent,12000);
  assert.equal(engine.waitingForRemoval,true);
});
console.log(`${passed} scanner tests passed including batch removal cases`);

test('different bubble marks rearm a quick swap without empty camera frames', () => {
  const engine = new AutoCaptureEngine();
  engine.markCaptured('0'.repeat(400));
  const next = {...valid(), markSignature: '2'.repeat(40) + '0'.repeat(360)};
  assert.equal(engine.evaluate(next,1000).shouldFire,false);
  assert.equal(engine.evaluate(next,1300).shouldFire,false);
  assert.equal(engine.evaluate(next,1600).shouldFire,true);
  assert.equal(engine.waitingForRemoval,false);
  engine.markCaptured(next.markSignature);
  for(let n=0;n<10;n++) assert.equal(engine.evaluate(next,3000+n*600).shouldFire,false);
});
test('ambiguous, small, missing or low quality mark changes never rearm', () => {
  for(const markSignature of [undefined, 'bad', '1'.repeat(400), '2'.repeat(10)+'0'.repeat(390), '0'.repeat(400)]) {
    const engine = new AutoCaptureEngine(); engine.markCaptured('0'.repeat(400));
    for(let n=0;n<6;n++) assert.equal(engine.evaluate({...valid(),markSignature},1000+n*600).shouldFire,false);
  }
  const engine = new AutoCaptureEngine(); engine.markCaptured('0'.repeat(400));
  for(let n=0;n<6;n++) assert.equal(engine.evaluate({...valid(),status:'dark',markSignature:'2'.repeat(400)},1000+n*600).shouldFire,false);
});
test('replacement movement resets the hold and errors preserve the captured latch', () => {
  const engine = new AutoCaptureEngine(); engine.markCaptured('0'.repeat(400));
  const next = {...valid(),markSignature:'2'.repeat(400)};
  engine.evaluate(next,1000);
  engine.evaluate({ok:false,status:'error'},1600);
  assert.equal(engine.waitingForRemoval,true);
  assert.equal(engine.evaluate(next,2200).shouldFire,false);
  assert.equal(engine.evaluate(next,2500).shouldFire,false);
  assert.equal(engine.evaluate(next,2800).shouldFire,true);
});
console.log(`${passed} scanner tests passed including fast sheet swaps`);
