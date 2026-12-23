# Chrome/background.js

The MV3 service worker. It turns header rewriting on for exactly the tabs that have a preview open, relays messages between the
preview iframe and the page hosting it, and owns the "Preview link" context-menu item. `components/shared.js` (message names, `log`) is prepended by `tools/build.sh`.

## Header rules
- Built from `previewingTabs` (tab id → hostname of the host page) on every change and installed as session rules. Each rebuild
  removes every installed session rule (read with `getSessionRules`), because session rules outlive a service-worker restart while
  in-memory bookkeeping does not; an earlier draft kept the ids in memory, and after a restart its update failed on a duplicate id and
  left a closed preview's rules on (test: the restart cases in `tests/unit/chrome-background.test.mjs`).
- Per tab, two `sub_frame` rules (response: drop framing and isolation headers, sandbox CSP, the `Set-Cookie` append below; request: fetch
  metadata that looks like a top-level navigation) and one subresource rule for the previewed page's own XHR, scripts, styles, images
  and fonts.
- A preview still hidden (loading during the hold, `speculative`) gets the same rules without the cookie rewrite: it may be an
  ordinary click, and a downgraded cookie would outlive the preview. The reveal sends `prepareToPreview` again to add it.
- **The cookie rewrite does not work in Chrome** (measured 2026-12-23, Chrome for Testing 1243, `tests/e2e/cookies.test.mjs`).
  DNR `append` on `set-cookie` adds a second header line, `; SameSite=None; Secure`, which Chrome drops (`NoCookieContent`). It
  neither changes existing cookies nor stores an empty one. From the cross-site preview frame only cookies the server itself marks
  `SameSite=None; Secure` are stored. The rule is kept as it was; it has no effect.
  - DNR offers `append`, `set` and `remove`, none of which edits a value: `set` would replace every cookie the server sent with one
    fixed line. So there is no fix within these rules. Re-setting cookies through `chrome.cookies` would need new permissions, which
    is the owner's call.
  - Even a working rewrite would miss the first document's cookies when it loads during the hold, before the rule is added.
- **Invariant (brief priority 1):** the subresource rule carries `excludedInitiatorDomains: [host]`, so nothing the host page itself
  requests is rewritten. With no hostname (a `file:` page, an IPv6 literal that DNR would reject) the subresource rule is left out: fail
  closed. Tests:
  `tests/unit/chrome-background.test.mjs`, and "host page headers untouched" in `tests/e2e/preview.test.mjs`.
- Known residue: DNR has no frame condition, so while a preview is open the `sub_frame` rules also apply to the host page's other
  iframes, in that tab only, and the subresource rule applies to requests those iframes start (ads, widgets, embeds: their initiator
  is their own domain, not the host's). Excluding by initiator is impossible for the `sub_frame` rules because the preview iframe's
  initiator is the host page.
- A previewed page on the same site as the host keeps its own subresource headers (they are excluded with the host); it needs no
  rewriting there because its cookies are first-party.

## Lifecycle
- `previewingTabs` is mirrored to `chrome.storage.session` because the worker can stop while a preview is open. The restore is
  asynchronous and the worker may have been woken by the very event that ends the preview, so every handler waits for `restored`
  first; `prepareToPreview` is therefore answered asynchronously. The restore also rebuilds the rules once, so rules left by a
  crash or an older format are removed at start.
- Rule updates are chained on one promise so a slow update can never land after a newer one. A failed update is logged and does not
  block later ones.
- **`prepareToPreview` is answered only when its own update has settled**, with `ready: false` if it failed (the page then shows
  its "Context Expired" notice and creates no frame). The reveal call ignores the answer; a failed rebuild on navigation inside the
  preview closes on that notice too, although the earlier rules stay installed (read in the code, not tested). Never earlier: the page creates the iframe on the answer,
  and a frame that requests its page before the rules exist is refused by the page's framing headers. Up to 2.4.0 the answer went
  out as soon as the update was queued; on a busy machine the preview then showed a refused page (seen as failures of the redirect
  and notice cases in `tests/e2e/window.test.mjs` under CPU load: 2 of 3 runs before, 0 of 5 after). Test: "is not answered before
  the header rules are installed" in `tests/unit/chrome-background.test.mjs`.
- A tab that closes loses its preview and its rules. A URL change (`tabs.onUpdated` with a `url`) is either a real navigation or the
  page rewriting its own URL (`pushState`, hash), reported identically (status `loading` in both). The background asks the document
  that opened the preview (`isPreviewAlive`, sent to its `documentId`): a replaced document cannot answer, and anything but a live
  "yes" ends the preview (fail closed). Test: the pushState cases in `tests/unit/chrome-background.test.mjs` and
  `tests/e2e/preview.test.mjs`. Firefox asks frame 0 and compares a preview id instead
  (`docs/code/Firefox/background.js.md`).

## Messages
- `prepareToPreview` and `clearPreview` are accepted only from a tab's top frame (`sender.frameId === 0`): a sub-frame, which may be
  the previewed page's own frame running our content script, cannot turn rewriting on or off.
- The frame's messages (`RELAYED`) are accepted only from sub-frames of a tab that is previewing, and forwarded to frame 0 of that
  tab with only `token`, `url` and `kind` copied. The page checks the token (`ui.js`).
- The context-menu item is created in `onInstalled` (menus persist in MV3) and sends `previewLink` to frame 0 of the tab, for
  http(s) links only. It is the way in for input the press engine cannot time: a touchpad that cannot hold, assistive tech.
  Tests: the relay and menu cases in `tests/unit/chrome-background.test.mjs`, "the context-menu command" in
  `tests/e2e/window.test.mjs` (the message path; the menu UI itself is not driven by a test).
