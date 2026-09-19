const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
function load(file, requireMock = require, globals = {}) {
  const compiled = ts.transpileModule(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const context = { exports: {}, require: requireMock, console, ...globals };
  vm.runInNewContext(compiled, context);
  return context.exports;
}
const { shouldProtectOttScreen, isOttCastingAllowed } = load('src/lib/ott-display-policy.ts');
assert.equal(shouldProtectOttScreen(true, true), true, 'Direct casting must not disable screen protection');
assert.equal(shouldProtectOttScreen(true, false), true, 'Non-cast protected playback stays protected');
assert.equal(shouldProtectOttScreen(false, false), false);
assert.equal(shouldProtectOttScreen(false, true), false);
assert.equal(isOttCastingAllowed(true, true), false, 'Cast hidden when screen protection is on');
assert.equal(isOttCastingAllowed(true, false), true, 'Cast shown when screen protection is off');
assert.equal(isOttCastingAllowed(false, false), false, 'Cast stays off when player disallows it');
console.log('PASS all display-policy combinations');

for (const keepVisible of [false, true]) {
  const timers = new Map();
  const effects = [];
  let nextId = 0, visible = true;
  const hooks = {
    useState: value => [value, next => { visible = next; }],
    useRef: current => ({ current }),
    useCallback: fn => fn,
    useEffect: fn => effects.push(fn),
  };
  const { usePlayerChromeVisibility } = load('src/hooks/usePlayerChromeVisibility.ts', () => hooks, {
    setTimeout: fn => { timers.set(++nextId, fn); return nextId; },
    clearTimeout: id => timers.delete(id),
  });
  const chrome = usePlayerChromeVisibility({ playing: true, keepVisible });
  effects.forEach(fn => fn());
  assert.equal(timers.size, keepVisible ? 0 : 1);
  if (!keepVisible) [...timers.values()][0]();
  assert.equal(visible, keepVisible);
  chrome.showChrome();
  assert.equal(visible, true);
  chrome.hideChrome();
  assert.equal(visible, keepVisible);
}
console.log('PASS TV controls remain visible; phone playback retains auto-hide');

// Exercise the real provider with a small hook host and native event adapter.
function pointerHost(isTV) {
  const slots = [], effects = [], listeners = new Map(), timers = new Map();
  let index = 0, timerId = 0;
  const react = {
    createContext: () => ({ Provider: 'Provider' }),
    useContext: () => null,
    useState(initial) { const i = index++; if (!(i in slots)) slots[i] = typeof initial === 'function' ? initial() : initial;
      return [slots[i], next => { slots[i] = typeof next === 'function' ? next(slots[i]) : next; }]; },
    useRef(initial) { const i = index++; return slots[i] ||= { current: initial }; },
    useMemo(fn) { index++; return fn(); },
    useCallback(fn) { index++; return fn; },
    useEffect(fn) { const i = index++; effects.push({ i, fn }); },
  };
  const module = load('src/components/tv/TvPointerContext.tsx', name => {
    if (name === 'react') return react;
    if (name === 'react/jsx-runtime') return { jsx: (type, props) => ({ type, props }) };
    if (name === 'react-native') return {
      Platform: { OS: 'android', isTV }, useWindowDimensions: () => ({ width: 960, height: 540 }),
      DeviceEventEmitter: { addListener: (event, fn) => { listeners.set(event, fn); return { remove: () => listeners.delete(event) }; } },
    };
    throw new Error(name);
  }, { setTimeout: (fn, ms) => { timers.set(++timerId, { fn, ms }); return timerId; }, clearTimeout: id => timers.delete(id) });
  const tree = module.TvPointerProvider({ children: null });
  let cleanup = [];
  function render() {
    cleanup.forEach(fn => fn?.()); cleanup = []; effects.length = 0; index = 0;
    const value = tree.type(tree.props).props.value;
    cleanup = effects.map(({fn}) => fn());
    return value;
  }
  return { render, emit: (name, event) => listeners.get(name)?.(event), timers };
}
const tv = pointerHost(true);
tv.render();
tv.emit('AndroidTvFocus', { valid: true, x: 100, y: 80, width: 200, height: 100 });
let state = tv.render();
assert.equal(state.position.x, 200); assert.equal(state.position.y, 130);
assert.equal(state.focusBounds.width, 200); assert.equal(state.visible, true);
tv.emit('AndroidTvRemoteKey', { eventType: 'right' });
state = tv.render();
assert.equal(state.position.x, 200, 'Remote must not invent a position before native focus arrives');
assert.equal([...tv.timers.values()].some(timer => timer.ms === 5000), false, 'TV focus stays visible');
tv.emit('AndroidTvFocus', { valid: true, x: 340, y: 80, width: 200, height: 100 });
assert.equal(tv.render().position.x, 440);
tv.emit('AndroidTvRemoteKey', { eventType: 'select' });
assert.equal(tv.render().pressed, true);
tv.emit('AndroidTvFocus', { valid: false });
assert.equal(tv.render().visible, true, 'TV mode keeps cursor when Activity focus reports false (Modal)');
assert.equal(tv.render().position.x, 440, 'Last focus snap is preserved through false focus loss');
console.log('PASS focus snapping, no independent drift, persistent TV cursor, click feedback and focus loss');
const phone = pointerHost(false);
state = phone.render(); assert.equal(state.visible, false);
state.syncFocusRef({ current: { measureInWindow: fn => fn(10,10,100,40) } });
assert.equal(phone.render().visible, false, 'Phone touch focus must not enable TV cursor');
phone.emit('AndroidTvRemoteKey', { eventType: 'right' });
phone.emit('AndroidTvFocus', { valid: true, x: 20, y: 30, width: 100, height: 40 });
state = phone.render(); assert.equal(state.visible, true); assert.equal(state.position.x, 70);
state.onPointerActivity(9999, -20); state = phone.render();
assert.equal(state.position.x, 960); assert.equal(state.position.y, 0); assert.equal(state.focusBounds, null);
console.log('PASS phone focus stays hidden, Android box activation and air-mouse clamping');
const { withTvFocusTracking } = require('../tv/withTvFocusTracking');
const source = '    super.onCreate(null)\n    return super.dispatchKeyEvent(event)\n  override fun getMainComponentName()';
const generated = withTvFocusTracking(source);
assert.equal(withTvFocusTracking(generated), generated, 'Prebuild must be idempotent');
assert.ok(generated.includes('val handled = super.dispatchKeyEvent(event)'));
assert.ok(generated.includes('addOnGlobalFocusChangeListener'));
assert.ok(generated.includes('.emit("AndroidTvFocus", payload)'));
console.log('PASS native focus tracking survives prebuild and preserves native key dispatch');
