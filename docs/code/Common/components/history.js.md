# Common/components/history.js

`HistoryManager`: the preview's own back and forward list, separate from the tab's. Pure: no DOM, no clipboard.

- Navigating from a point in the past drops the forward entries, as a browser does. The list keeps the newest 50 entries.
- `push` ignores a URL equal to the current one; `replace` rewrites the current entry (a redirect, or a page's `replaceState`, is not
  a step to go back over).
- `onChange` runs after every change so the bar's buttons can follow. Tests: `tests/unit/history.test.mjs`.
