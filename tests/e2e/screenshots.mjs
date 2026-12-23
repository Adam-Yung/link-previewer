// Store screenshots: the built extension on local pages with invented content, written to out/store/ (not committed).
//   node tests/e2e/screenshots.mjs          (builds the Chrome target first; LP_SKIP_BUILD=1 reuses out/dist)
//   desktop-window.png      1280x800, the floating window beside the list it was opened from
//   phone-bottom-sheet.png  1170x2532 (390x844 at scale 3), the sheet, in Chrome's phone emulation
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { launchBrowser, requireChrome } from './lib/browser.mjs';
import { DIST, HOLD_MS, ROOT, buildChrome, waitUntil } from './lib/harness.mjs';

const OUT = join(ROOT, 'out/store');
const HOST_URL = 'https://fernwick.test/reading-list';
const ARTICLE_LINK = '#bread';
const ARTICLE_TITLE = 'A patient loaf';

// Invented pages served here, not the shared fixtures: those look like test pages, and a listing must show no real site or name.
const page = (title, style, body) => `<!doctype html><meta charset="utf-8"><title>${title}</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>body{margin:0;font:16px/1.6 system-ui,sans-serif;color:#1d2733} a{color:#1f5fbf} ${style}</style>${body}`;

const story = (id, href, title, about) => `<li><a ${id ? `id="${id}"` : ''} href="${href}">${title}</a><p>${about}</p></li>`;

const READING_LIST = page('Fernwick Weekly', `
  body{background:#f6f4ef} header{background:#24453b;color:#fff;padding:18px 32px;font-size:22px;font-weight:700}
  main{max-width:520px;padding:12px 32px} h1{font-size:28px;margin:12px 0} ul{list-style:none;padding:0;margin:0}
  li{padding:14px 0;border-bottom:1px solid #ddd8cc} li a{font-size:19px;font-weight:600} li p{margin:4px 0 0;color:#5a6472}
  @media (max-width:600px){header{padding:14px 20px} main{padding:8px 20px}}`, `
<header>Fernwick Weekly</header>
<main><h1>This week's reading</h1><ul>
${story('bread', 'https://almanac.test/a-patient-loaf', ARTICLE_TITLE, 'Why an overnight rise does most of the kneading for you.')}
${story('', 'https://almanac.test/balcony-herbs', 'Herbs for a north-facing balcony', 'Six that put up with shade, wind and neglect.')}
${story('', 'https://almanac.test/night-trains', 'The return of the night train', 'A sleeper berth, a paper ticket and breakfast at the border.')}
${story('', 'https://almanac.test/repair-cafe', 'Inside a repair café', 'Volunteers, soldering irons and a very old toaster.')}
${story('', 'https://almanac.test/tide-pools', 'Reading a tide pool', 'What to look for in the hour before the water comes back.')}
</ul></main>`);

const ARTICLE = page(ARTICLE_TITLE, `
  body{background:#fffdf8} .hero{height:170px;background:linear-gradient(135deg,#f0b45b,#b9582f)}
  article{padding:8px 28px 32px;max-width:640px} h1{font:700 30px/1.25 Georgia,serif;margin:18px 0 6px}
  .by{color:#7a6f63;font-size:14px;margin:0} h2{font:700 20px Georgia,serif;margin:24px 0 4px}`, `
<div class="hero"></div>
<article><h1>${ARTICLE_TITLE}</h1><p class="by">The Fernwick Almanac · 4 minute read</p>
<p>Good bread asks for less work than its reputation suggests. Mix flour, water, salt and a spoonful of starter in the evening,
cover the bowl, and go to bed. By morning the dough has doubled and grown glossy.</p>
<h2>What the hours do</h2>
<p>Water lets the proteins in the flour find one another and link up. Given a long, cool night, they build the structure that ten
minutes of kneading would have forced.</p>
<h2>In the morning</h2>
<p>Fold the dough over itself twice, let it rest while the oven and a heavy pot get very hot, then bake it covered so that it
rises in its own steam. Lift the lid for the last fifteen minutes to brown the crust.</p></article>`);

const PAGES = { 'fernwick.test/reading-list': READING_LIST, 'almanac.test/a-patient-loaf': ARTICLE };

async function startSite() {
  const dir = mkdtempSync(join(tmpdir(), 'lp-shot-cert-'));
  const [key, cert] = [join(dir, 'key.pem'), join(dir, 'cert.pem')];
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, '-days', '2',
    '-subj', '/CN=fernwick.test'], { stdio: 'ignore' });
  const server = createServer({ key: readFileSync(key), cert: readFileSync(cert) }, (req, res) => {
    const body = PAGES[`${req.headers.host}${req.url}`];
    // The article refuses framing, as many real sites do.
    const headers = req.headers.host === 'almanac.test' ? { 'X-Frame-Options': 'DENY' } : {};
    res.writeHead(body ? 200 : 404, { 'Content-Type': 'text/html; charset=utf-8', ...headers });
    res.end(body || '');
  });
  rmSync(dir, { recursive: true, force: true });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    port: server.address().port,
    close: () => new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); }),
  };
}

// The preview is on screen, its page has loaded and reported in, and the loading bar has stopped.
const settled = (tab) => tab.eval(`(() => {
  const host = document.getElementById('link-preview-host');
  const root = host?.shadowRoot;
  return !!root && getComputedStyle(host).visibility !== 'hidden'
    && !!root.getElementById('link-preview-iframe')?.classList.contains('loaded')
    && !root.getElementById('link-preview-address-bar').classList.contains('is-loading')
    && root.getElementById('link-preview-notice').hidden;
})()`);

async function capture(tab, name, { width, height, scale }) {
  assert.ok(await waitUntil(() => settled(tab), 8000), `${name}: the preview did not finish loading`);
  const frame = await tab.frameSession('https://almanac.test/');
  assert.equal(await frame?.eval('document.title'), ARTICLE_TITLE, `${name}: the preview does not show the article`);
  await sleep(500); // the opening animation and the frame's fade-in
  const { data } = await tab.send('Page.captureScreenshot', { format: 'png' });
  const png = Buffer.from(data, 'base64');
  // A PNG's header carries its width and height at bytes 16 and 20.
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [width * scale, height * scale], `${name}: wrong size`);
  writeFileSync(join(OUT, name), png);
  console.log(join(OUT, name));
}

async function openList(browser, { width, height, scale, mobile }) {
  const tab = await browser.newPage();
  await tab.send('Emulation.setDeviceMetricsOverride',
    { width, height, deviceScaleFactor: scale, mobile, screenWidth: width, screenHeight: height });
  if (mobile) await tab.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await tab.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
  await tab.goto(HOST_URL);
  return tab;
}

// One browser per screen: the scale factor has to be the browser's own. Set through emulation alone, Chrome draws the cross-site
// preview frame at a different scale than the page around it.
async function shoot(port, name, screen, open) {
  // Every *.test host, on any port, goes to the site above: the address bar shows URLs without a port.
  // The scale is a launch flag: set through CDP emulation alone, the cross-site frame is drawn at another scale than the page.
  const browser = await launchBrowser(DIST,
    { args: [`--host-resolver-rules=MAP *.test 127.0.0.1:${port}`, `--force-device-scale-factor=${screen.scale}`, '--hide-scrollbars'] });
  try {
    await browser.serviceWorker();
    const tab = await openList(browser, screen);
    await open(tab);
    await capture(tab, name, screen);
  } finally {
    await browser.close();
  }
}

requireChrome(); // before the build and the server
buildChrome(); // clears out/, so the folder is made afterwards
mkdirSync(OUT, { recursive: true });
const site = await startSite();
try {
  await shoot(site.port, 'desktop-window.png', { width: 1280, height: 800, scale: 1, mobile: false },
    (tab) => tab.longPress(ARTICLE_LINK, HOLD_MS + 200));
  await shoot(site.port, 'phone-bottom-sheet.png', { width: 390, height: 844, scale: 3, mobile: true },
    (tab) => tab.touchHold(ARTICLE_LINK, HOLD_MS + 250));
} finally {
  await site.close();
}
