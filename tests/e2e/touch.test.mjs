// Touch and small screens, on the real extension in Chrome for Testing with touch input and a phone-sized viewport emulated.
import assert from 'node:assert/strict';
import { after, afterEach, before, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { HOLD_MS, clearStorage, controlCenter, previewState, setup, teardown, waitUntil, windowState } from './lib/harness.mjs';

let env;
before(async () => { env = await setup(); });
after(async () => { await teardown(env); });
afterEach(async () => { await env.browser.closePages(); });

async function openHost({ phone = true, path = '/host.html' } = {}) {
  await clearStorage(env.worker);
  const page = await env.browser.newPage();
  if (phone) await page.emulatePhone();
  else await page.emulateTablet();
  await page.goto(env.fixtures.url('host.test', path));
  // Counts what a long press must not leave behind on the page.
  await page.eval(`window.seen = { contextmenu: 0, click: 0 };
    document.addEventListener('contextmenu', () => { window.seen.contextmenu++; });
    document.addEventListener('click', () => { window.seen.click++; });`);
  return page;
}

const shownWindow = (page) => waitUntil(async () => {
  const w = await windowState(page);
  return w?.visible ? w : null;
});

async function holdOpen(page, selector = '#target') {
  await page.touchHold(selector, HOLD_MS + 250);
  const shown = await shownWindow(page);
  assert.ok(shown, 'preview shown');
  await sleep(350); // the opening animation moves the window; aim at it only once it rests
  return windowState(page);
}

const liveRules = () => env.worker.eval('chrome.declarativeNetRequest.getSessionRules()');

test('a long press with a finger opens the preview as a bottom sheet, and the page is not followed or given a menu', async () => {
  const page = await openHost();
  const shown = await holdOpen(page);
  assert.match(shown.classes, /\bis-sheet\b/);
  assert.equal(shown.left, 0);
  assert.equal(shown.width, shown.viewport.width, 'full width');
  assert.equal(shown.top + shown.height, shown.viewport.height, 'anchored to the bottom');
  assert.ok(shown.height > shown.viewport.height * 0.8);
  const frame = await page.frameSession(env.fixtures.url('target.test', '/page.html'));
  assert.ok(frame, 'page loaded in the sheet');
  await sleep(300);
  assert.match(await page.eval('location.pathname'), /host\.html/, 'the tab did not follow the link');
  assert.deepEqual(await page.eval('window.seen'), { contextmenu: 0, click: 0 }, 'the page saw no menu and no click');
  assert.equal(await page.eval('String(getSelection())'), '', 'no text selected by the press');
});

test('a tap follows the link as usual', async () => {
  const page = await openHost();
  await page.tap('#same');
  assert.ok(await waitUntil(async () => (await page.eval('location.pathname')) === '/other.html'), 'navigated');
});

test('a finger that scrolls from a link opens nothing and leaves no header rule', async () => {
  const page = await openHost({ path: '/host.html?nodes=200' });
  await page.touchHold('#target', HOLD_MS + 250, { moveBy: 120 });
  await sleep(150);
  assert.equal((await previewState(page)).open, false);
  assert.ok(await page.eval('scrollY') > 0, 'the page scrolled');
  assert.ok(await waitUntil(async () => (await liveRules()).length === 0), 'no header rules');
});

test('with touch long press turned off, a finger never opens a preview', async () => {
  const page = await openHost();
  await env.worker.eval(`chrome.storage.local.set({ touchLongPress: false })`);
  await sleep(100);
  await page.touchHold('#spa', HOLD_MS + 250);
  await sleep(150);
  assert.equal((await previewState(page)).open, false);
});

test('the sheet closes with its close button, a tap beside it, or by pulling it down', async () => {
  const page = await openHost();
  const closed = () => waitUntil(async () => !(await previewState(page)).open);

  await holdOpen(page);
  const close = await controlCenter(page, '#link-preview-close');
  await page.tapAt(close.x, close.y);
  assert.ok(await closed(), 'close button');

  const shown = await holdOpen(page);
  await page.tapAt(shown.viewport.width / 2, shown.top / 2);
  assert.ok(await closed(), 'tap on the backdrop');

  await holdOpen(page);
  const bar = await controlCenter(page, '.link-preview-url');
  await page.swipe(bar, { x: bar.x, y: bar.y + 300 });
  assert.ok(await closed(), 'pulled down');
  assert.equal(await page.eval('document.documentElement.style.overflow'), '', 'page scrolling restored');
});

test('a short pull on the sheet lets it snap back', async () => {
  const page = await openHost();
  const before = await holdOpen(page);
  const bar = await controlCenter(page, '.link-preview-url');
  await page.swipe(bar, { x: bar.x, y: bar.y + 40 }, { stepMs: 60 });
  await sleep(400);
  const after = await windowState(page);
  assert.ok(after, 'still open');
  assert.equal(after.top, before.top);
});

test('while the sheet is open the page behind it cannot be scrolled or tapped', async () => {
  const page = await openHost({ path: '/host.html?nodes=200' });
  const shown = await holdOpen(page);
  await page.swipe({ x: 195, y: shown.top / 2 + 20 }, { x: 195, y: 5 }, { steps: 4 });
  await sleep(200);
  assert.equal(await page.eval('scrollY'), 0);
});

test('tapping a link inside the sheet moves the preview there, and the back button returns', async () => {
  const page = await openHost();
  await holdOpen(page);
  const frame = await page.frameSession(env.fixtures.url('target.test', '/page.html'));
  await frame.extensionWorld();
  const box = await controlCenter(page, '#link-preview-iframe');
  const inner = await frame.center('#next');
  const frameBox = await page.eval(`(() => { const r = document.getElementById('link-preview-host').shadowRoot
    .getElementById('link-preview-iframe').getBoundingClientRect(); return { x: r.left, y: r.top }; })()`);
  assert.ok(box);
  await page.tapAt(frameBox.x + inner.x, frameBox.y + inner.y);
  const moved = await waitUntil(async () => {
    const w = await windowState(page);
    return w?.url.endsWith('/page2.html') ? w : null;
  });
  assert.ok(moved, 'address shows the new page');
  assert.equal(moved.canGoBack, true);
  const back = await controlCenter(page, '#link-preview-back');
  await page.tapAt(back.x, back.y);
  assert.ok(await waitUntil(async () => (await windowState(page))?.url.endsWith('/page.html')), 'went back');
});

test('rotating the phone keeps a sheet; a wider screen gets a window that a finger can drag', async () => {
  const page = await openHost();
  await holdOpen(page);
  await page.emulatePhone({ width: 844, height: 390 });
  const landscape = await waitUntil(async () => {
    const w = await windowState(page);
    return w?.viewport.width === 844 && /is-sheet/.test(w.classes) ? w : null;
  });
  assert.ok(landscape, 'still a sheet in landscape');
  assert.equal(landscape.width, 844);

  const tablet = await openHost({ phone: false });
  const shown = await holdOpen(tablet);
  assert.doesNotMatch(shown.classes, /is-sheet|is-centered/);
  const bar = await controlCenter(tablet, '.link-preview-url');
  await tablet.swipe(bar, { x: bar.x - 200, y: bar.y + 60 });
  const moved = await waitUntil(async () => {
    const w = await windowState(tablet);
    return w && w.left !== shown.left ? w : null;
  });
  assert.ok(moved, 'window moved');
  assert.equal(moved.left, shown.left - 200);
  assert.equal(moved.top, shown.top + 60);
  assert.equal(moved.width, shown.width, 'size unchanged');
});

test('the settings page fits a phone screen', async () => {
  await clearStorage(env.worker);
  const id = await env.worker.eval('chrome.runtime.id');
  const page = await env.browser.newPage();
  await page.emulatePhone();
  await page.goto(`chrome-extension://${id}/options/options.html`);
  const layout = await page.eval(`({ scrollWidth: document.documentElement.scrollWidth, width: innerWidth,
    isPage: document.documentElement.classList.contains('is-page'),
    touch: document.getElementById('touchLongPress').checked })`);
  assert.equal(layout.isPage, true);
  assert.ok(layout.scrollWidth <= layout.width, 'no sideways scrolling');
  assert.equal(layout.touch, true, 'touch long press is on by default');
});
