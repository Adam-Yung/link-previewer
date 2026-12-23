// Shared setup for the e2e files: one fixture server and one browser per file, plus the page-level probes the tests read.
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { launchBrowser, requireChrome } from './browser.mjs';
import { startFixtures } from './fixtures.mjs';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../..');
export const DIST = join(ROOT, 'out/dist');
export const HOLD_MS = 500; // the extension's default long-press duration

export function buildChrome() {
  if (process.env.LP_SKIP_BUILD) return;
  execFileSync(join(ROOT, 'tools/build.sh'), ['chrome'], { cwd: ROOT, stdio: 'ignore' });
}

// A throw from a test hook would fail every test in the file with the same message, so a missing Chrome ends the file's process.
function exitWithoutChrome() {
  try {
    requireChrome();
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}

export async function setup() {
  exitWithoutChrome(); // before the build and the fixture server, whose open socket would keep the process alive until the timeout
  buildChrome();
  const fixtures = await startFixtures();
  const browser = await launchBrowser(DIST);
  const worker = await browser.serviceWorker();
  return { fixtures, browser, worker };
}

export async function teardown({ fixtures, browser }) {
  await browser.close();
  await fixtures.close();
}

export const previewState = (page) => page.eval(`(() => {
  const host = document.getElementById('link-preview-host');
  const frame = host?.shadowRoot.getElementById('link-preview-iframe');
  return { open: !!host, src: frame?.src || null, url: host?.shadowRoot.querySelector('.link-preview-url')?.textContent || null };
})()`);

// The preview window as the user sees it: layout classes, geometry, what the bar says.
export const windowState = (page) => page.eval(`(() => {
  const host = document.getElementById('link-preview-host');
  const root = host?.shadowRoot;
  const box = root?.getElementById('link-preview-container');
  if (!box) return null;
  const r = box.getBoundingClientRect();
  const notice = root.getElementById('link-preview-notice');
  return {
    classes: box.className, left: Math.round(r.left), top: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height),
    visible: getComputedStyle(host).visibility !== 'hidden',
    url: root.querySelector('.link-preview-url').textContent,
    canGoBack: !root.getElementById('link-preview-back').disabled,
    notice: notice.hidden ? null : notice.firstElementChild.textContent,
    viewport: { width: document.documentElement.clientWidth, height: document.documentElement.clientHeight },
  };
})()`);

// Centre of a control inside the preview's shadow root, in page coordinates.
export const controlCenter = (page, selector) => page.eval(`(() => {
  const r = document.getElementById('link-preview-host').shadowRoot.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
})()`);

export async function waitUntil(fn, timeoutMs = 5000, stepMs = 25) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const value = await fn();
    if (value) return value;
    await sleep(stepMs);
  }
  return null;
}

// Page coordinates of an element inside the preview iframe, so mouse input can be aimed at it from the top-level page.
export async function pointInPreview(page, frame, selector) {
  const box = await page.eval(`(() => {
    const r = document.getElementById('link-preview-host').shadowRoot.getElementById('link-preview-iframe').getBoundingClientRect();
    return { x: r.left, y: r.top };
  })()`);
  const inner = await frame.center(selector);
  return { x: box.x + inner.x, y: box.y + inner.y };
}

export async function clearStorage(worker) {
  await worker.eval('chrome.storage.local.clear()');
}
