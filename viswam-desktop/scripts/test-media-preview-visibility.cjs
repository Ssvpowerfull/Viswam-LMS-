const { app, BrowserWindow, protocol } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
app.whenReady().then(async () => {
  // Render a local stand-in inside the real YouTube dialog; no external requests.
  protocol.handle('https', () => new Response('<body style="margin:0;background:#d8ede8;color:#0f172a;display:grid;place-items:center;height:100vh;font:24px system-ui">Video preview</body>', { headers: { 'Content-Type': 'text/html' } }));
  const win = new BrowserWindow({ show: false, width: 1280, height: 900,
    webPreferences: { offscreen: true, backgroundThrottling: false } });
  const errors = [];
  win.webContents.on('console-message', (_event, level, message) => { if (level >= 3) errors.push(message); });
  const evaluate = (code) => win.webContents.executeJavaScript(code);
  const element = (selector) => `document.querySelector(${JSON.stringify(selector)})`;
  async function until(code) {
    for (let n = 0; n < 100; n++) {
      if (await evaluate(code)) return;
      await delay(100);
    }
    throw new Error(`Timed out: ${code}`);
  }
  async function visible(selector) {
    const result = await evaluate(`(() => {
      const el = ${element(selector)};
      if (!el) throw new Error('Missing ' + ${JSON.stringify(selector)});
      const r = el.getBoundingClientRect();
      const probe = document.createElement('style');
      probe.textContent = '* { pointer-events: auto !important; }'; document.head.append(probe);
      const top = document.elementFromPoint(r.x + r.width/2, r.y + r.height/2);
      const covered = !el.contains(top); probe.remove();
      return {x: Math.round(r.x+r.width/2), y: Math.round(r.y+r.height/2), covered, top: top?.outerHTML.slice(0,200)};
    })()`);
    assert.equal(result.covered, false, `Covered: ${selector}; ${result.top}`);
    return result;
  }
  async function click(selector) {
    const point = await visible(selector);
    win.webContents.sendInputEvent({ type: 'mouseMove', x: point.x, y: point.y });
    win.webContents.sendInputEvent({ type: 'mouseDown', x: point.x, y: point.y, button: 'left', clickCount: 1 });
    win.webContents.sendInputEvent({ type: 'mouseUp', x: point.x, y: point.y, button: 'left', clickCount: 1 });
    await delay(350);
  }
  async function brightDialog() {
    assert.deepEqual(await evaluate(`(() => { const style = getComputedStyle(document.querySelector('[role="dialog"][data-state="open"]')); return [style.backgroundColor, style.color, style.colorScheme]; })()`), ['rgb(255, 255, 255)', 'rgb(15, 23, 42)', 'light']);
    assert.equal(await evaluate(`getComputedStyle(document.querySelector('[role="dialog"][data-state="open"] h2')).color`), 'rgb(15, 23, 42)');
  }
  async function close() {
    await click('[role="dialog"][data-state="open"] > button');
  }
  try {
    await win.loadURL('http://127.0.0.1:5179/tests/media-preview-visibility.browser.html');
    await until(`!!${element('[data-open="pdf"]')}`);
    await click('[data-open="pdf"]');
    await until(`!!${element('object[type="application/pdf"]')}`);
    await brightDialog();
    await visible('object');
    await delay(1000);
    fs.writeFileSync(path.resolve(__dirname, '../../tmp/microschedule-visibility-fixed.png'), (await win.webContents.capturePage()).toPNG());
    await close();
    await until('!document.querySelector("[role=dialog]")');
    console.log('PASS: native PDF microschedule is above the overlay, with a light frame and working close');

    await click('[data-open="sheet"]');
    await until('!!document.querySelector("table")');
    await brightDialog();
    await visible('table');
    assert.equal(await evaluate('getComputedStyle(document.querySelector("td")).color'), 'rgb(15, 23, 42)');
    await close();
    await until('!document.querySelector("[role=dialog]")');
    console.log('PASS: spreadsheet cells retain dark text on a light background');

    await click('[data-open="youtube"]');
    await brightDialog();
    await click('[role="dialog"] button.bg-sky-600');
    await until('!!document.querySelector("iframe")');
    await delay(500);
    await brightDialog();
    await visible('iframe');
    fs.writeFileSync(path.resolve(__dirname, '../../tmp/video-visibility-fixed.png'), (await win.webContents.capturePage()).toPNG());
    await close();
    await until('!document.querySelector("iframe")');
    await close();
    await until('!document.querySelector("[role=dialog]")');
    console.log('PASS: YouTube dialog and video actions remain bright and above the overlay');

    await click('[data-open="video"]');
    await click('[role="dialog"] button.bg-sky-600');
    await until('document.querySelector("video")?.readyState >= 1');
    await delay(350);
    await visible('video');
    await click('[aria-label="Go back"]');
    await brightDialog();
    await close();
    await until('!document.querySelector("[role=dialog]")');
    assert.equal(await evaluate('getComputedStyle(document.body).pointerEvents'), 'auto');
    assert.deepEqual(errors, []);
    console.log('PASS: native video, Back, and modal cleanup in the desktop dark theme');
    app.exit(0);
  } catch (error) { console.error(error, errors); app.exit(1); }
});
