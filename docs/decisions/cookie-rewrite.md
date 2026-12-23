# Cookie rewriting

## 2026-12-23 · Chrome: the SameSite rule is removed
Measured on Chrome for Testing 1243: DNR `append` on `set-cookie` adds a header line of its own, which Chrome drops as empty, so the
rule changed no cookie. Weighed: (a) keep it (dead code that reads as working); (b) replace it by re-setting cookies through
`chrome.cookies` (new permissions, and it downgrades a site's cookies, against priority 1); **(c) remove it** (no change in behaviour).
The owner chose (c): drop it if no longer needed. Firefox edits the header value itself and keeps its rewrite; its effect there has
not been measured. Replaces the Chrome half of "SameSite=None on cookies set inside the preview" (`overnight-2026-11-26.md`).
