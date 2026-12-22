# Common/components/parentPage.js

What a preview does to the page hosting it, and undoes: scroll lock, paused animations, keyboard focus. Each function records what it
changed and restores exactly that.

- A modal preview (center stage, or the sheet on a phone) covers the page with the backdrop inside the shadow root, which takes every
  pointer event. The page's `body` is never restyled: the earlier `pointer-events: none` on `body` was inherited by every element.
- `scrollLock()` sets `overflow: hidden` on `<html>` and restores the page's own value. With a classic (space-taking) scrollbar it
  also sets `scrollbar-gutter: stable`, or the page would widen and shift under the preview. On a 20,000-node page with classic
  scrollbars the lock costs about 115 ms of layout per open and close either way (`docs/features/performance.md`).
- Running animations are paused through the Web Animations API and exactly those are resumed; the preview's own are left alone.
- `rememberPageFocus()` / `restorePageFocus()`: the element that had focus gets it back when the preview closes, so keyboard users
  return to the link they were on.
