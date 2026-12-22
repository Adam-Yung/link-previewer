// global.js: the top frame's shared state. Loaded after shared.js, before every other top-frame script.

const state = {
  isCurrentSiteDisabled: false,
  // The open preview (see ui.js), or null. `preview.hidden` is true while it loads during a press and has not been shown yet.
  preview: null,
  // Set while the closing fade runs, so a new preview cannot be built on top of one that is going away.
  isClosing: false,
  isDragging: false
};

// The user's settings; defaults until storage answers (settings.js).
const settings = defaultSettings();

/**
 * Debounce: calls of the returned function within `ms` collapse into the last one.
 */
function debounce(func, ms = 100) {
  let timer = null;
  return function (...args) {
    clearTimeout(timer);
    timer = setTimeout(() => func.apply(this, args), ms);
  };
}
