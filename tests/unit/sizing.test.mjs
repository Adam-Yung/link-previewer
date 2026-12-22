import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadScripts } from '../helpers/sandbox.mjs';

const { clampRect, resizeRect, layoutMode } = loadScripts(['Common/components/sizing.js'], ['clampRect', 'resizeRect', 'layoutMode']);
const desktop = { width: 1280, height: 800 };
const plain = (rect) => ({ ...rect });

test('a phone-sized viewport gets the sheet whatever the user chose; larger ones follow the choice', () => {
  assert.equal(layoutMode(false, { width: 390, height: 844 }), 'sheet');
  assert.equal(layoutMode(true, { width: 390, height: 844 }), 'sheet');
  assert.equal(layoutMode(false, { width: 844, height: 390 }), 'sheet', 'phone in landscape');
  assert.equal(layoutMode(false, { width: 820, height: 1180 }), 'pocket', 'tablet');
  assert.equal(layoutMode(false, { width: 980, height: 2100, phoneScreen: true }), 'sheet', 'desktop-only page on a phone');
  assert.equal(layoutMode(true, desktop), 'centered');
  assert.equal(layoutMode(false, desktop), 'pocket');
});

test('a window inside the viewport is left alone', () => {
  const rect = { left: 100, top: 50, width: 500, height: 600 };
  assert.deepEqual(plain(clampRect(rect, desktop)), rect);
});

test('a window hanging over an edge is moved back in, keeping its size', () => {
  assert.deepEqual(plain(clampRect({ left: 1000, top: 500, width: 500, height: 600 }, desktop)), { left: 780, top: 200, width: 500, height: 600 });
  assert.deepEqual(plain(clampRect({ left: -40, top: -10, width: 500, height: 600 }, desktop)), { left: 0, top: 0, width: 500, height: 600 });
});

test('a window larger than the viewport shrinks to it', () => {
  assert.deepEqual(plain(clampRect({ left: 10, top: 10, width: 2000, height: 2000 }, desktop)), { left: 0, top: 0, width: 1280, height: 800 });
});

test('a saved geometry that is too small to use grows to the minimum', () => {
  const { width, height } = clampRect({ left: 0, top: 0, width: 10, height: 10 }, desktop);
  assert.deepEqual({ width, height }, { width: 260, height: 180 });
});

const start = { left: 200, top: 100, width: 500, height: 400 };

test('dragging the south-east corner grows the window and keeps the opposite corner in place', () => {
  assert.deepEqual(plain(resizeRect(start, 'se', 50, 30, desktop)), { left: 200, top: 100, width: 550, height: 430 });
});

test('dragging the north-west corner moves that corner and keeps the far edges in place', () => {
  assert.deepEqual(plain(resizeRect(start, 'nw', -50, -30, desktop)), { left: 150, top: 70, width: 550, height: 430 });
});

test('a resize stops at the minimum size instead of turning the window inside out', () => {
  assert.deepEqual(plain(resizeRect(start, 'e', -2000, 0, desktop)), { left: 200, top: 100, width: 260, height: 400 });
  assert.deepEqual(plain(resizeRect(start, 'n', 0, 2000, desktop)), { left: 200, top: 320, width: 500, height: 180 });
});

test('a resize stops at the viewport edge', () => {
  assert.deepEqual(plain(resizeRect(start, 'se', 5000, 5000, desktop)), { left: 200, top: 100, width: 1080, height: 700 });
  assert.deepEqual(plain(resizeRect(start, 'nw', -5000, -5000, desktop)), { left: 0, top: 0, width: 700, height: 500 });
});
