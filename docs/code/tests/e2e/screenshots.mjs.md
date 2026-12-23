# tests/e2e/screenshots.mjs

Makes the store screenshots from the built extension, so they show what ships and can be remade after a UI change. Not a
`node:test` file, so `npm run e2e` does not pick it up.

- The pages are invented (a reading list and an article on `*.test` hosts) and served by the script itself: the shared fixtures
  are written for assertions and look like it. No real site, name or brand appears in a listing.
- `*.test` is mapped to the server's port by a second `--host-resolver-rules`, which replaces the default one, so the address bar
  shows URLs without a port.
- One browser per screen, with `--force-device-scale-factor`: with the scale set through CDP emulation alone, the cross-site preview
  frame is drawn at a different scale than the page around it (see `lib/browser.mjs.md`).
- Before each capture it checks that the preview is shown, loaded, quiet (no loading bar, no notice) and holds the article; after,
  that the PNG has the intended size. A wrong shot fails the run instead of reaching a listing.
- The phone shot is Chrome emulating a phone. Firefox for Android, where the sheet actually ships, has not been captured.
