# Next work

In order. Delete an item when it lands; its outcome goes in `docs/status.md`.

1. Submit 3.0.1 to the Chrome Web Store and AMO (`docs/guides/build-release.md`), with the `contextMenus` explanation given there
   and new screenshots (`node tests/e2e/screenshots.mjs`). Give the owner's Mac a Chrome that can run the e2e suite
   (`docs/guides/testing.md`).
2. A real phone: Firefox for Android with `web-ext run -t firefox-android`. Check the long press against the native link menu, the
   sheet with the address bar hiding, the settings page (`docs/features/touch.md`, "Not verified").
3. Firefox on real sites that refuse framing, now that rewriting is scoped to the preview frame and the Origin/Referer spoof is gone.
4. Chrome on real sites: redirect chains, consent walls, single-page apps inside the preview; and the context-menu item by hand
   (tests cover its message path only).
5. From the code review of 2026-12-22, not settled: (a) the UI's shadow root is open, so the host page can reach the preview's
   elements while one is open (the e2e probes rely on that; a closed root needs another way to test); (b) owner's call: the
   SameSite rewrite does nothing in Chrome (`tests/e2e/cookies.test.mjs`). Drop the rule, or replace it, which needs new
   permissions and must also cover a first document loaded during the hold.
6. After a failed rule update the page says "Context Expired", the wrong words for it (`Common/components/ui.js`), also on navigation inside an open preview, whose earlier rules still stand. A failed
   update on close leaves the old rules installed until a later one succeeds (read in the code, not tested).
