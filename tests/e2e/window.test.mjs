// The preview window itself, on the real extension in Chrome for Testing: moving and sizing it, what its bar shows while the previewed
// page navigates, and what it leaves on the host page.
import assert from 'node:assert/strict';
import { after, afterEach, before, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { HOLD_MS, clearStorage, controlCenter, previewState, setup, teardown, waitUntil, windowState } from './lib/harness.mjs';

let env;
before(async () => { env = await setup(); });
after(async () => { await teardown(env); });
afterEach(async () => { await env.browser.closePages(); });

async function openHost(path = '/host.html') {
  await clearStorage(env.worker);
  return env.browser.newPage(env.fixtures.url('host.test', path));
}

async function open(page, selector = '#target') {
  await page.longPress(selector, HOLD_MS + 150);
  const shown = await waitUntil(async () => {
    const w = await windowState(page);
    return w?.visible ? w : null;
  });
  assert.ok(shown, 'preview shown');
  await sleep(300); // opening animation
  return windowState(page);
}

const frameAt = async (page, path) => {
  const frame = await page.frameSession(env.fixtures.url('target.test', path));
  assert.ok(frame, `preview frame at ${path}`);
  await frame.extensionWorld();
  return frame;
};
const urlEnds = (page, suffix) => waitUntil(async () => {
  const w = await windowState(page);
  return w?.url.endsWith(suffix) ? w : null;
});
const clickControl = async (page, selector) => {
  const { x, y } = await controlCenter(page, selector);
  await page.mouse('mouseMoved', x, y, { button: 'none' });
  await page.mouse('mousePressed', x, y, { buttons: 1 });
  await page.mouse('mouseReleased', x, y);
};
const stored = (keys) => env.worker.eval(`chrome.storage.local.get(${JSON.stringify(keys)})`);
const liveRules = () => env.worker.eval('chrome.declarativeNetRequest.getSessionRules()');

test('the extension adds no stylesheet and no element to a page until a preview opens, and removes its element after', async () => {
  const page = await openHost();
  const footprint = () => page.eval(`({
    host: !!document.getElementById('link-preview-host'),
    sheets: document.styleSheets.length + document.adoptedStyleSheets.length,
    gutter: getComputedStyle(document.documentElement).scrollbarGutter,
    htmlChildren: document.documentElement.children.length,
  })`);
  const before = await footprint();
  assert.deepEqual({ host: before.host, gutter: before.gutter }, { host: false, gutter: 'auto' });
  await open(page);
  assert.equal((await footprint()).sheets, before.sheets, 'no stylesheet added to the page');
  await page.key('Escape');
  assert.ok(await waitUntil(async () => !(await previewState(page)).open));
  assert.deepEqual(await footprint(), before);
});

test('the preview is styled on a page whose own policy forbids inline styles', async () => {
  const page = await openHost('/strict.html');
  const shown = await open(page);
  // Unstyled, the window would be a block in the page flow; styled, it is the pocket window at the user's default geometry.
  assert.ok(Math.abs(shown.width - shown.viewport.width * 0.4) < 4, `width ${shown.width}`);
  assert.equal(await page.eval(`getComputedStyle(document.getElementById('link-preview-host')).position`), 'fixed');
});

test("the page's own CSS cannot hide or move the preview", async () => {
  const page = await openHost();
  await page.eval(`document.head.appendChild(Object.assign(document.createElement('style'),
    { textContent: 'div, #link-preview-host { display: none !important; position: static !important; transform: scale(0.1) !important; }' }))`);
  const shown = await open(page);
  assert.ok(shown.width > 300 && shown.height > 300, 'window laid out');
  assert.equal(await page.eval(`getComputedStyle(document.getElementById('link-preview-host')).display`), 'block');
});

test('dragging the title bar moves the window, keeps it on screen, and remembers the place', async () => {
  const page = await openHost();
  const start = await open(page);
  const bar = await controlCenter(page, '.link-preview-url');
  await page.drag(bar, { x: bar.x - 300, y: bar.y + 50 });
  const moved = await windowState(page);
  assert.deepEqual({ left: moved.left, top: moved.top, width: moved.width, height: moved.height },
    { left: start.left - 300, top: start.top + 50, width: start.width, height: start.height });

  const again = await controlCenter(page, '.link-preview-url');
  await page.drag(again, { x: again.x + 3000, y: again.y - 3000 });
  const edge = await windowState(page);
  assert.equal(edge.top, 0);
  assert.equal(edge.left + edge.width, edge.viewport.width);

  const saved = await waitUntil(async () => {
    const s = await stored(['userLeft', 'userTop', 'isExpanded']);
    return s.userTop === '0px' ? s : null;
  });
  assert.deepEqual(saved, { userLeft: `${edge.left}px`, userTop: '0px', isExpanded: false });
  assert.match((await previewState(page)).src, /page\.html$/, 'the page inside was not reloaded');
});

test('dragging a corner resizes the window, never below a usable size', async () => {
  const page = await openHost();
  const start = await open(page);
  const corner = { x: start.left + start.width + 2, y: start.top + start.height + 2 };
  await page.drag(corner, { x: corner.x - 100, y: corner.y - 80 });
  const smaller = await windowState(page);
  assert.deepEqual({ left: smaller.left, top: smaller.top, width: smaller.width, height: smaller.height },
    { left: start.left, top: start.top, width: start.width - 100, height: start.height - 80 });
  const again = { x: smaller.left + smaller.width + 2, y: smaller.top + smaller.height + 2 };
  await page.drag(again, { x: again.x - 2000, y: again.y - 2000 });
  const tiny = await windowState(page);
  assert.deepEqual({ width: tiny.width, height: tiny.height }, { width: 260, height: 180 });
});

test('the center stage button toggles the layout; a click beside center stage closes; a tap on the bar does not leave it', async () => {
  const page = await openHost();
  await open(page);
  await clickControl(page, '#link-preview-restore');
  const centered = await waitUntil(async () => {
    const w = await windowState(page);
    return /is-centered/.test(w.classes) ? w : null;
  });
  assert.ok(centered, 'center stage');
  assert.equal(centered.width, Math.round(centered.viewport.width * 0.9));
  assert.equal((await stored(['isExpanded'])).isExpanded, true);
  assert.equal(await page.eval('document.documentElement.style.overflow'), 'hidden', 'page scroll locked behind center stage');

  await clickControl(page, '.link-preview-url');
  await sleep(100);
  assert.match((await windowState(page)).classes, /is-centered/, 'a click on the bar is not a drag');

  await page.mouse('mousePressed', 10, 400, { buttons: 1 });
  await page.mouse('mouseReleased', 10, 400);
  assert.ok(await waitUntil(async () => !(await previewState(page)).open), 'closed by the click beside it');
  assert.equal(await page.eval('document.documentElement.style.overflow'), '');
});

test('opening in center stage with the mouse still down does not close it on release', async () => {
  const page = await openHost();
  await env.worker.eval(`chrome.storage.local.set({ isExpanded: true })`);
  await sleep(100);
  await page.longPress('#target', HOLD_MS + 400);
  await sleep(500);
  assert.equal((await previewState(page)).open, true);
  assert.match(await page.eval('location.pathname'), /host\.html/, 'the release did not follow the link');
});

test('the address bar follows a redirect', async () => {
  const page = await openHost();
  await open(page, '#redirect');
  const landed = await urlEnds(page, '/page2.html');
  assert.ok(landed, 'shows where the redirect went');
  assert.equal(landed.canGoBack, false, 'a redirect is not a step to go back over');
});

test('in-page routing inside the preview is left to the page, and the address bar and back button follow it', async () => {
  const page = await openHost();
  await open(page, '#app');
  const frame = await frameAt(page, '/app.html');
  await frame.eval(`document.getElementById('route').click()`);
  const routed = await urlEnds(page, '/app/settings');
  assert.ok(routed, 'address bar shows the routed URL');
  assert.equal(routed.canGoBack, true);
  assert.equal(await frame.eval(`document.getElementById('view').textContent`), 'settings', 'the page was not reloaded over its router');
  await clickControl(page, '#link-preview-back');
  assert.ok(await urlEnds(page, '/app.html'), 'back to the first entry');
});

test('a form submitted inside the preview navigates there, and the address bar follows', async () => {
  const page = await openHost();
  await open(page, '#form');
  const frame = await frameAt(page, '/form.html');
  await frame.eval(`document.getElementById('submit').click()`);
  const landed = await urlEnds(page, '/page2.html?q=1');
  assert.ok(landed, 'address bar shows the submitted page');
  assert.equal(landed.canGoBack, true);
  const next = await frameAt(page, '/page2.html');
  assert.equal(await next.eval('document.title'), 'target two', 'the frame-forbidding result still renders');
});

test('reload loads the current page again; back and forward walk the history', async () => {
  const page = await openHost();
  await open(page);
  const frame = await frameAt(page, '/page.html');
  await frame.eval(`document.getElementById('next').click()`);
  assert.ok(await urlEnds(page, '/page2.html'));
  const count = () => env.fixtures.requests.filter((r) => r.path === '/page2.html').length;
  const before = count();
  await clickControl(page, '#link-preview-reload');
  assert.ok(await waitUntil(() => count() === before + 1), 'requested again');
  await clickControl(page, '#link-preview-back');
  assert.ok(await urlEnds(page, '/page.html'));
  await clickControl(page, '#link-preview-forward');
  assert.ok(await urlEnds(page, '/page2.html'));
});

test('a page that cannot be shown gets a notice with a way out, not an empty window', async () => {
  const page = await openHost();
  await open(page, '#refused');
  const noticed = await waitUntil(async () => {
    const w = await windowState(page);
    return w?.notice ? w : null;
  }, 8000);
  assert.ok(noticed, 'notice shown');
  assert.match(noticed.notice, /may not work inside a preview/);
});

test('a page that loads normally gets no notice', async () => {
  const page = await openHost();
  await open(page);
  await frameAt(page, '/page.html');
  await sleep(2200);
  assert.equal((await windowState(page)).notice, null);
});

test('a link clicked on the host page while a preview is open goes to the preview, not the tab', async () => {
  const page = await openHost();
  await open(page);
  await page.click('#form');
  assert.ok(await urlEnds(page, '/form.html'));
  assert.match(await page.eval('location.pathname'), /host\.html/);
});

test('shift+Enter on a focused link previews it from the keyboard', async () => {
  const page = await openHost();
  await page.eval(`document.getElementById('target').focus()`);
  await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, modifiers: 8, text: '\\r' });
  await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, modifiers: 8 });
  assert.ok(await urlEnds(page, '/page.html'), 'preview opened');
  assert.match(await page.eval('location.pathname'), /host\.html/);
});

test('shift+click opens at once, already loading from the press', async () => {
  const page = await openHost();
  await page.click('#target', { modifiers: 8 });
  const shown = await waitUntil(async () => {
    const w = await windowState(page);
    return w?.visible ? w : null;
  });
  assert.ok(shown);
  assert.equal(await page.eval('String(getSelection())'), '', 'shift did not stretch a text selection to the link');
  assert.match(await page.eval('location.pathname'), /host\.html/);
});

// The preview loads unseen while the button is down; the link here lies where its frame is.
async function openHostWithLinkUnderPreview() {
  const page = await openHost();
  await page.eval(`document.getElementById('target').style.cssText = 'position:fixed;left:75%;top:50%'`);
  return page;
}

test('shift+click works on a link lying where the preview opens', async () => {
  const page = await openHostWithLinkUnderPreview();
  await page.longPress('#target', HOLD_MS - 80, { modifiers: 8 });
  assert.ok(await waitUntil(async () => (await windowState(page))?.visible), 'preview shown');
  assert.match(await page.eval('location.pathname'), /host\.html/);
});

test('a slow click follows a link lying where the preview opens', async () => {
  const page = await openHostWithLinkUnderPreview();
  await page.longPress('#target', HOLD_MS - 80);
  assert.ok(await waitUntil(async () => (await page.eval('location.pathname').catch(() => '')) === '/page.html'), 'link followed');
});

test('links the browser should handle itself are never previewed: mail, jumps within the page', async () => {
  const page = await openHost();
  for (const selector of ['#mail', '#jump']) {
    await page.longPress(selector, HOLD_MS + 150);
    await sleep(100);
    assert.equal((await previewState(page)).open, false, selector);
  }
});

test('a link inside a shadow root on the page is previewable', async () => {
  const page = await openHost();
  const at = await page.eval(`(() => { const r = document.getElementById('shadow-link').shadowRoot.getElementById('inner').getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  await page.mouse('mouseMoved', at.x, at.y, { button: 'none' });
  await page.mouse('mousePressed', at.x, at.y, { buttons: 1 });
  await sleep(HOLD_MS + 150);
  await page.mouse('mouseReleased', at.x, at.y);
  assert.ok(await urlEnds(page, '/page.html'));
});

test('the context-menu command previews the link, or retargets an open preview', async () => {
  const page = await openHost();
  const tabId = await env.worker.eval(`chrome.tabs.query({}).then((tabs) => tabs.find((t) => t.url.includes('host.html')).id)`);
  const viaMenu = (path) => env.worker.eval(`chrome.tabs.sendMessage(${tabId},
    { action: 'previewLink', url: ${JSON.stringify(env.fixtures.url('target.test', path))} }, { frameId: 0 })`);
  await viaMenu('/page.html');
  assert.ok(await urlEnds(page, '/page.html'));
  await viaMenu('/page2.html');
  const second = await urlEnds(page, '/page2.html');
  assert.equal(second.canGoBack, true);
});

test('leaving the page removes the header rules even if the preview was never closed', async () => {
  const page = await openHost();
  await open(page);
  assert.ok((await liveRules()).length > 0);
  await page.goto(env.fixtures.url('host.test', '/other.html'));
  assert.ok(await waitUntil(async () => (await liveRules()).length === 0), 'rules removed');
});

test('a message from a frame that is not the preview cannot steer the preview', async () => {
  const page = await openHost();
  await open(page);
  // An impostor: a frame the page itself adds under the preview's old naming scheme, with a guessed token.
  await page.eval(`(() => { const f = document.createElement('iframe'); f.name = 'link-previewer-frame:guess.1';
    f.src = ${JSON.stringify(env.fixtures.url('other.test', '/page.html'))}; document.body.appendChild(f); })()`);
  await sleep(1200);
  const w = await windowState(page);
  assert.match(w.url, /target\.test.*\/page\.html$/, 'address bar still shows the real preview');
  assert.equal(w.canGoBack, false);
});

test('events the page makes up itself never open a preview', async () => {
  const page = await openHost();
  // Liveness: a real press opens one here, so a "nothing happened" below is the extension declining, not being absent.
  await open(page);
  await page.key('Escape');
  assert.ok(await waitUntil(async () => !(await previewState(page)).open));
  await page.eval(`(() => {
    const link = document.querySelector('#plain');
    link.addEventListener('click', (e) => e.preventDefault());
    link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, composed: true, shiftKey: true, button: 0 }));
    document.querySelector('#target').dispatchEvent(new PointerEvent('pointerdown',
      { bubbles: true, composed: true, button: 0, buttons: 1, pointerId: 1, pointerType: 'mouse', isPrimary: true }));
  })()`);
  await sleep(HOLD_MS + 300);
  assert.equal((await previewState(page)).open, false);
  assert.equal((await env.worker.eval('chrome.declarativeNetRequest.getSessionRules()')).length, 0, 'no header rules');
});
