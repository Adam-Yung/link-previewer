// What Chrome does with cookies set inside the preview, on the real extension. The extension leaves cookies alone on Chrome
// (docs/code/Chrome/background.js.md), so only cookies the server marks SameSite=None; Secure are stored.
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
  return frame;
}

const storedCookies = async () => (await env.browser.cdp.send('Storage.getCookies')).cookies.map((c) => c.name).sort();

test('the preview does not get unmarked or Lax cookies stored', async () => {
  const frame = await openCookiePreview();
  await frame.eval(`fetch('/api/cookies').then((r) => r.status)`);
  assert.ok(await waitUntil(async () => (await storedCookies()).includes('fetch-none')), 'response cookies processed');
  assert.deepEqual(await storedCookies(), ['fetch-none', 'page-none']);
});
