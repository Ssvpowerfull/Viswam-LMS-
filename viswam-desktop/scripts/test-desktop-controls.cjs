const { app, BrowserWindow } = require('electron');
const assert = require('node:assert/strict');
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: 1000, height: 700, webPreferences: { backgroundThrottling: false } });
  const errors = [];
  win.webContents.on('console-message', (_event, level, message) => { if (level >= 3) errors.push(message); });
  async function click(selector) {
    console.log('Click:', selector);
    const point = await win.webContents.executeJavaScript(`(() => { const e=document.querySelector(${JSON.stringify(selector)}); if(!e)throw new Error('Missing '+${JSON.stringify(selector)});const r=e.getBoundingClientRect();const probe=document.createElement('style');probe.textContent='* { pointer-events:auto !important; }';document.head.append(probe);const covered=!e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));probe.remove();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2),covered}; })()`);
    assert.equal(point.covered, false, `Control covered: ${selector}`);
    win.webContents.sendInputEvent({ type: 'mouseMove', x: point.x, y: point.y });
    win.webContents.sendInputEvent({ type: 'mouseDown', x: point.x, y: point.y, button: 'left', clickCount: 1 });
    win.webContents.sendInputEvent({ type: 'mouseUp', x: point.x, y: point.y, button: 'left', clickCount: 1 });
    await delay(250);
  }
  try {
    await win.loadURL('http://127.0.0.1:5179/tests/desktop-controls.browser.html');
    for(let n=0;n<40;n++){ if(await win.webContents.executeJavaScript('Boolean(document.querySelector("output"))'))break;await delay(100); }
    await click('[aria-label="Fullscreen category"]');
    require('node:fs').writeFileSync('../tmp/fullscreen-dropdown-fixed.png', (await win.webContents.capturePage()).toPNG());
    await click('[role="option"][data-state="unchecked"]');
    assert.equal(await win.webContents.executeJavaScript('document.querySelector("output").dataset.selected'), 'two');
    await click('button:nth-of-type(2)');
    await click('[role="menuitem"]');
    assert.equal(await win.webContents.executeJavaScript('document.querySelector("output").dataset.clicks'), '1');
    await click('button:nth-of-type(3)');
    assert.equal(await win.webContents.executeJavaScript('document.querySelector("output").dataset.clicks'), '2');
    await click('[aria-label="Open dialog"]');
    await click('[aria-label="Dialog category"]');
    await click('[role="option"][data-state="unchecked"]');
    assert.equal(await win.webContents.executeJavaScript('document.querySelector("output").dataset.dialog'), 'four');
    await click('[aria-label="Report filter"]');
    await click('[role="option"][data-state="unchecked"]');
    assert.equal(await win.webContents.executeJavaScript('document.querySelector("output").dataset.dialog'), 'three');
    await click('[aria-label="Close dialog"]');
    for(let n=0;n<30;n++){ if(await win.webContents.executeJavaScript('!document.querySelector("[role=dialog]")'))break;await delay(100); }
    await click('[aria-label="Open popover"]');
    await click('[aria-label="Popover action"]');
    assert.equal(await win.webContents.executeJavaScript('document.querySelector("output").dataset.clicks'), '3');
    assert.deepEqual(errors, []);
    console.log('Electron fullscreen/dialog dropdowns, menu actions, buttons and popover actions passed.');
    app.exit(0);
  } catch(error){ console.error(error, errors);app.exit(1); }
});
