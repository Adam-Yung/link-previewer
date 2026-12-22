# Common/components/global.js

The top frame's shared mutable state (`state`), the live settings (`settings`, defaults from `shared.js`, overwritten from storage by
`settings.js`), and `debounce()`.

- `state.preview` is the one open preview record (built by `ui.js`), or `null`. Its `hidden` flag is true while it is loading during a
  press and not yet shown. "Is a preview open" is always asked of this record; there are no separate booleans to fall out of step.
- `state.isClosing` covers the 200 ms close fade; `state.isDragging` is true while the window is being moved or resized.
