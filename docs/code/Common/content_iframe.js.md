# Common/content_iframe.js

Injected into every frame (`all_frames`, `document_start`), active only in the top document of the preview iframe.

- **Recognition.** The preview iframe's `window.name` is `FRAME_NAME_PREFIX` + token + `.` + counter, set by `ui.js`. A frame's name
  survives its navigations, so the script finds it again after every load inside the preview. Every message carries the token and
  the host page drops any other. In every other frame the script returns at once. The frame must also be a direct child of the tab's
  page (`window.parent === window.top`): the previewed page can read its own name and give it to a frame nested inside it, which
  could otherwise report a false location for the address bar. Test: `tests/unit/frame-script.test.mjs`.
- **Location reports** (`frameLocation`): `load` at start (this is how the host page learns the URL after redirects, and that the
  frame was not refused), `push`/`replace` when the page routes in place, `leaving` on `pagehide`. The isolated world cannot see the page's `pushState`
  calls, so the URL is compared on `popstate`, `hashchange`, the Navigation API's `currententrychange` where it exists, and shortly
  after every click the page handled itself; a longer `history.length` means `push`. The URL is the only thing reported; no page content is read.
- **Links.** Handled at `click`, bubble phase on `window`, and only if the page did not call `preventDefault()`: a single-page app
  that routes its own link is left alone and seen through the location report; a plain link is reopened through the host page
  (`updatePreviewUrl`) so history stays in step. The earlier `mousedown` hook ran before the page and broke in-page routing.
- **Only a plain primary click** (left button, no modifier) is taken over, and only for http(s) links without `download` that leave
  the document. Right-click, middle-click and Ctrl/Cmd/Shift/Alt-click keep their browser meaning. A link with a `target` is taken
  over too: a new tab opened from inside a sandboxed preview would be a surprise.
- The close key and focus are forwarded to the host page, which owns the window.
- Tests: `tests/unit/frame-script.test.mjs`, the in-preview cases in `tests/e2e/preview.test.mjs` and `tests/e2e/window.test.mjs`.
