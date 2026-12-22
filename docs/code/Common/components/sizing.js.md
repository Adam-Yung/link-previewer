# Common/components/sizing.js

Where the window goes (layout mode, bounds) and how it is moved: drag, resize, and the pull-to-dismiss of the sheet. The geometry
functions are pure and unit-tested (`tests/unit/sizing.test.mjs`).

- **Three layouts** (`layoutMode`): `sheet` on a compact viewport (a bottom sheet, full width, modal), `centered` for center stage,
  `pocket` for the free-floating window. A viewport is compact when it is narrow or short, or when the device is a phone
  (coarse pointer and a short screen side of 600 px or less): a phone showing a desktop-width page (no viewport meta, layout width
  980) still gets the sheet.
- On a zoomed-out phone page the bar is scaled up by `zoomedOutScale` so its buttons stay finger-sized.
- **One pointer path** (`trackPointer`): mouse, touch and pen all go through Pointer Events with pointer capture, so a drag keeps
  following when the pointer crosses the preview's cross-origin iframe, and no document-level listeners are left behind. Moves are
  applied once per animation frame.
- While dragging or resizing, the container has `is-interacting` (the iframe stops taking pointer events; transitions are off).
- Dragging or resizing a centered window turns it into a pocket window at the same place (`floatFromCenter`).
- The pocket geometry is saved after each drag or resize, as percentages of the viewport, and reused for the next preview.
  `clampRect` keeps every rectangle on screen and at least `MIN_WIDTH` x `MIN_HEIGHT`, shrinking the minimum on a viewport smaller
  than that.
- The sheet is dismissed by pulling its bar down more than 120 px or with a flick; a shorter pull snaps back. Tests:
  `tests/e2e/touch.test.mjs`.
