import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadScripts } from '../helpers/sandbox.mjs';

const { HistoryManager } = loadScripts(['Common/components/history.js'], ['HistoryManager']);

function make(initial = 'https://a.test/1') {
  let changes = 0;
  const history = new HistoryManager(initial, () => { changes++; });
  return { history, changes: () => changes };
}

test('back and forward walk the entries and say when they can go no further', () => {
  const { history } = make();
  assert.equal(history.canGoBack, false);
  history.push('https://a.test/2');
  history.push('https://a.test/3');
  assert.equal(history.back(), 'https://a.test/2');
  assert.equal(history.back(), 'https://a.test/1');
  assert.equal(history.back(), null);
  assert.equal(history.canGoBack, false);
  assert.equal(history.forward(), 'https://a.test/2');
  assert.equal(history.current, 'https://a.test/2');
});

test('a new entry after going back drops the forward entries', () => {
  const { history } = make();
  history.push('https://a.test/2');
  history.back();
  history.push('https://a.test/other');
  assert.equal(history.canGoForward, false);
  assert.equal(history.back(), 'https://a.test/1');
});

test('history keeps the newest 50 entries', () => {
  const { history } = make('https://a.test/0');
  for (let i = 1; i <= 60; i++) history.push(`https://a.test/${i}`);
  assert.equal(history.current, 'https://a.test/60');
  let steps = 0;
  while (history.back()) steps++;
  assert.equal(steps, 49);
  assert.equal(history.current, 'https://a.test/11');
});

test('re-adding the current url is ignored', () => {
  const { history, changes } = make();
  history.push('https://a.test/1');
  assert.equal(history.canGoBack, false);
  assert.equal(changes(), 0);
});

test('a redirect replaces the current entry instead of adding one', () => {
  const { history, changes } = make('https://short.test/x');
  history.replace('https://a.test/landing');
  assert.equal(history.current, 'https://a.test/landing');
  assert.equal(history.canGoBack, false);
  assert.equal(changes(), 1);
});
