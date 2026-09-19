const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

function mount(status, shouldPlay) {
  const effects = [];
  const listeners = {};
  let ready = 0;
  const player = {
    status, duration: 60, currentTime: 0, playing: false, plays: 0,
    play() { this.plays++; }, pause() {},
  };
  const jsx = (type, props) => ({ type, props });
  const mocks = {
    react: {
      forwardRef: (render) => render, useCallback: (fn) => fn, useMemo: (fn) => fn(),
      useRef: (value) => ({ current: value }), useEffect: (fn) => effects.push(fn),
      useImperativeHandle: (ref, fn) => { ref.current = fn(); },
    },
    'react/jsx-runtime': { jsx, jsxs: jsx },
    'react-native': { Platform: { OS: 'android', isTV: false }, StyleSheet: { create: (s) => s }, View: 'View' },
    expo: { useEventListener: (_player, event, fn) => { listeners[event] = fn; } },
    'expo-video': { VideoView: 'VideoView', useVideoPlayer: (_source, setup) => { setup(player); return player; } },
    '@/tv/useAndroidTvRemote': { useAndroidTvRemote() {} },
    '@/src/theme/tv': { TV: { seekStepSeconds: 10 } },
  };
  const filename = path.resolve(__dirname, '../src/components/ViswamNativeVideo.tsx');
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = module.paths;
  loaded.require = (name) => name in mocks ? mocks[name] : module.require(name);
  loaded._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX },
  }).outputText, filename);
  const ref = { current: null };
  loaded.exports.ViswamNativeVideo({
    uri: 'file:///downloads/lesson.mp4', nativeControls: false, shouldPlay,
    onReady: () => { ready++; },
  }, ref);
  const cleanups = effects.map((effect) => effect());
  return { player, listeners, ref, ready: () => ready, cleanup: () => cleanups.forEach((fn) => fn?.()) };
}

(async () => {
  const fast = mount('readyToPlay', false);
  assert.equal(fast.ready(), 1, 'Already-loaded local files must report readiness without a new native event');
  assert.equal(fast.player.plays, 0, 'A recovered paused player must remain paused');
  fast.ref.current.seekTo(60);
  await new Promise((resolve) => setTimeout(resolve, 180));
  assert.equal(fast.player.currentTime, 59.75, 'Seeking to the end must stay short of decoder EOF');
  fast.cleanup();
  const slow = mount('loading', true);
  assert.equal(slow.ready(), 0);
  slow.listeners.statusChange({ status: 'readyToPlay' });
  assert.equal(slow.ready(), 1, 'Normal delayed readiness must still work');
  slow.cleanup();
  console.log('Native video fast readiness, paused recovery and EOF seeking checks passed');
})().catch((error) => { console.error(error); process.exitCode = 1; });
