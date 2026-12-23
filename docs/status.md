# Status

- Version 3.0.1 (2026-12-22, `CHANGELOG`) is the current release, on GitHub; store submission is pending. It fixes clicks on links
  lying under the unseen, still-loading preview, which 3.0.0 lost. 2.3.0 is what the Chrome Web
  Store and AMO serve; 2.4.0 was still waiting for submission when 3.0.0 replaced it.
- **3.0.0 is the rebuild for touch and phones** (`docs/decisions/revamp-3.md`). One press
  engine for mouse, touch and pen; a bottom sheet on phones; `gecko_android` declared; the UI entirely inside a shadow root with no
  injected CSS and no web-accessible resources; the preview frame reports its location (redirects, in-page routing, forms), and a
  page the browser refused gets a notice instead of an empty window; a "Preview link" context-menu item; a reload button; the
  settings page works on a phone and lists disabled sites.
- Header rewriting is limited to the preview's own requests in the previewing tab, leaves cookies alone in Chrome (Firefox rewrites them, only once a preview is
  shown), and survives service-worker restarts without leaking rules (`docs/code/Chrome/background.js.md`). Firefox now limits it to
  the preview frame itself, and keeps a preview across a host `pushState` (`docs/code/Firefox/background.js.md`).
- A long press loads the preview during the hold; hovering sends no requests (`docs/features/performance.md`).
- Checked on 2026-12-22: 73 unit tests, lint, structure ratchet and doc gates on the owner's Mac; 57 e2e in Google Chrome 156 and 14/14
  in Firefox 159 on prisma-vm; the 3.0.0 suites in Chrome for Testing 1243 and Firefox 162 in a Linux container. The e2e suites cannot
  run on the owner's Mac (`docs/guides/testing.md`). **Not verified:** any real phone, Firefox for Android, real sites (`docs/todo.md`).
- Since 3.0.1, not released: a failed header-rule update is no longer answered as ready; the e2e suite stops at once without
  Chrome; `tests/e2e/screenshots.mjs` makes the store screenshots; the Chrome cookie rule, measured to do nothing, is removed;
  a new icon without a background tile (`tools/icon.svg`), which the 3.0.1 zips do not have.
