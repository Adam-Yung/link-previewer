# Build and release

> Verified: 2026-12-23 07:09 · Sources: `tools/build.sh`, `package.json`, `.github/workflows/release.yml`, `tests/e2e/screenshots.mjs`, `Chrome/manifest.json`, `Firefox/manifest.json`

- `npm run build chrome` or `npm run build firefox` runs `tools/build.sh`; the unpacked extension is in `out/dist`, the zip in `out/`.
  Every build first deletes `out/`, so it holds one browser's zip at a time.
- Load it: Chrome `chrome://extensions` → Developer mode → Load unpacked → `out/dist`. Firefox `about:debugging` → This Firefox → Load
  Temporary Add-on → the Firefox zip.
- Release: bump `version` in `package.json` (the build stamps it into the manifest), update `CHANGELOG` and the README badge, push a
  tag named after the version (`2.4.0`, no `v`). `.github/workflows/release.yml` builds both zips and attaches them to a GitHub release.
- Firefox for Android: the same Firefox zip; the manifest declares `gecko_android`. To try an unsigned build on a phone, use
  `web-ext run -t firefox-android` with USB debugging (not done yet, `docs/todo.md`).
- A release that adds a permission (3.0 adds `contextMenus`) must say why in both store listings. Text for `contextMenus` (Chrome Web
  Store: the permission justification and the description; AMO: the description and the notes to reviewers):
  > Adds one item, "Preview link", to the right-click menu of links. Choosing it opens that link in the preview window, also on pages
  > where holding or modifier-clicking a link does not work. The extension uses only the address of the link you chose.
- Submit `link-previewer-chrome-v<version>.zip` to the Chrome Web Store and `link-previewer-firefox-v<version>.zip` to AMO; take both
  from the GitHub release, or copy the first out of `out/` before building the second.
  AMO also asks for the source: the tagged commit (`git archive <tag>`) with this page's build steps.
- The Firefox manifest declares `data_collection_permissions: none`. Keep it truthful: anything that sends data off the device must
  be declared there (and in the Chrome Web Store privacy form) before release.

## Store screenshots
`node tests/e2e/screenshots.mjs` builds the Chrome target and writes to `out/store/` (not committed; the next build deletes it):
- `desktop-window.png`, 1280x800: the floating window beside the list it was opened from.
- `phone-bottom-sheet.png`, 1170x2532: the bottom sheet, in Chrome's phone emulation. It is for the AMO listing (Firefox for
  Android); the Chrome Web Store takes 1280x800 or 640x400, so upload only the desktop image there.

It needs what the e2e suite needs (`docs/guides/testing.md`). All page content in the images is invented.
