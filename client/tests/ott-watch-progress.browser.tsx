// Open /tests/ott-watch-progress.browser.html on the Vite dev server.
// Uses real React, Dialog portals and tracking hooks, with player/network I/O simulated.
import React, { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import playerjs from 'player.js';
import { OttStreamPlayerModal } from '../src/components/ott/OttStreamPlayerModal';

const results = document.getElementById('results')!;
const root = createRoot(document.getElementById('root')!);
const reports: Array<{ url: string; payload: any; keepalive?: boolean }> = [];
const errors: string[] = [];
window.addEventListener('error', (event) => errors.push(event.message));
window.addEventListener('unhandledrejection', (event) => errors.push(String(event.reason)));
let now = 0;
Object.defineProperty(performance, 'now', { configurable: true, value: () => now });
window.fetch = async (input, init) => {
  if (!String(input).endsWith('/api/teacher/ott/progress')) throw new Error(`Unexpected request: ${input}`);
  reports.push({ url: String(input), payload: JSON.parse(String(init?.body)), keepalive: init?.keepalive });
  return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } });
};

class TestPlayer {
  static instances: TestPlayer[] = [];
  handlers = new Map<string, Set<(value?: any) => void>>();
  constructor(public iframe: HTMLIFrameElement) { TestPlayer.instances.push(this); }
  on(event: string, handler: (value?: any) => void) {
    if (!this.handlers.has(event)) this.handlers.set(event, new Set());
    this.handlers.get(event)!.add(handler);
    if (event === 'ready') queueMicrotask(() => this.emit('ready'));
  }
  off(event: string, handler: (value?: any) => void) { this.handlers.get(event)?.delete(handler); }
  emit(event: string, value?: any) { this.handlers.get(event)?.forEach((handler) => handler(value)); }
  getDuration(reply: (value: number) => void) { reply(1500); }
  getCurrentTime(reply: (value: number) => void) { reply(0); }
  getPaused(reply: (value: boolean) => void) { reply(true); }
}
playerjs.Player = TestPlayer as any;

const check = (condition: unknown, message: string) => {
  if (!condition) throw new Error(message);
  results.textContent += `\nPASS: ${message}`;
};
const settle = () => new Promise((resolve) => setTimeout(resolve, 100));
const render = async (contentId: string, open = true) => {
  root.render(<StrictMode><OttStreamPlayerModal
    open={open} title={contentId} contentId={contentId} audience="teacher"
    playbackUrl={`about:blank?iframe.mediadelivery.net&video=${contentId}`}
    onClose={() => {}} onPlaybackStarted={() => {}}
  /></StrictMode>);
  await settle();
};
const currentPlayer = () => TestPlayer.instances[TestPlayer.instances.length - 1];
const total = (id: string) => reports.filter((row) => row.payload.contentId === id)
  .reduce((sum, row) => sum + row.payload.watchTimeDelta, 0);

try {
  results.textContent = 'OTT tracking browser regression checks';
  await render('lesson-a');
  check(currentPlayer()?.iframe.isConnected, 'tracking attaches after the Dialog iframe mounts');
  const firstPlayer = currentPlayer();
  check(firstPlayer.handlers.get('timeupdate')?.size === 1, 'one timing listener is registered');
  firstPlayer.emit('play');
  await render('lesson-a');
  check(currentPlayer() === firstPlayer, 'parent rerenders keep the active player subscription');
  for (let seconds = 3; seconds <= 1500; seconds += 3) {
    now += 3000;
    firstPlayer.emit('timeupdate', JSON.stringify({ seconds, duration: 1500 }));
  }
  firstPlayer.emit('ended');
  check(total('lesson-a') === 1500, '25-minute JSON timing session sends all 1500 watched seconds');
  check(reports.every((report) => report.keepalive), 'progress saves survive page navigation');

  await render('lesson-b');
  now += 1000;
  currentPlayer().emit('timeupdate', { seconds: 1, duration: 1500 });
  await render('lesson-c');
  check(total('lesson-b') === 1 && total('lesson-c') === 0, 'switching content flushes time to the previous video');
  now += 1000;
  currentPlayer().emit('timeupdate', { seconds: 1, duration: 1500 });
  await render('lesson-c', false);
  check(total('lesson-c') === 1, 'closing the player flushes a short unfinished session');

  await render('lesson-d');
  now += 1000;
  currentPlayer().emit('timeupdate', { seconds: 1, duration: 1500 });
  window.dispatchEvent(new Event('pagehide'));
  check(total('lesson-d') === 1, 'page exit flushes pending watch time');
  root.unmount();
  check(total('lesson-d') === 1, 'unmount does not submit the same seconds twice');
  await settle();
  check(errors.length === 0, `no uncaught player errors${errors.length ? ': ' + errors.join('; ') : ''}`);
  results.textContent += '\nAll browser checks passed.';
} catch (error) {
  root.unmount();
  results.textContent += `\nFAIL: ${String(error)}`;
}
