# Common/components/popups.js

Notices on the host page: the HTTP warning (previews refuse plain HTTP pages) and "context expired" (the extension was reloaded or
updated under a live page, so `chrome.runtime` is gone until the page reloads).

- Built inside the UI shadow root (`root.js`), so page CSS cannot restyle them.
- Title, text and button labels are set with `textContent`; only the icon is `innerHTML`, from the constants in `svg.js`.
- `openInNewTab()` passes `noopener`: the opened page gets no handle on the host page.
