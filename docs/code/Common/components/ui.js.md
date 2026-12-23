# Common/components/ui.js

Builds, navigates and closes the preview window. One record, `state.preview`, holds everything about the open preview.

## Opening
- **Two-step open.** `createPreview(url, { hidden: true })` builds everything and starts the load while showing nothing (the host has
  `data-hidden`: not visible, not hit-tested, so the click the user may still be making reaches the page; the frame sets its own `visibility`
  once loaded, so the stylesheet switches pointer events off as well. Tests: "lying where the preview opens" in both e2e suites). `revealPreview()` shows it
  and only then takes over the page (close key, backdrop, scroll lock, focus). `discardSpeculativePreview()` removes an unrevealed
  preview and clears the header rules. A hidden preview is announced to the background as `speculative`, which holds back the cookie
  rule (no effect in Chrome) until the reveal asks for the full rules.
- **Armed.** A preview shown while the opening press is still down is `data-unarmed`: its backdrop and controls ignore input until
  `armPreview()`, called shortly after the release. The release of the opening press must not close a preview or press a button that
  appeared under the finger.
- A lost extension context is reported when the user can see it: at once for a shown preview, at reveal for a hidden one, never for
  one already discarded.

## Loading
- `prepareToPreview` must be answered before the iframe exists: the background installs the header rules first, or the framed page is
  refused by its own X-Frame-Options. The iframe is created, with its `src`, only then.
- Each load is a `render` with a random `id`; the iframe is named `FRAME_NAME_PREFIX + id + '.' + n`. `onFrameMessage()` drops any
  message whose token is not the current render's, so a stale frame or another frame on the page cannot steer the preview. Test: "a
  message from a frame that is not the preview" in `tests/e2e/window.test.mjs`.
- **The frame reports where it is** (`frameLocation`, from `content_iframe.js`): `load` replaces the current history entry (the URL
  after redirects), `push`/`replace` follow in-page routing, `leaving` shows the loading bar for a navigation the frame started
  itself (a form, a script). The address bar shows what the frame reports, not what was asked for.
- **Honest failure.** If the iframe fires `load` and no report arrives within `NO_REPORT_GRACE_MS`, the content script did not run
  there: the browser showed an error page or refused the frame. The window says so and offers "open in a new tab". A load that has
  not finished after `LOAD_TIMEOUT_MS` gets a "slow" notice and keeps going. A page that reports normally never gets a notice.
- Same-document navigation (only the hash differs) updates `src` in place instead of rebuilding the iframe.
- Image URLs (by extension) render as `<img>`; if that fails, the URL is retried as a page.

## Layout and closing
- Scroll lock: a modal preview locks the page; the pocket window locks it only while the mouse is over it. Focus moving into the
  frame locks nothing, since touch and keyboard give no matching "left" event and the page would stay locked.
- `applyLayout()` picks the layout (`sizing.js`) and is run again on viewport changes (rotation, split screen); a sheet becomes a
  window on a wider screen and back.
- `onPreviewKey()` listens in the capture phase and stops the close key from reaching the page (a page's own Escape handler would
  otherwise also run).
- Closing fades out (`CLOSE_FADE_MS`), removes the host element, restores scroll, animations and focus, and tells the background
  (`clearPreview`) so the header rules go. `destroyPreview()` is the same without the fade, for `pagehide`.
