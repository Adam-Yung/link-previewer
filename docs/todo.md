# Next work

In order. Delete an item when it lands; its outcome goes in `docs/status.md`.

1. Run the owner's gate on the 3.0 branch (doc gates were not runnable where it was written) and decide the version and the order
   of release against 2.4.0 (`docs/decisions/revamp-3.md`, last entry).
2. A real phone: Firefox for Android with `web-ext run -t firefox-android`. Check the long press against the native link menu, the
   sheet with the address bar hiding, the settings page (`docs/features/touch.md`, "Not verified").
3. Firefox on real sites that refuse framing, now that rewriting is scoped to the preview frame and the Origin/Referer spoof is gone.
4. Chrome on real sites: redirect chains, consent walls, single-page apps inside the preview; and the context-menu item by hand
   (tests cover its message path only).
5. From the code review of 2026-12-22, not settled: (a) the UI's shadow root is open, so the host page can reach the preview's
   elements while one is open (the e2e probes rely on that; a closed root needs another way to test); (b) whether Chrome's DNR
   `append` on `Set-Cookie` changes existing cookies or adds an empty one, i.e. whether the SameSite rewrite works in Chrome at all;
   (c) a failed rule update is logged and still answered `ready`.
6. Store listings: explain the `contextMenus` permission; new screenshots with the sheet.
