# Firefox/background.js

The MV2 background page, desktop and Android. Same job as `Chrome/background.js` with blocking `webRequest` instead of DNR: the
listeners are registered only while at least one tab has a preview open.

- **Invariant (brief priority 1), tighter than Chrome's:** `isPreviewRequest()` rewrites only requests made by the preview iframe
  or by frames nested in it (`frameId` / `frameAncestors`). The host page's requests, its other iframes, and every other tab are
  untouched. Tests: `tests/unit/firefox-background.test.mjs`; "the host page keeps CORP and nosniff" in `tests/e2e/firefox-smoke.mjs`.
- **How the preview frame is recognised:** the page announces the URL with `prepareToPreview`; the first `sub_frame` request that is
  a direct child of the top frame and asks for exactly that URL (fragment aside) is the preview, and its `frameId` is remembered. A
  later `prepareToPreview` (the next page in the same preview) re-arms the match. Residue: another iframe of the host page that loads
  the very same URL in that window would be taken for the preview.
- Request side: only fetch metadata on the frame's own navigation (`Sec-Fetch-Dest/Mode/Site` as a top-level navigation). The
  earlier Origin/Referer spoofing for requests "from the extension" is gone: the background starts no requests, and the smoke test
  passes without it (`docs/decisions/revamp-3.md`).
- Response side: framing and isolation headers dropped; the sandbox CSP is added to the frame's documents only; `SameSite=None` on
  cookies unless the preview is still hidden (`speculative`), as on Chrome.
- **Host `pushState`.** MV2 senders have no `documentId`. Each preview has a `previewId` made by the page; on a URL change the
  background asks frame 0 `isPreviewAlive` and keeps the preview only if the answer names the same id. A new document has no
  preview, or another id: fail closed.
- `prepareToPreview`/`clearPreview` only from frame 0. Relays only from the preview iframe's own `frameId`, which is stricter than
  Chrome (where the sender's parent is unknown and the content script's direct-child check does that job).
- `browser.contextMenus` is guarded: Firefox for Android has no context-menu API, and the background must still load there.
- A tab that navigates or closes loses its preview; the listeners go when the last preview does.
- Verified in Firefox 162 desktop against the local fixtures (12/12, 2026-12-22). Not verified: Firefox for Android itself, and
  real sites.
