# Revamp 3: touch, phones, and a rebuilt preview

All entries 2026-12-22, from one work session asked to rebuild for reliability, performance and touch. Verified in Chrome for Testing
(desktop, phone and tablet emulation) and Firefox 162 desktop; not on a real phone.

## One press engine on Pointer Events (2026-12-22)
- **What:** mouse, touch and pen go through `pointerdown`/`pointermove`/`pointerup`/`pointercancel`; mouse-only listeners are gone.
- **Weighed:** separate touch events beside the mouse code (two paths to keep in step, and touch listeners that must be non-passive to
  be of use); or Pointer Events, which both browsers ship on desktop and Android. Pointer Events win on brief priority 4 (parity) and 5
  (small code): one path, and `pointercancel` tells exactly when the browser took a touch for scrolling.
- **Risk:** none found in the suites; a page that stops `pointerdown` in its own capture listener on `window` before ours cannot,
  because content scripts at `document_start` register first.

## A long touch on a link opens the preview instead of the browser's link menu (2026-12-22)
- **What:** on touch and pen, holding a link opens the preview; the `contextmenu` the hold raises is swallowed. A setting
  (`touchLongPress`, default on) turns it off, after which touches are left alone entirely.
- **Weighed:** (a) a floating "preview" chip shown next to a link after a tap: an extra tap on every preview and UI on every page;
  (b) two-finger tap: undiscoverable, and clashes with pinch; (c) keep the native menu and add nothing: no touch support at all, since
  extensions cannot add to the link menu on Android; (d) take the long press. (d) is the extension's one gesture on desktop already,
  and what the user installed it for.
- **Cost:** the native menu's items (open in new tab, copy link, share) are no longer one hold away on enabled sites. The preview's
  bar has open-in-new-tab and copy; the per-site switch and the setting restore the native menu.
- **Timing:** Android raises `contextmenu` at about 400–500 ms, around the default 500 ms hold. If the menu event comes first it
  counts as the end of the hold, so the two never race.
- **Reverse:** default `touchLongPress` to false in `Common/components/shared.js`.

## Bottom sheet on phones (2026-12-22)
- **What:** on a compact viewport the preview is a full-width sheet from the bottom, modal, dismissed by its close button, a tap on
  the page above it, or pulling its bar down. No drag or resize handles there.
- **Why:** a 40% pocket window on a 390 px screen is unreadable, and resize handles are not usable with a finger at that size.
  Larger touch screens (tablets) keep the window, with handles enlarged for coarse pointers.
- **Compact is decided by the device as well as the viewport:** a phone showing a page without a viewport meta has a 980 px layout
  viewport and would otherwise get the desktop layout, zoomed out.
- **Not done:** the Android back button does not close the preview. Doing so means pushing an entry into the host page's history,
  which changes the page (brief anti-goal: a preview must not break the host page).

## The UI lives only in a shadow root; no injected CSS, no web-accessible resources (2026-12-22)
- **What:** `preview_style.css` is compiled into a constant at build time and adopted by the shadow root as a constructed sheet.
  The manifests have no `css` and no `web_accessible_resources`. The backdrop moved inside the shadow root.
- **Weighed:** `<link>` to a web-accessible stylesheet (pages can probe for it and fingerprint the extension; it flashes unstyled
  until loaded); a `<style>` element (at the mercy of how each browser applies a page's `style-src` to
  extension-made elements; not measured per browser); a constructed sheet (no element, so no `style-src` question, and
  synchronous). Constructed wins on priorities 1 and 2; the `<style>` element remains as the fallback where
  `adoptedStyleSheets` is missing. Tested on a strict-policy page in both browsers.
- **Also:** the page's `body` is never restyled any more; the backdrop takes pointer events instead.

## The frame reports its location; links are handled at click time (2026-12-22)
- **What:** the content script in the preview frame reports its URL at load and when the page routes in place, under a per-load
  token carried in the iframe's name. The address bar and history follow the reports. Link clicks inside the preview are taken over
  at `click` in the bubble phase and only if the page did not `preventDefault()`.
- **Why:** the host page cannot look into a cross-origin frame. Before, the address bar showed the URL that was asked for (wrong
  after any redirect), a form submission or script navigation was invisible, and the `mousedown` hook pre-empted single-page apps'
  own routers and rebuilt the iframe on every in-app link. A missing report after `load` is also the one reliable sign that the
  browser showed an error page instead of the site, which is now told to the user.
- **Security:** only the URL is reported, as before with link clicks; nothing of the page's content. The token stops any other
  frame in the tab from steering the preview. The background accepts set-up messages only from top frames.
- **Risk:** a page that calls `preventDefault()` on a link and then does nothing leaves the click without effect in the preview,
  as it would in a tab.

## Firefox rewrites only the preview frame's requests (2026-12-22)
- **What:** `webRequest` reports `frameId` and `frameAncestors`; the Firefox background now rewrites only the preview iframe and what
  is nested in it. The Origin/Referer spoof for extension-originated requests is removed.
- **Why:** priority 1. The earlier scoping (tab, minus the host's domain) still touched the host page's other iframes. Chrome's DNR
  has no frame condition, so Chrome keeps that residue (`docs/code/Chrome/background.js.md`); Firefox is now stricter than Chrome.
- **Evidence for dropping the spoof:** the smoke test's frame-forbidding fixture loads without it in Firefox 162. Real sites not
  tried (`docs/todo.md`).

## Firefox keeps the preview across host pushState (2026-12-22)
- **What:** the page gives each preview an id; after a URL change the background asks frame 0 whether that preview is still there.
- **Why:** parity with Chrome, which uses `documentId`. Closes the item in `docs/todo.md`. Fails closed.

## A "Preview link" context-menu item; the `contextMenus` permission (2026-12-22)
- **What:** right-click a link → Preview link. New permission `contextMenus` in both manifests.
- **Why:** a way in that needs no timing: touchpads where holding is awkward, switch and voice control, users who dislike the hold.
  `contextMenus` raises no install warning in Chrome or Firefox. Firefox for Android has no such API; the background guards for it.
- **Against:** one more permission in the list. Judged worth it for reach; reverse by removing the permission and the menu code.

## Content scripts run at document_start (2026-12-22)
- **What:** both entries moved from `document_idle` to `document_start`.
- **Why:** on a slow page the extension did nothing until the page settled, and the frame script reported late. The scripts only add
  three listeners at start and read settings; nothing touches the DOM until a preview opens. Measured cost: none visible in
  `tests/e2e/measure.mjs` (`docs/features/performance.md`).

## Firefox stays on Manifest V2, and Android is declared (2026-12-22)
- **What:** `browser_specific_settings.gecko_android: {}` added; no move to MV3 on Firefox.
- **Why:** blocking `webRequest` is what makes frame-scoped rewriting possible, and it is supported in MV2 on Firefox desktop and
  Android. Firefox MV3 keeps blocking webRequest too, so a later move is possible, but it buys nothing today and risks parity work.
- **Not verified:** installation and behaviour on Firefox for Android itself. Chrome for Android does not run extensions at all;
  touch support in Chrome is for touch-screen laptops, tablets running desktop Chrome, and Chromium browsers on Android that do
  load extensions.

## Version number left to the owner (2026-12-22)
- **What:** `package.json` stays at 2.4.0; the changes are under "Unreleased" in `CHANGELOG`.
- **Why:** 2.4.0 is tagged but not yet submitted to the stores, and the touch change alters a default gesture: whether this ships
  as 3.0.0, and whether 2.4.0 goes out first, is a release call.

## Released as 3.0.0 (2026-12-22)
- **What:** the rebuild ships as 3.0.0. The owner asked to "update the version number and create a release on github"; the number was
  picked by the session, from the name the rebuild already had in these docs.
- **Why a major version:** a long touch now replaces the browser's link menu by default, and there is a new permission.

## 3.0.1: `activeTab` dropped in Chrome, new icon (2026-12-22)
- **What:** Chrome's manifest no longer asks for `activeTab`; a new icon in both browsers.
- **Why:** the Chrome Web Store rejects permissions that are not needed. Its one use, the settings popup reading the current tab's
  address, is covered by `<all_urls>` (address still readable, all e2e tests pass without it). The old icon was unreadable at 16 px.
- **Firefox keeps `activeTab`:** the popup was not tested there without it. The owner agreed to the fixes and the release.

## Icon without a background tile (2026-12-23)
- **What:** `tools/icon.svg` is now two windows on a transparent background, the preview shifted right and up; the README shows it.
- **Why:** the owner's choice, from five new concepts and two variants of the 3.0.1 icon ("let's use 6a"). The front window is filled with
  the gradient, and a transparent gap replaces the shadow, so it holds on light and dark toolbars. The variant with a white page lost.
