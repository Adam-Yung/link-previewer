// What Chrome does with cookies set inside the preview, on the real extension. These record a known limitation: the background asks
// DNR to append "; SameSite=None; Secure" to Set-Cookie, and Chrome adds that as a header line of its own, which it then drops. No
// existing cookie changes (docs/code/Chrome/background.js.md). If one of these fails, Chrome or the rules changed: measure again.
import assert from 'node:assert/strict';
import { after, afterEach, before, test } from 'node:test';
import { HOLD_MS, clearStorage, setup, teardown, waitUntil } from './lib/harness.mjs';

let env;
before(async () => { env = await setup(); });
after(async () => { await teardown(env); });
afterEach(async () => {
  await env.browser.closePages();
  await env.browser.cdp.send('Storage.clearCookies');
});

async function openCookiePreview() {
  await clearStorage(env.worker);
  const page = await env.browser.newPage(env.fixtures.url('host.test', '/host.html'));
  await page.longPress('#cookies', HOLD_MS + 150);
  const frame = await page.frameSession(env.fixtures.url('target.test', '/cookies.html'));
  assert.ok(frame, 'preview iframe appeared');
  await frame.extensionWorld();
  // The cookie rule arrives with the reveal; without it the measurement below would say nothing about it.
  const installed = await waitUntil(() => env.worker.eval(`chrome.declarativeNetRequest.getSessionRules()
    .then((rules) => rules.some((r) => r.action.responseHeaders?.some((h) => h.header === 'set-cookie')))`));
  assert.ok(installed, 'cookie rule installed');
  return frame;
}

const storedCookies = async () => (await env.browser.cdp.send('Storage.getCookies')).cookies.map((c) => c.name).sort();

test('the preview does not get unmarked or Lax cookies stored', async () => {
  const frame = await openCookiePreview();
  await frame.eval(`fetch('/api/cookies').then((r) => r.status)`);
  assert.ok(await waitUntil(async () => (await storedCookies()).includes('fetch-none')), 'response cookies processed');
  assert.deepEqual(await storedCookies(), ['fetch-none', 'page-none']);
});

test('the appended SameSite text is an empty cookie line of its own, which Chrome drops', async () => {
  const frame = await openCookiePreview();
  const responses = [];
  const off = env.browser.cdp.onEvent((m) => {
    if (m.method === 'Network.responseReceivedExtraInfo' && m.sessionId === frame.sessionId) responses.push(m.params);
  });
  await frame.send('Network.enable');
  await frame.eval(`fetch('/api/cookies').then((r) => r.status)`);
  const response = await waitUntil(() => responses.find((r) => r.blockedCookies.length));
  off();
  assert.ok(response, 'response with rejected cookies seen');
  const blocked = Object.fromEntries(response.blockedCookies.map((b) => [b.cookieLine, b.blockedReasons]));
  assert.deepEqual(blocked['; SameSite=None; Secure'], ['NoCookieContent']);
  // The server's own lines arrive as sent.
  assert.deepEqual(Object.keys(blocked).sort(),
    ['; SameSite=None; Secure', 'fetch-lax=1; Path=/; SameSite=Lax', 'fetch-unmarked=1; Path=/']);
});
