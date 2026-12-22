# Common/components/shared.js

What every context shares: the message names, the settings defaults, and small pure helpers. Loaded in every frame by the first
content-script entry, by the settings page, and prepended to `background.js` by `tools/build.sh`, so it must not touch the DOM or
`window` at load time (the service worker has neither).

- Message names are the one list both sides agree on; add a message here, never as a string literal elsewhere.
- `FRAME_NAME_PREFIX`: the preview iframe's name is this prefix plus a token (`docs/code/Common/content_iframe.js.md`).
- `DEFAULT_SETTINGS` is frozen and is the only copy: the page (`global.js`) and the settings form both start from `defaultSettings()`.
  A key missing here is ignored everywhere.
- `isCloseKey()`: the settings page stores the space bar as `Space`, `KeyboardEvent.key` says `' '`. Test: `tests/unit/close-key.test.mjs`.
- `resolveTheme()`: `auto`, the default, follows `prefers-color-scheme` at the moment a preview or popup is built. Tests:
  `tests/unit/theme.test.mjs`, the dark-appearance case in `tests/e2e/preview.test.mjs`.
- `isWebUrl()` is the one test for "may be previewed": http(s) only. Used by the page, the frame and both backgrounds.
- `anchorFromEvent()` reads `composedPath()`, so a link inside a page's own open shadow root is found; `hrefOf()` returns a string for
  HTML and SVG links alike; `isJumpWithin()` is true when a link only moves within the document it is in (left to the browser).
  Tests: `tests/unit/speculation.test.mjs`, `tests/unit/frame-script.test.mjs`.
- `log()` prints warnings and errors only; there is no debug switch to leave on by accident.
