# Trial kickoff: two parallel lanes (2026-12-23)

Goal: close part of `docs/todo.md` items 1, 5 (b and c) and 6, and prove that parallel cloud sessions can push, report and merge.

Limits: branches under `claude/` only. Nothing lands on `master`, no pull request, no release or version bump. `docs/status.md`
and `docs/todo.md` are edited only by the supervising session.

| Lane | Branch | Task | Files owned | Verified by |
|---|---|---|---|---|
| A | `claude/trial-chrome-rules` | Item 5b: does the `Set-Cookie` rewrite work in Chrome? Fix if not. Item 5c: a failed rule update must not answer `ready`. | `Chrome/background.js`, `tests/unit/chrome-background.test.mjs`, `tests/e2e/cookies.test.mjs` (new), `tests/e2e/lib/fixtures.mjs`, their `docs/code/` mirrors | unit and e2e tests that fail first |
| B | `claude/trial-test-store` | Item 1: e2e fails at once when no Chrome is found. Refresh the two stale docs pages. Item 6: screenshot script and the `contextMenus` explanation. | `tests/e2e/lib/browser.mjs`, `tests/e2e/lib/harness.mjs`, `tests/e2e/screenshots.mjs` (new), `docs/guides/`, `docs/features/touch.md`, their `docs/code/` mirrors | a test for the missing-Chrome case, script output, doc gate |

Baseline on `master` in a cloud container: 73 unit and 57 e2e tests pass, lint and ratchet pass; the doc gate reports
`docs/features/touch.md` and `docs/guides/testing.md` as stale (lane B).
