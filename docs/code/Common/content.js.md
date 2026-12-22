# Common/content.js

The host page's triggers. Loaded last in the top frame's content scripts, so `state`, `settings` and `createPreview` exist.

- **One press engine for mouse, touch and pen**, on Pointer Events. Three listeners are always on (`pointerdown`, `click`,
  `contextmenu`, capture phase on `window`); the move, up, cancel, drag and select listeners exist only while a press is being timed.
- **Trusted events only.** `pointerdown`, `click` and `contextmenu` made by the page's own script (`isTrusted` false) are ignored.
  Otherwise a page could open a preview of a URL of its choice without the user, which turns header rewriting on in that tab.
  Test: "events the page makes up itself" in `tests/e2e/window.test.mjs`.
- **Long press.** Primary button or contact only. The press is ended by release, `pointercancel` (the browser took the touch for
  scrolling), a drag, a text selection, or movement beyond `LONG_PRESS_SLOP_PX` (8 px mouse, 10 pen, 12 touch).
- **Touch.** A finger held on a link opens the preview in place of the browser's own link menu: the `contextmenu` event that the
  long touch raises is swallowed and, if the hold timer has not fired yet (Android raises the menu at about 400–500 ms), counts as
  the end of the hold. Open-in-new-tab and copy stay reachable from the preview's bar. `touchLongPress: false` in the settings turns
  this off and leaves touches entirely alone. Decision: `docs/decisions/revamp-3.md`.
- **After the press** (`AFTER_PRESS_MS`): the `click` and any `contextmenu` that the release produces are swallowed once, so the
  link is not also followed. The menu is suppressed only after a finger or pen press (a mouse hold raises none), and a click on the
  extension's own UI is never swallowed. The preview is armed (`ui.js`) 30 ms after the release.
- **Loading during the hold:** `SPECULATE_LEAD_MS` (250 ms) before the hold ends, never before `SPECULATE_MIN_MS` (300 ms), the
  preview is built hidden and starts loading; the hold reveals it. Every way a press ends early goes through `endPress`/`cancelPress`,
  which discards it, so the click itself still goes through. Cost and reasoning: `docs/features/performance.md`.
- **Preconnect:** the press adds a `<link rel="preconnect">` for the link's origin to the page (removed after 10 s). It runs in the
  page, not the background, so the connection is in the same network partition as the preview iframe. Hovering sends nothing.
- **Modifier + click** starts loading on `pointerdown` and opens on `click`, which is swallowed. Modifier + Enter on a focused link
  arrives as a `click` with no press and opens the same way, so the keyboard can preview.
- Links are found with `anchorFromEvent` (open shadow roots included); only http(s) links that leave the current document are
  previewable (`mailto:`, `javascript:` and in-page jumps keep their browser meaning).
- **Disabled site:** nothing is intercepted, the `click` included.
- While a preview is open, a plain click on a host-page link retargets the preview instead of navigating the tab; Ctrl/Cmd/Shift/Alt-click
  keep their browser meaning unless the key is the configured modifier.
- Messages from the background: `isPreviewAlive` (answered with the open preview's id, so a `pushState` on the host page does not end
  it), `previewLink` (the context-menu item), and the frame's relayed messages (`onFrameMessage` in `ui.js`).
- `pagehide` destroys the preview and so clears the header rules, also when the page goes into the back/forward cache.
- Tests: `tests/e2e/preview.test.mjs` (mouse triggers), `tests/e2e/touch.test.mjs`, `tests/e2e/window.test.mjs`,
  `tests/unit/speculation.test.mjs`. Not proven by a test: that arming is what keeps a center-stage preview open on release
  (removing it did not fail "opening in center stage with the mouse still down"; the swallowed click covers that case).
