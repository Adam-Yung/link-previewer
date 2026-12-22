import assert from 'node:assert';
import { test } from 'node:test';
import { flush, loadScripts } from '../helpers/sandbox.mjs';

const TARGET = 'https://target.test/page';
const PREVIEW_FRAME = 12;

function load() {
  const env = loadScripts(['Common/components/shared.js', 'Firefox/background.js'],
    ['message', 'requestHeadersListener', 'responseHeadersListener']);
  const fromPage = (request, tabId = 7) =>
    env.api.runtime.onMessage.fire(request, { tab: { id: tabId, url: 'https://host.test/search' }, url: 'https://host.test/search', frameId: 0 }, () => {});
  const prepare = (tabId = 7, extra = {}) =>
    fromPage({ action: env.message.prepareToPreview, url: `${TARGET}#top`, previewId: 'p1', ...extra }, tabId);
  // The request the preview iframe makes for the announced page: a direct child frame of the page.
  const frameRequest = (extra = {}) => ({
    type: 'sub_frame', tabId: 7, frameId: PREVIEW_FRAME, parentFrameId: 0, url: TARGET, frameAncestors: [{ frameId: 0 }],
    requestHeaders: [{ name: 'Sec-Fetch-Dest', value: 'iframe' }, { name: 'Accept', value: '*/*' }], responseHeaders: frameHeaders(), ...extra,
  });
  return { ...env, fromPage, prepare, frameRequest };
}

const frameHeaders = () => [
  { name: 'X-Frame-Options', value: 'DENY' },
  { name: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
  { name: 'Cross-Origin-Resource-Policy', value: 'same-origin' },
  { name: 'Set-Cookie', value: 'sid=1; SameSite=Strict' },
];
const names = (headers) => headers.map((h) => h.name.toLowerCase());
const cookie = (headers) => headers.find((h) => h.name.toLowerCase() === 'set-cookie').value;

test('the preview frame can be framed, and asks for its page like a top-level navigation', () => {
  const env = load();
  env.prepare();
  const sent = env.requestHeadersListener(env.frameRequest());
  assert.equal(sent.requestHeaders.find((h) => h.name === 'Sec-Fetch-Dest').value, 'document');
  const { responseHeaders } = env.responseHeadersListener(env.frameRequest());
  assert.ok(!names(responseHeaders).includes('x-frame-options'));
  assert.match(responseHeaders.at(-1).value, /^sandbox /);
});

test("the host page's other frames are untouched while it previews", () => {
  const env = load();
  env.prepare();
  env.requestHeadersListener(env.frameRequest());
  const ad = env.frameRequest({ frameId: 30, url: 'https://ads.test/slot' });
  assert.deepEqual(env.requestHeadersListener(ad), {});
  assert.deepEqual(env.responseHeadersListener(ad), {});
});

test('a frame that asks for the same URL from deeper in the page is not taken for the preview', () => {
  const env = load();
  env.prepare();
  const nested = env.frameRequest({ frameId: 31, parentFrameId: 30, frameAncestors: [{ frameId: 30 }, { frameId: 0 }] });
  assert.deepEqual(env.responseHeadersListener(nested), {});
});

test('requests from tabs that are not previewing are untouched', () => {
  const env = load();
  env.prepare();
  for (const type of ['xmlhttprequest', 'sub_frame']) {
    assert.deepEqual(env.responseHeadersListener(env.frameRequest({ type, tabId: 99 })), {}, `${type} in another tab was rewritten`);
  }
});

test("the host page's own XHRs are untouched while it previews", () => {
  const env = load();
  env.prepare();
  env.requestHeadersListener(env.frameRequest());
  const xhr = { type: 'xmlhttprequest', tabId: 7, frameId: 0, parentFrameId: -1, url: 'https://host.test/api', frameAncestors: [], responseHeaders: frameHeaders() };
  assert.deepEqual(env.responseHeadersListener(xhr), {});
});

test("the previewed page's own XHRs keep working (cookies settable inside the preview), also from frames nested in it", () => {
  const env = load();
  env.prepare();
  env.requestHeadersListener(env.frameRequest());
  const own = env.responseHeadersListener(env.frameRequest({ type: 'xmlhttprequest', url: 'https://target.test/api' }));
  assert.match(cookie(own.responseHeaders), /SameSite=None/);
  assert.ok(!names(own.responseHeaders).includes('content-security-policy'), 'no sandbox policy on a subresource');
  const nested = env.responseHeadersListener(env.frameRequest({
    type: 'sub_frame', frameId: 40, parentFrameId: PREVIEW_FRAME, url: 'https://embed.test/', frameAncestors: [{ frameId: PREVIEW_FRAME }, { frameId: 0 }],
  }));
  assert.ok(!names(nested.responseHeaders).includes('x-frame-options'));
});

test('navigations inside the preview frame stay covered; a new load forgets the old frame', () => {
  const env = load();
  env.prepare();
  env.requestHeadersListener(env.frameRequest());
  const next = env.frameRequest({ url: 'https://target.test/page2' });
  assert.ok(!names(env.responseHeadersListener(next).responseHeaders).includes('x-frame-options'));
  env.prepare(7, { url: 'https://other.test/' });
  assert.deepEqual(env.responseHeadersListener(next), {});
});

test('after the preview closes nothing is rewritten', () => {
  const env = load();
  env.prepare();
  env.fromPage({ action: env.message.clearPreview });
  assert.equal(env.api.webRequest.onHeadersReceived.listeners.length, 0);
});

test('a preview still hidden during the hold never downgrades cookies; revealing it does', () => {
  const env = load();
  env.prepare(7, { speculative: true });
  env.requestHeadersListener(env.frameRequest());
  const hidden = env.responseHeadersListener(env.frameRequest());
  assert.equal(cookie(hidden.responseHeaders), 'sid=1; SameSite=Strict');
  assert.ok(!names(hidden.responseHeaders).includes('x-frame-options'));
  env.fromPage({ action: env.message.prepareToPreview, speculative: false, previewId: 'p1' });
  assert.match(cookie(env.responseHeadersListener(env.frameRequest()).responseHeaders), /SameSite=None/);
});

test('the host page rewriting its URL (pushState) keeps the preview; a real navigation ends it', async () => {
  const env = load();
  env.prepare();
  env.api.tabs.reply = () => ({ alive: true, previewId: 'p1' });
  env.api.tabs.onUpdated.fire(7, { url: 'https://host.test/search?page=2' });
  await flush();
  assert.equal(env.api.webRequest.onHeadersReceived.listeners.length, 1, 'kept after pushState');
  assert.deepEqual(env.api.calls.tabsSendMessage.at(-1).options, { frameId: 0 });

  // The new document has no preview, or one of its own: either way this one is over.
  env.api.tabs.reply = () => ({ alive: true, previewId: 'another' });
  env.api.tabs.onUpdated.fire(7, { url: 'https://elsewhere.test/' });
  await flush();
  assert.equal(env.api.webRequest.onHeadersReceived.listeners.length, 0);
});

test('a tab whose page cannot answer after a URL change loses its preview (fail closed)', async () => {
  const env = load();
  env.prepare();
  env.api.tabs.reply = () => { throw new Error('Could not establish connection'); };
  env.api.tabs.onUpdated.fire(7, { url: 'https://elsewhere.test/' });
  await flush();
  assert.equal(env.api.webRequest.onHeadersReceived.listeners.length, 0);
});

test('only the top frame can start a preview; frame messages are relayed to it alone', async () => {
  const env = load();
  const fromFrame = (request) =>
    env.api.runtime.onMessage.fire(request, { tab: { id: 7 }, url: TARGET, frameId: PREVIEW_FRAME }, () => {});
  fromFrame({ action: env.message.prepareToPreview, url: TARGET });
  assert.equal(env.api.webRequest.onHeadersReceived.listeners.length, 0);
  fromFrame({ action: env.message.updatePreviewUrl, url: 'https://evil.test/' });
  assert.equal(env.api.calls.tabsSendMessage.length, 0, 'no preview, no relay');
  env.prepare();
  fromFrame({ action: env.message.updatePreviewUrl, token: 't.1', url: 'https://evil.test/' });
  assert.equal(env.api.calls.tabsSendMessage.length, 0, 'a frame not yet seen loading the preview is not relayed');
  env.responseHeadersListener(env.frameRequest());
  // A frame nested in the previewed page can copy the preview frame's name, but not its frame id.
  env.api.runtime.onMessage.fire({ action: env.message.updatePreviewUrl, token: 't.1', url: 'https://evil.test/' },
    { tab: { id: 7 }, url: TARGET, frameId: PREVIEW_FRAME + 1 }, () => {});
  assert.equal(env.api.calls.tabsSendMessage.length, 0, 'a nested frame is not relayed');
  fromFrame({ action: env.message.updatePreviewUrl, token: 't.1', url: 'https://target.test/page2', junk: true });
  await flush();
  assert.deepEqual(env.api.calls.tabsSendMessage.at(-1),
    { tabId: 7, msg: { action: env.message.updatePreviewUrl, token: 't.1', url: 'https://target.test/page2' }, options: { frameId: 0 } });
});

test('without a context menu API (Android) the background still loads', () => {
  const env = loadScripts(['Common/components/shared.js', 'Firefox/background.js'], ['message'], { noContextMenus: true });
  assert.ok(env.message);
});
