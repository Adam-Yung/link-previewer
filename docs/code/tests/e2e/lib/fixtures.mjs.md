# tests/e2e/lib/fixtures.mjs

One HTTPS server for every fixture host, routed by path, with a throwaway self-signed certificate made by `openssl` at start-up.

- Target pages send `X-Frame-Options: DENY`, `frame-ancestors 'none'` and COOP, so a preview only renders if the extension's header
  rewriting works.
- `/cookies.html` and `/api/cookies` set three cookies each (no `SameSite`, `Lax`, `None; Secure`), for
  `tests/e2e/cookies.test.mjs`. The host page links to the first as `#cookies`.
- `/api/headers` is the host page's own endpoint with CORP and `nosniff`; `window.headerProbe()` on the host page reads them back, which
  is how the suite proves the host page's requests are not rewritten.
- Routes are one table (`routes`), path → handler. Beyond the basic pages: `/strict.html` (a host page whose CSP forbids inline
  styles), `/redirect` (302 to `page2.html`), `/refused` (drops the connection), `/app.html` (a small single-page app that routes
  its own links with `pushState`), `/form.html` (a form that navigates on submit).
- Pages carry a viewport meta tag, as real mobile pages do; without it phone emulation lays out at 980 px.
- `?nodes=N` on the host page adds N rows with transitions, for the style-cost measurement.
- `requests` logs every request (method, host, path, time); the measurement counts what hovering sends.
- `close()` also drops keep-alive connections; without that `server.close()` waits for Chrome's idle sockets and the run hangs.
