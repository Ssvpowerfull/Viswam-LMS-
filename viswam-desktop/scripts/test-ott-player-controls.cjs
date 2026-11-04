const { app, BrowserWindow } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: 1100, height: 760,
    webPreferences: { offscreen: true, backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required' } });
  const errors = [];
  win.webContents.on('console-message', (_event, level, message) => { if (level >= 3) errors.push(message); });
  const evaluate = (code) => win.webContents.executeJavaScript(code);
  const element = (selector) => `document.querySelector(${JSON.stringify(selector)})`;
  async function until(code) {
    for (let n = 0; n < 80; n++) {
      if (await evaluate(code)) return;
      await delay(100);
    }
    throw new Error(`Timed out: ${code}`);
  }
  async function click(selector) {
    const point = await evaluate(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) throw new Error('Missing control: ' + ${JSON.stringify(selector)});
      const r = el.getBoundingClientRect();
      const style = document.createElement('style');
      style.textContent = '* { pointer-events: auto !important; }';
      document.head.append(style);
      const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      const covered = !el.contains(top);
      style.remove();
      return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2), covered, top: top?.outerHTML.slice(0, 250) };
    })()`);
    assert.equal(point.covered, false, `Control covered: ${selector}; top: ${point.top}`);
    win.webContents.sendInputEvent({ type: 'mouseMove', x: point.x, y: point.y });
    win.webContents.sendInputEvent({ type: 'mouseDown', x: point.x, y: point.y, button: 'left', clickCount: 1 });
    win.webContents.sendInputEvent({ type: 'mouseUp', x: point.x, y: point.y, button: 'left', clickCount: 1 });
    await delay(150);
  }
  try {
    await win.loadURL('http://127.0.0.1:5179/tests/ott-player-controls.browser.html');
    await until('!!document.querySelector("output")');
    await click('main > button');
    await until('document.querySelector("video")?.readyState >= 1');
    await delay(350);
    if (process.argv.includes('--baseline')) {
      // Restore the previous layer to demonstrate the overlay regression.
      await evaluate(`(() => { const style = document.createElement('style'); style.textContent = '[role="dialog"] { z-index: 60 !important; }'; document.head.append(style); })()`);
    }
    console.log('Native video duration:', await evaluate('document.querySelector("video").duration'));
    // A native video must be visually above the modal overlay even if Radix
    // makes that overlay ignore pointer events. Otherwise the screen is blank.
    await click('video');
    assert.equal(await evaluate('document.querySelector("output").dataset.mode'), 'native');
    console.log('PASS: playback surface is visible and screen clicks keep the player open');
    if (!process.argv.includes('--baseline')) {
      await until(`!${element('[aria-label="Seek video"]')}.disabled`);
      await evaluate('document.querySelector("video").pause(); document.querySelector("video").currentTime = 1');
      await delay(200);
      await click('[aria-label="Forward 10 seconds"]');
      assert.ok(await evaluate('Math.abs(document.querySelector("video").currentTime - Math.min(11, document.querySelector("video").duration)) < 0.5'));
      await click('[aria-label="Rewind 10 seconds"]');
      assert.ok(await evaluate('document.querySelector("video").currentTime < 1.5'));
      await click('[aria-label="Seek video"]');
      assert.ok(await evaluate('Math.abs(document.querySelector("video").currentTime / document.querySelector("video").duration - 0.5) < 0.1'));
      if (await evaluate('!document.querySelector("video").paused')) await click('[aria-label="Pause video"]');
      await until(`!!${element('[aria-label="Play video"]')}`);
      await click('[aria-label="Play video"]');
      await until('!document.querySelector("video").paused');
      await click('[aria-label="Pause video"]');
      await delay(3100);
      assert.equal(await evaluate(`getComputedStyle(${element('[aria-label="Go back"]')}).opacity`), '1');
      await click('[aria-label="Go back"]');
      await until('!document.querySelector("[role=dialog]")');
      console.log('PASS: native seeking, play/pause, persistent Back and return to catalog');

      await click('main > button:nth-of-type(2)');
      await until(`${element('[aria-label="Seek video"]')}?.max === "120"`);
      await click('[aria-label="Forward 10 seconds"]');
      await until('document.querySelector("iframe").contentDocument.querySelector("output").dataset.seconds === "50"');
      await click('[aria-label="Rewind 10 seconds"]');
      await until('document.querySelector("iframe").contentDocument.querySelector("output").dataset.seconds === "40"');
      await click('[aria-label="Seek video"]');
      assert.ok(await evaluate('Math.abs(Number(document.querySelector("iframe").contentDocument.querySelector("output").dataset.seconds) - 60) < 2'));
      await click('[aria-label="Play video"]');
      await until(`!!${element('[aria-label="Pause video"]')}`);
      await click('iframe');
      assert.equal(await evaluate('document.querySelector("output").dataset.mode'), 'embed');
      fs.writeFileSync(path.resolve(__dirname, '../../tmp/ott-player-controls-fixed.png'), (await win.webContents.capturePage()).toPNG());
      await click('[aria-label="Go back"]');
      await until('!document.querySelector("[role=dialog]")');
      console.log('PASS: embed seeking over real Player.js messages and safe screen clicks');

      await click('main > button:nth-of-type(3)');
      await until('document.querySelector("video")?.readyState >= 1');
      await delay(350);
      await click('video');
      await click('[aria-label="Go back"]');
      await until('!document.querySelector("[role=dialog]")');
      await click('main > button');
      await until('!!document.querySelector("[role=dialog]")');
      win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
      win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' });
      await until('!document.querySelector("[role=dialog]")');
      assert.equal(await evaluate('getComputedStyle(document.body).pointerEvents'), 'auto');
      console.log('PASS: offline player, reopen, Escape and modal cleanup');
      const startsBeforeReopen = Number(await evaluate('document.querySelector("output").dataset.starts'));
      await click('main > button:nth-of-type(2)');
      await until(`${element('[aria-label="Seek video"]')}?.max === "120"`);
      await click('[aria-label="Forward 10 seconds"]');
      await until('document.querySelector("iframe").contentDocument.querySelector("output").dataset.seconds === "50"');
      await click('[aria-label="Play video"]');
      await click('[aria-label="Pause video"]');
      await click('[aria-label="Play video"]');
      assert.equal(Number(await evaluate('document.querySelector("output").dataset.starts')), startsBeforeReopen + 1);
      await click('[aria-label="Go back"]');
      await until('!document.querySelector("[role=dialog]")');
      console.log('PASS: reopening the same embed has no stale listeners or duplicate playback starts');

      await win.loadURL('http://127.0.0.1:5179/tests/ott-watch-progress.browser.html');
      await until('document.querySelector("#results")?.textContent.includes("All browser checks passed.") || document.querySelector("#results")?.textContent.includes("FAIL:")');
      const tracking = await evaluate('document.querySelector("#results").textContent');
      assert.ok(tracking.includes('All browser checks passed.'), tracking);
      console.log('PASS: existing watch-progress browser regressions');
      assert.deepEqual(errors, []);
    }
    app.exit(0);
  } catch (error) { console.error(error, errors); app.exit(1); }
});
