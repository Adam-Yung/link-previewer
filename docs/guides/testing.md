# Testing

> Verified: 2026-12-23 07:09 · Sources: `scripts/verify.sh`, `tests/helpers/sandbox.mjs`, `tests/e2e/lib/browser.mjs`, `tests/e2e/lib/harness.mjs`, `tests/e2e/measure.mjs`, `tests/e2e/firefox-smoke.mjs`, `package.json`, `.github/workflows/test.yml`

Everything runs offline against local pages; nothing is downloaded at test time.

## One-time setup
- `scripts/owner/install-deps.sh --run` installs the linter (dev only); `npm ci --ignore-scripts` installs the locked version without
  touching `package.json`. Node 22 (the version CI uses).
- e2e needs a Chrome binary: Chrome for Testing from a Playwright cache (`PLAYWRIGHT_BROWSERS_PATH`, or
  `~/Library/Caches/ms-playwright/chromium-*`), or any Chrome in `LP_CHROME`, including an installed Google Chrome (`/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`). It runs
  headless with a throwaway profile. Not on the owner's Mac: its managed Google Chrome 159 freezes within 10 s of a headless launch,
  with an empty extension too (2026-12-22); run the suite on prisma-vm there. On Linux the Playwright cache is `~/.cache/ms-playwright` or
  `/opt/pw-browsers`; as root (containers) `--no-sandbox` is added for you. `LP_CHROME_ARGS` adds more flags. With no Chrome found, each
  e2e file stops at once with one `Chrome not found` message.
- The Firefox smoke test needs a Firefox binary (`/Applications/Firefox.app`, or `LP_FIREFOX`); headless, throwaway profile. Any
  recent desktop build works, the conda-forge `firefox` package included.
- The build needs `jq`, `zip` and `rsync` on the path; the e2e fixtures need `openssl` (they make their own certificate).

## Commands
| Command | What it runs |
|---------|--------------|
| `npm test` | Unit tests (`tests/unit/`): the shipped scripts loaded into a sandbox with a fake extension API, plus the build script in a scratch copy and one check that an e2e file stops at once without a Chrome |
| `npm run e2e` | Builds the Chrome target, then drives the real extension over CDP against local HTTPS fixtures: `preview.test.mjs` (triggers, header scoping), `window.test.mjs` (the window, navigation, notices), `touch.test.mjs` (phone and tablet emulation, real touch input), `cookies.test.mjs` (what the cookie rule does in Chrome) |
| `npm run e2e:firefox` | Builds the Firefox target into `out/dist` (replacing the Chrome one) and drives it in Firefox over WebDriver BiDi: open, load a frame-forbidding page, host headers intact, navigate inside, close, shift+click, short click, clicks on links under the loading preview, strict-policy page, redirect, host pushState, touch long press, drag. Not in the gate |
| `node tests/e2e/measure.mjs 8` | The performance measurement; prints JSON (see `docs/features/performance.md`) |
| `~/.claude-personal/framework/bin/gate` | `scripts/verify.sh`: unit, e2e, lint, structure ratchet, doc gates |

`LP_NO_E2E=1` skips e2e in the gate on purpose (say why in the commit). `LP_SKIP_BUILD=1` reuses `out/dist`.

## Writing tests
- A unit test loads the real files: `loadScripts(['Common/components/shared.js', 'Chrome/background.js'], ['message'])`. Passing the
  same `persisted` object (4th argument) to a second load simulates a service-worker restart: session storage and session rules carry
  over, memory does not.
- An e2e test that asserts "nothing happened" must first prove the extension is live in that frame (`frame.extensionWorld()`), or it
  passes for the wrong reason.
- Inside the cross-site preview frame, send input as page-world events (see `pressInFrame` in `tests/e2e/preview.test.mjs`); real
  right-clicks open a context menu that blocks headless input.
- Touch tests emulate a device first (`page.emulatePhone()`), then use `touchHold`/`tap`/`swipe`. Wait about 350 ms after a preview
  is shown before tapping into it: taps during the opening animation miss.
- The unit tests for content scripts load the real files with a small fake DOM (`tests/unit/frame-script.test.mjs`,
  `tests/unit/sizing.test.mjs`); objects from the sandbox are another realm, so spread them before `deepEqual`.

## Without the owner's gate
`scripts/verify.sh` runs through `~/.claude-personal/framework/bin/gate`. Where that is missing (a fresh container), run its parts:
`npm test`, `npm run e2e`, `./node_modules/.bin/eslint .`, and the ratchet
`./node_modules/.bin/eslint --rule '{"max-depth": ["error", 3], "complexity": ["error", 12]}' <touched files>`. The doc gates do
not run there; say so in the handoff.

## CI
`.github/workflows/test.yml` runs lint, the unit tests and both builds on every push and pull request. The e2e suites are not in CI:
they need Chrome for Testing and, for the smoke test, a Firefox binary.
