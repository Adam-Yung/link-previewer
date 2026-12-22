# Touch, phones and tablets

> Verified: 2026-12-22 15:47 · Sources: `Common/content.js`, `Common/components/sizing.js`, `Common/components/ui.js`, `Common/preview_style.css`, `Common/options/options.js`, `Firefox/manifest.json`, `tests/e2e/touch.test.mjs`, `tests/e2e/firefox-smoke.mjs`

Where it runs: Firefox for Android (the Firefox build declares `gecko_android`), touch-screen laptops and tablets in Chrome and
Firefox, and Chromium browsers on Android that load extensions. Chrome for Android itself runs no extensions.

## What the user gets
| Action | Result |
|--------|--------|
| Hold a finger (or pen) on a link for the hold time | The preview opens; the browser's own link menu does not |
| Tap a link | Followed as usual |
| Start scrolling from a link | Nothing opens, nothing is loaded for the preview's sake after the scroll starts |
| Phone-sized screen | The preview is a sheet from the bottom, full width; the page behind cannot be scrolled or tapped |
| Close the sheet | The close button, a tap on the page above the sheet, or pull the sheet's bar down (a short pull snaps back) |
| Tablet or touch laptop | The floating window, with larger buttons and handles; a finger can drag and resize it |
| Rotate, or resize the browser | The layout follows: sheet on a compact viewport, window on a larger one |
| Settings → "Long-press with touch or pen" off | Touches are never intercepted; the browser's link menu is back |

The settings page opens as a full page where there is no toolbar popup, and fits a phone screen.

## How it was checked
- `tests/e2e/touch.test.mjs`: 10 cases in Chrome for Testing with phone and tablet emulation and real touch input
  (`Input.dispatchTouchEvent`), including the long-press `contextmenu` Chrome raises for a held touch. 10/10 on 2026-12-22.
- `tests/e2e/firefox-smoke.mjs`: a BiDi touch pointer held on a link opens the preview in desktop Firefox 162. 12/12.

## Not verified
- A real Android phone, in any browser. In particular: the exact time at which Firefox for Android raises its link menu, haptics,
  the on-screen keyboard over the sheet, and the address bar hiding and showing (the layout follows `resize`, which those fire).
- Installation on Firefox for Android through AMO.
