import test from 'node:test';
import assert from 'node:assert/strict';
import { pickTvTarget, type TvRect } from './useTvFocus.ts';

const r = (left: number, top: number, w: number, h: number): TvRect => ({ left, top, right: left + w, bottom: top + h });

// 4-column OTT grid: each column = card (h 200) + one action button (h 40) under it. Two rows.
const cols = [40, 340, 640, 940];
const grid = [0, 300].flatMap((y) => cols.flatMap((x) => [r(x, 100 + y, 280, 200), r(x, 310 + y, 280, 40)]));
const header = r(1100, 20, 120, 40); // Log out
const nav = [r(200, 700, 280, 72), r(500, 700, 280, 72), r(800, 700, 280, 72)];
const all = [...grid, header, ...nav];
const others = (i: number) => all.filter((_, j) => j !== i);
const go = (i: number, d: 'up' | 'down' | 'left' | 'right') => {
  const k = pickTvTarget(all[i], others(i), d);
  return k < 0 ? null : all.indexOf(others(i)[k]);
};

test('AUD-01: right moves card to card along the row, down reaches the card action, then the next row', () => {
  assert.equal(go(0, 'right'), 2); // card col1 -> card col2
  assert.equal(go(0, 'down'), 1); // card -> its own action button
  assert.equal(go(1, 'down'), 8); // action -> card on the next row, same column
  assert.equal(go(3, 'up'), 2); // action -> its card
  assert.equal(go(6, 'right'), null); // last column: nothing further right on the row
});

test('AUD-02/03: content reaches the header (Log out) and the bottom nav, and back', () => {
  assert.equal(go(6, 'up'), 16); // top-right card -> Log out
  assert.equal(go(16, 'down'), 6); // Log out -> nearest content, not a jump to the first item
  assert.equal(go(9, 'down'), 17); // bottom-left action -> left nav item
  assert.equal(go(18, 'up'), 13); // middle nav -> the action button whose centre is closest above it
  assert.equal(go(17, 'right'), 18); // along the nav
});

test('AUD-02: a one-column layout moves straight down', () => {
  const stack = [r(40, 0, 600, 100), r(40, 120, 600, 100), r(40, 240, 600, 100)];
  assert.equal(pickTvTarget(stack[0], stack.slice(1), 'down'), 0);
  assert.equal(pickTvTarget(stack[2], stack.slice(0, 2), 'up'), 1);
  assert.equal(pickTvTarget(stack[1], [stack[0], stack[2]], 'left'), -1);
});

test('AUD-03: real home layout — Log out goes down to the nearest tile, the nav end does not jump to the header', () => {
  // Measured at 1920×1080: Log out, two tiles (3px apart in top), three nav items.
  const logout = r(1778, 27, 110, 40);
  const tiles = [r(37, 202, 430, 140), r(486, 205, 430, 140)];
  const navRow = [r(456, 989, 320, 72), r(798, 989, 320, 72), r(1140, 989, 320, 72)];
  assert.equal(pickTvTarget(logout, [...tiles, ...navRow], 'down'), 1);
  assert.equal(pickTvTarget(navRow[2], [logout, ...tiles, navRow[0], navRow[1]], 'right'), -1);
  assert.equal(pickTvTarget(tiles[0], [tiles[1], logout], 'right'), 0);
});
