# tests/e2e/lib/browser.mjs

Starts Chrome headless in a fresh profile, deleted on close: Chrome for Testing from the Playwright cache, or any Chrome binary in
`LP_CHROME`. Never the user's own Chrome profile.

- The extension is installed with `Extensions.loadUnpacked` (needs `--enable-unsafe-extension-debugging` and the pipe), the same
  unpacked installer as Load unpacked on `chrome://extensions`. Branded Google Chrome ignores `--load-extension` since 137, so the
  flag would only work in Chrome for Testing. Verified on Google Chrome 156 on prisma-vm: 23/23 (2026-11-26).

- `launchBrowser()` takes extra flags after the defaults; Chrome uses the last of a repeated flag (`screenshots.mjs` relies on it).
- `requireChrome()` is where a missing Chrome is reported: it names a bad `LP_CHROME` path, or says that neither the caches nor
  `LP_CHROME` gave one.
- `*.test` hosts resolve to 127.0.0.1 and certificate errors are ignored, so the local fixtures act like real HTTPS sites on different
  sites (`host.test`, `target.test`). The extension refuses to preview plain HTTP, so HTTPS is required.
- The extension's service worker is found by manifest name: Chrome for Testing runs built-in component extensions with service workers
  of their own.
- The preview iframe is cross-site, so it is an out-of-process frame with its own target; `frameSession()` finds it by URL. Tests close
  their tabs (`closePages()`) so a lookup can never pick a frame left from an earlier test.
- `extensionWorld()` waits until the extension's content scripts have an isolated world in a frame; before that, input to the frame is
  not seen by the extension and a "nothing happened" assertion would pass for the wrong reason.
- `eval()` has a timeout: evaluating in a frame that navigates away never answers.
- Linux: Chrome is looked up in `/opt/pw-browsers` and `~/.cache/ms-playwright` as well. As root it needs `--no-sandbox` (added
  automatically, with `--disable-dev-shm-usage`); `LP_CHROME_ARGS` adds more. `--no-proxy-server` keeps a proxy from the environment
  out of the way of the local `*.test` hosts.
- Touch: `emulatePhone()` / `emulateTablet()` set a mobile viewport, touch emulation and the screen size the extension reads;
  `touchHold`, `tap`, `swipe` send real touch input (`Input.dispatchTouchEvent`), from which Chrome makes the pointer events and the
  long-press `contextmenu` a phone would. The device scale factor is 1: at 2, taps aimed at the out-of-process preview frame missed.
- `longPress()` takes `modifiers`, for a modifier click with a realistic hold.
- `drag()` moves the mouse in steps with the button down, for the window's drag and resize handles.
