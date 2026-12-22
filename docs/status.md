# Status

- Version 2.4.0 is tagged and built (`CHANGELOG`); store submission is pending. 2.3.0 is what the Chrome Web Store and AMO serve.
- **Unreleased, on branch `claude/vigilant-mayer-8ztkh6` (2026-12-22): the 3.0 rebuild** (`docs/decisions/revamp-3.md`). One press
  engine for mouse, touch and pen; a bottom sheet on phones; `gecko_android` declared; the UI entirely inside a shadow root with no
  injected CSS and no web-accessible resources; the preview frame reports its location (redirects, in-page routing, forms), and a
  page the browser refused gets a notice instead of an empty window; a "Preview link" context-menu item; a reload button; the
  settings page works on a phone and lists disabled sites. Version number not bumped: the owner's call.
- Header rewriting is limited to the preview's own requests in the previewing tab, holds back cookie rewriting until a preview is
  shown, and survives service-worker restarts without leaking rules (`docs/code/Chrome/background.js.md`). Firefox now limits it to
  the preview frame itself, and keeps a preview across a host `pushState` (`docs/code/Firefox/background.js.md`).
- A long press loads the preview during the hold; hovering sends no requests (`docs/features/performance.md`).
- Checked on 2026-12-22 in a Linux container: 72 unit tests, 54 e2e in Chrome for Testing 1243 (desktop, phone and tablet
  emulation), 12/12 in Firefox 162 desktop, eslint and the structure ratchet clean. **Not run:** the owner's gate and its doc gates
  (the framework is not in the container). **Not verified:** any real phone, Firefox for Android, real sites (`docs/todo.md`).
