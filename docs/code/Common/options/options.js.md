# Common/options/options.js

The settings form: the toolbar popup on desktop, a full page (`options_ui`, `open_in_tab`) where there is no popup, which is how
Firefox for Android opens it.

- Defaults come from `DEFAULT_SETTINGS` in `../components/shared.js` (loaded first in `options.html`); there is no second copy.
- `is-page` is set on the body when the form runs in a tab, for a full-width, touch-sized layout.
- Saving validates dimensions (number plus a CSS unit) and the hold time (100–10,000 ms) before writing anything.
- The site switch and the "Disabled sites" list write immediately; the rest waits for Save. Reset writes the defaults at once and
  keeps the list of disabled sites except the current one.
- Theme: the stored choice is `auto` until the user flips the switch; the switch shows the resolved theme.
- The close key field records `e.key`, with the space bar stored as `Space` (matched by `isCloseKey()` in `shared.js`).
- Host names in the disabled list are written with `textContent`.
