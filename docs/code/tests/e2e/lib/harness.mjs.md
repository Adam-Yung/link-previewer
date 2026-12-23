# tests/e2e/lib/harness.mjs

Shared e2e setup: builds the Chrome target with `tools/build.sh` (skip with `LP_SKIP_BUILD=1`), starts the fixtures and the browser, and
gives tests the probes they read (`previewState`, `waitUntil`, `clearStorage`).

- `previewState()` reads the preview's open shadow root from the page world; the shadow root is open, so the page can see it too.
- `windowState()` is the window as the user sees it (layout classes, rectangle, address bar, back button, notice);
  `controlCenter()` gives the page coordinates of a control inside the shadow root, for real input.
- `HOLD_MS` mirrors the extension's default long-press duration; tests hold a little longer to be safe.
- With no Chrome, `setup()` prints one message and ends the process, before the build and the fixture server. A throw would repeat
  the message for every test in the file, and the server, started first, used to keep the process alive until the 60 s test timeout.
  `node --test` runs each file in its own process, so the message appears once per e2e file.
  Test: `tests/unit/e2e-missing-chrome.test.mjs`, in the unit tests so that it runs without a Chrome (and in CI).
