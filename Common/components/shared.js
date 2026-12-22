// shared.js: names and small pure helpers used by every part of the extension (content scripts, the settings page, and the background
// script, which gets this file prepended at build time). Nothing here may touch the DOM at load.

/**
 * Message names. Direction in the comments: page = the top frame hosting a preview, frame = the previewed document, bg = background.
 */
const message = {
  prepareToPreview: 'prepareToPreview',             // page -> bg: install the header rules, then answer { ready }
  clearPreview: 'clearPreview',                     // page -> bg: the preview is gone, remove the rules
  isPreviewAlive: 'isPreviewAlive',                 // bg -> page: after the tab's URL changed, is the preview still there?
  previewLink: 'previewLink',                       // bg -> page: the context-menu item was used on a link
  updatePreviewUrl: 'updatePreviewUrl',             // frame -> page: a link was clicked inside the preview
  frameLocation: 'frameLocation',                   // frame -> page: the document now shown in the preview (load, pushState, hash)
  closePreviewFromIframe: 'closePreviewFromIframe', // frame -> page: the close key was pressed inside the preview
  iFrameHasFocus: 'iFrameHasFocus'                  // frame -> page: the preview took keyboard focus
};

// The preview iframe is named FRAME_NAME_PREFIX + a random token. The previewed document's content script reads the token from its
// own window.name and sends it with every message; the page ignores messages that carry a different one.
const FRAME_NAME_PREFIX = 'link-previewer-frame:';

/**
 * Every stored setting with its default. The one list: the content scripts, the settings page and its Reset button all read it.
 */
const DEFAULT_SETTINGS = Object.freeze({
  duration: 500,          // ms a press must be held on a link
  modifier: 'shiftKey',   // modifier + click previews at once
  touchLongPress: true,   // long press with a finger or pen previews (replaces the browser's link menu for that press)
  theme: 'auto',          // 'auto' follows the system; 'light' or 'dark' when the user picks one
  closeKey: 'Escape',
  userWidth: '40%',       // pocket window geometry, as CSS lengths
  userHeight: '80%',
  userTop: '10%',
  userLeft: '50%',
  isExpanded: false,      // center stage instead of the pocket window
  disabledSites: Object.freeze([]),
  loadingAnimation: 'blue'
});

function defaultSettings() {
  return { ...DEFAULT_SETTINGS, disabledSites: [] };
}

/**
 * Whether a keydown is the user's close key. The settings page stores the space bar as 'Space' (a bare ' ' would be invisible in the
 * key field), while KeyboardEvent.key reports ' '.
 */
function isCloseKey(event, closeKey) {
  return event.key === closeKey || (closeKey === 'Space' && event.key === ' ');
}

/**
 * 'auto' (the default) follows the system's light or dark appearance; 'light' and 'dark' are the user's explicit choice.
 */
function resolveTheme(theme) {
  if (theme !== 'auto') return theme;
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

/**
 * The only schemes a preview loads. Everything else (javascript:, data:, blob:, file:, extension pages) is left to the browser.
 */
function isWebUrl(url) {
  return typeof url === 'string' && /^https?:\/\//i.test(url);
}

/**
 * The link element an event happened on, or null. Looks through shadow roots (where `event.target` is only the shadow host).
 */
function anchorFromEvent(e) {
  const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
  return path.find((node) => node.localName === 'a' && node.hasAttribute?.('href')) || e.target?.closest?.('a[href]') || null;
}

/**
 * A link element's absolute URL, or '' when it has none. An SVG link's href is an SVGAnimatedString, resolved here by hand.
 */
function hrefOf(anchor) {
  if (typeof anchor.href === 'string') return anchor.href;
  try {
    return new URL(anchor.href?.baseVal ?? '', anchor.baseURI).href;
  } catch {
    return '';
  }
}

/**
 * Whether `href` only names another place in the document at `location` (same URL up to the fragment).
 */
function isJumpWithin(href, location) {
  const hash = href.indexOf('#');
  return hash >= 0 && href.slice(0, hash) === location.split('#')[0];
}

// Flip to true while developing to see what the extension is doing in the console.
const ALLOW_DEBUGGING = false;

function log(msg, level = 'log') {
  if (ALLOW_DEBUGGING) console[level](`[Link Previewer] ${msg}`);
}
