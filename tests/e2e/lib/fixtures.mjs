// Local HTTPS fixture sites. Chrome maps every *.test host to 127.0.0.1, so host.test and target.test are different sites, the way a
// search page and a result are. Target pages send the headers that normally forbid framing, so a preview only works if the
// extension's header rewriting does.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export function selfSignedCert() {
  const dir = mkdtempSync(join(tmpdir(), 'lp-cert-'));
  const key = join(dir, 'key.pem');
  const cert = join(dir, 'cert.pem');
  execFileSync('openssl', [
    'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, '-days', '2',
    '-subj', '/CN=host.test', '-addext', 'subjectAltName=DNS:host.test,DNS:target.test,DNS:other.test',
  ], { stdio: 'ignore' });
  const pair = { key: readFileSync(key), cert: readFileSync(cert) };
  rmSync(dir, { recursive: true, force: true });
  return pair;
}

const FRAME_FORBIDDING_HEADERS = {
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy': "frame-ancestors 'none'",
  'Cross-Origin-Opener-Policy': 'same-origin',
};

// One cookie per SameSite case, set by the server. Chrome stores only the last of the three from a cross-site frame.
const COOKIES = {
  unmarked: 'unmarked=1; Path=/',
  lax: 'lax=1; Path=/; SameSite=Lax',
  none: 'none=1; Path=/; SameSite=None; Secure',
};
const cookieHeaders = (prefix) => Object.values(COOKIES).map((cookie) => `${prefix}-${cookie}`);

const VIEWPORT = '<meta name="viewport" content="width=device-width, initial-scale=1">';

function hostPage(origin, query) {
  const filler = Number(query.get('nodes') || 0);
  const rows = Array.from({ length: filler }, (_, i) => `<div class="row" style="transition: color .2s">row ${i}</div>`).join('');
  return `<!doctype html><title>host</title>${query.has('desktop') ? '' : VIEWPORT}
<style>body{font:16px sans-serif;margin:0;padding:20px} a{display:inline-block;padding:8px;margin:8px}</style>
<a id="target" href="https://target.test:${origin.port}/page.html">target</a>
<a id="slow" href="https://target.test:${origin.port}/slow.html?ms=400">slow target</a>
<a id="same" href="https://host.test:${origin.port}/other.html">same-site page</a>
<a id="plain" href="https://other.test:${origin.port}/page.html">plain</a>
<a id="spa" href="https://target.test:${origin.port}/page.html" onclick="event.preventDefault()">in-app link</a>
<a id="redirect" href="https://target.test:${origin.port}/redirect">redirecting link</a>
<a id="refused" href="https://target.test:${origin.port}/refused">dead link</a>
<a id="app" href="https://target.test:${origin.port}/app.html">single-page app</a>
<a id="form" href="https://target.test:${origin.port}/form.html">form page</a>
<a id="cookies" href="https://target.test:${origin.port}/cookies.html">page that sets cookies</a>
<a id="jump" href="#filler">jump down this page</a>
<a id="mail" href="mailto:someone@example.test">mail</a>
<span id="shadow-link"></span>
<script>
  document.getElementById('shadow-link').attachShadow({ mode: 'open' }).innerHTML =
    '<a id="inner" style="display:inline-block;padding:8px" href="https://target.test:${origin.port}/page.html">link in a shadow root</a>';
</script>
<div id="spinner" style="width:10px;height:10px;background:#09f;animation:spin 1s linear infinite"></div>
<style>@keyframes spin { to { transform: rotate(360deg) } }</style>
<div id="filler">${rows}</div>
<script>
  window.headerProbe = async () => {
    const res = await fetch('/api/headers', { cache: 'no-store' });
    return { corp: res.headers.get('cross-origin-resource-policy'), xcto: res.headers.get('x-content-type-options') };
  };
</script>`;
}

// A page that routes its own links: the click is cancelled and the URL rewritten, the way single-page apps navigate.
function appPage(port) {
  return `<!doctype html><title>app</title>${VIEWPORT}
<style>body{font:16px sans-serif;margin:0;padding:20px} a{display:inline-block;padding:8px;margin:8px}</style>
<h1 id="view">home</h1>
<a id="route" href="/app/settings">settings (in-app)</a>
<a id="next" href="https://target.test:${port}/page2.html">next page</a>
<script>
  document.getElementById('route').addEventListener('click', (e) => {
    e.preventDefault();
    history.pushState({}, '', e.currentTarget.getAttribute('href'));
    document.getElementById('view').textContent = 'settings';
  });
</script>`;
}

function formPage(port) {
  return `<!doctype html><title>form</title>
<form action="https://target.test:${port}/page2.html" method="get"><input name="q" value="1"><button id="submit">go</button></form>`;
}

function targetPage(title, port) {
  return `<!doctype html><title>${title}</title>${VIEWPORT}
<style>body{font:16px sans-serif;margin:0;padding:20px} a{display:inline-block;padding:8px;margin:8px}</style>
<h1>${title}</h1>
<a id="next" href="https://target.test:${port}/page2.html">next page</a>`;
}

export async function startFixtures() {
  const requests = [];
  const server = createServer(selfSignedCert(), (req, res) => {
    const url = new URL(req.url, `https://${req.headers.host}`);
    requests.push({ method: req.method, host: url.hostname, path: url.pathname, at: Date.now() });
    route(url, req, res);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;

  const html = (res, body, headers = {}) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
    res.end(body);
  };
  const framed = (body) => (url, req, res) => html(res, body, FRAME_FORBIDDING_HEADERS);
  const routes = {
    '/host.html': (url, req, res) => html(res, hostPage({ port }, url.searchParams)),
    // A host page whose own policy forbids inline styles and anything not from itself.
    '/strict.html': (url, req, res) => html(res, hostPage({ port }, url.searchParams).replace(/<script>[\s\S]*?<\/script>/g, ''),
      { 'Content-Security-Policy': "default-src 'self'; style-src 'none'; frame-src https:" }),
    '/other.html': (url, req, res) => html(res, targetPage('same-site', port)),
    '/page.html': framed(targetPage('target', port)),
    '/page2.html': framed(targetPage('target two', port)),
    '/app.html': framed(appPage(port)),
    '/app/settings': framed(appPage(port)),
    '/form.html': framed(formPage(port)),
    '/slow.html': (url, req, res) => {
      setTimeout(() => html(res, targetPage('slow', port), FRAME_FORBIDDING_HEADERS), Number(url.searchParams.get('ms') || 400));
    },
    '/cookies.html': (url, req, res) => html(res, targetPage('cookies', port),
      { ...FRAME_FORBIDDING_HEADERS, 'Set-Cookie': cookieHeaders('page') }),
    '/api/cookies': (url, req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Set-Cookie': cookieHeaders('fetch') });
      res.end('{}');
    },
    '/redirect': (url, req, res) => {
      res.writeHead(302, { Location: `https://target.test:${port}/page2.html`, 'Cache-Control': 'no-store' });
      res.end();
    },
    '/refused': (url, req) => req.socket.destroy(),
    '/api/headers': (url, req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cross-Origin-Resource-Policy': 'same-origin',
        'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' });
      res.end('{}');
    },
  };

  function route(url, req, res) {
    const handler = routes[url.pathname];
    if (handler) return handler(url, req, res);
    res.writeHead(404);
    res.end();
  }

  return {
    port,
    url: (host, path) => `https://${host}:${port}${path}`,
    requests,
    close: () => new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); }),
  };
}
