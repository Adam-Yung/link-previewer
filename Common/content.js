// content.js: the host page's triggers for opening a preview (long press with mouse, finger or pen; modifier + click; the context
// menu) and for steering an open one. One path for every pointer type, built on pointer events.

// A press that travels further than this is a drag, a scroll or a text selection, not a long press. Fingers wobble more than mice.
const LONG_PRESS_SLOP_PX = { mouse: 8, pen: 10, touch: 12 };
// The preview starts loading, hidden, this long before the hold ends, but never before SPECULATE_MIN_MS into the press: ordinary
// clicks can last 150 ms or more on a trackpad, and a hidden load during a click still costs a request to the linked page (a one-time
// link would be spent). Skipped when the head start would be under 100 ms.
const SPECULATE_LEAD_MS = 250;
const SPECULATE_MIN_MS = 300;
// After a press opened a preview, the click its release produces is swallowed, and so is a context menu the platform raises late for
// the same press (Windows shows the touch menu on release).
const AFTER_PRESS_MS = 700;

// The press in progress on a link, or null: { pointerId, pointerType, x, y, href, modifier, holdTimer, speculateTimer, preview,
// speculated, fired }.
let press = null;
let swallowClickUntil = 0;
let suppressMenuUntil = 0;

/**
 * The link an event happened on, as { href }, or null when there is none worth previewing: downloads, non-web schemes and jumps
 * within the current page are left to the browser.
 */
function linkFromEvent(e) {
  const anchor = anchorFromEvent(e);
  if (!anchor || anchor.hasAttribute('download')) return null;
  const href = hrefOf(anchor);
  return isWebUrl(href) && !isJumpWithin(href, window.location.href) ? { href } : null;
}

function isInsideOwnUi(e) {
  const host = uiHost();
  return Boolean(host) && (e.target === host || e.composedPath?.().includes(host));
}

// Opens the connection (DNS, TCP, TLS) from the page itself, so the preview iframe, which shares the page's network partition, can
// reuse it. No HTTP request is sent.
const preconnectedOrigins = new Set();
function preconnect(url) {
  const { origin } = new URL(url);
  if (preconnectedOrigins.has(origin) || !document.head) return;
  preconnectedOrigins.add(origin);
  const hint = document.createElement('link');
  hint.rel = 'preconnect';
  hint.href = origin;
  document.head.appendChild(hint);
  setTimeout(() => {
    hint.remove();
    preconnectedOrigins.delete(origin);
  }, 10000);
}

// When to start loading during a hold of `duration` ms, or null for no head start.
function speculationDelay(duration) {
  const at = Math.max(SPECULATE_MIN_MS, duration - SPECULATE_LEAD_MS);
  return duration - at >= 100 ? at : null;
}

function swallow(e) {
  e.preventDefault();
  e.stopPropagation();
}

function speculate(p) {
  p.preview = createPreview(p.href, { hidden: true });
  p.speculated = Boolean(p.preview);
}

/**
 * The hold is complete (the timer ran out, or the platform itself recognized a long press): show the preview.
 */
function fireHold() {
  const p = press;
  if (!p || p.fired) return;
  clearTimeout(p.holdTimer);
  clearTimeout(p.speculateTimer);
  p.fired = true;
  if (!p.speculated) {
    createPreview(p.href, { armed: false });
  } else if (state.preview === p.preview) {
    revealPreview({ armed: false });
  }
  // else: the preview loading during the hold was closed from inside it; the press opens nothing.
  if (p.pointerType !== 'mouse') window.getSelection?.()?.removeAllRanges();
}

function endPress() {
  const p = press;
  if (!p) return;
  clearTimeout(p.holdTimer);
  clearTimeout(p.speculateTimer);
  press = null;
  listenToPress(false);
}

/**
 * The press ended without becoming a preview: whatever was loading for it is thrown away and the browser carries on as usual.
 */
function cancelPress() {
  if (!press) return;
  endPress();
  discardSpeculativePreview();
}

function pointerTypeOf(e) {
  return e.pointerType === 'touch' || e.pointerType === 'pen' ? e.pointerType : 'mouse';
}

/**
 * The link a pointerdown could start a press on, or null: not on a disabled site, not with a secondary button, not on the
 * extension's own UI, not while a preview is open (clicks steer it, see onClick), not with touch when the user turned that off.
 */
function pressableLink(e) {
  if (state.isCurrentSiteDisabled || !isPrimaryPress(e) || isInsideOwnUi(e)) return null;
  if (state.preview && !state.preview.hidden) return null;
  if (pointerTypeOf(e) !== 'mouse' && !settings.touchLongPress) return null;
  return linkFromEvent(e);
}

function listenToPress(listen) {
  const change = listen ? 'addEventListener' : 'removeEventListener';
  document[change]('pointermove', onPointerMove, true);
  document[change]('pointerup', onPointerUp, true);
  document[change]('pointercancel', onPointerUp, true);
  document[change]('dragstart', onDragStart, true);
  document[change]('selectstart', onSelectStart, true);
}

function onPointerDown(e) {
  if (!e.isTrusted) return; // a page's own synthetic events never open a preview: that would turn header rewriting on unasked
  armPreview(); // a preview whose opening press never reported its release still becomes usable
  cancelPress();
  const link = pressableLink(e);
  if (!link) return;
  const p = { pointerId: e.pointerId, pointerType: pointerTypeOf(e), x: e.clientX, y: e.clientY, href: link.href, fired: false,
    speculated: false };
  press = p;
  preconnect(p.href);
  if (p.pointerType === 'mouse' && e[settings.modifier]) {
    // Modifier + click: the click decides (onClick); the page starts loading now. Cancelling the press also keeps Shift from
    // stretching the text selection to the link.
    p.modifier = true;
    swallow(e);
    speculate(p);
  } else {
    const speculateAt = speculationDelay(settings.duration);
    if (speculateAt !== null) p.speculateTimer = setTimeout(() => { if (press === p) speculate(p); }, speculateAt);
    p.holdTimer = setTimeout(() => { if (press === p) fireHold(); }, settings.duration);
  }
  listenToPress(true);
}

function onPointerMove(e) {
  const p = press;
  if (!p || p.fired || e.pointerId !== p.pointerId) return;
  if (Math.hypot(e.clientX - p.x, e.clientY - p.y) > LONG_PRESS_SLOP_PX[p.pointerType]) cancelPress();
}

// Also the pointercancel handler: the browser took the touch over for a scroll or a zoom.
function onPointerUp(e) {
  const p = press;
  if (!p || e.pointerId !== p.pointerId) return;
  if (p.fired) {
    endPress();
    const until = performance.now() + AFTER_PRESS_MS;
    swallowClickUntil = until;
    // Only a finger or pen hold raises a menu of its own; a right-click after a mouse press is the user's.
    if (p.pointerType !== 'mouse') suppressMenuUntil = until;
    // After the click this release may produce has been dispatched.
    setTimeout(armPreview, 30);
    return;
  }
  if (p.modifier && e.type === 'pointerup') {
    // The click, if this release makes one, arrives before any timer; onClick takes the press over from here.
    setTimeout(() => { if (press === p) cancelPress(); }, 0);
    return;
  }
  cancelPress();
}

function onDragStart(e) {
  if (!press) return;
  if (press.fired || press.pointerType !== 'mouse') swallow(e); // a finger held on a link must not start dragging it
  else cancelPress();
}

function onSelectStart(e) {
  if (press && press.pointerType !== 'mouse') e.preventDefault(); // nor select its text
}

/**
 * A long press with a finger or pen is also the platform's gesture for the link's context menu. While such a press is ours, the menu
 * is cancelled, and its arrival counts as the end of the hold: the platform's own long-press timing (and haptics) apply.
 */
function onContextMenu(e) {
  if (!e.isTrusted) return;
  if (press && press.pointerType !== 'mouse') {
    swallow(e);
    fireHold();
    return;
  }
  if (press) {
    cancelPress(); // a mouse press that raised a menu (Ctrl+click on macOS) is not a hold
    return;
  }
  if (performance.now() < suppressMenuUntil) swallow(e);
}

/**
 * Modifier + click on a link: show the preview that started loading when the button went down, or build one now (a click made
 * from the keyboard, or one that ended on another link than it began on).
 */
function previewOnModifierClick(href, p) {
  if (p?.speculated && state.preview === p.preview && p.href === href) {
    revealPreview();
    return;
  }
  discardSpeculativePreview();
  createPreview(href);
}

/**
 * Decides every click on a link: the one that follows a press that already opened a preview (swallowed), a click while a preview is
 * open (the preview goes to that link), and modifier + click (opens a preview). Enter on a focused link arrives here too, so
 * modifier + Enter previews from the keyboard. On a disabled site nothing is intercepted.
 */
function onClick(e) {
  if (!e.isTrusted) return;
  const p = takeModifierPress();
  if (isInsideOwnUi(e) || isClickOfOpeningPress(e) || state.isCurrentSiteDisabled) return;
  const link = linkFromEvent(e);
  const isOpen = Boolean(state.preview) && !state.preview.hidden;
  if (link && wantsPreview(e, isOpen)) {
    swallow(e);
    if (isOpen) navigatePreview(link.href);
    else previewOnModifierClick(link.href, p);
    return;
  }
  if (!isOpen) discardSpeculativePreview();
}

// Modifier + click always asks for a preview. While one is open a plain click on a host link steers it; Ctrl/Cmd/Shift/Alt-click
// keep their browser meaning (new tab, new window, download).
function wantsPreview(e, isOpen) {
  if (e[settings.modifier]) return true;
  return isOpen && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey;
}

// The modifier press this click completes, if there is one; the click takes it over from the pointer events.
function takeModifierPress() {
  const p = press?.modifier ? press : null;
  if (p) endPress();
  return p;
}

// The click produced by releasing a press that already opened a preview: swallowed, once.
function isClickOfOpeningPress(e) {
  if (performance.now() >= swallowClickUntil) return false;
  swallowClickUntil = 0;
  swallow(e);
  return true;
}

/**
 * The context-menu item (background): preview that link, or point the open preview at it.
 */
function previewFromMenu(url) {
  cancelPress();
  if (state.preview && !state.preview.hidden) navigatePreview(url);
  else createPreview(url);
}

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  switch (request.action) {
    case message.isPreviewAlive:
      // The background asks after the tab's URL changed: still here (pushState, hash) or replaced by a navigation (no answer, or
      // an answer from a new document that knows no such preview).
      sendResponse({ alive: Boolean(state.preview), previewId: state.preview?.token });
      break;
    case message.previewLink:
      previewFromMenu(request.url);
      break;
    default:
      onFrameMessage(request);
  }
});

document.addEventListener('pointerdown', onPointerDown, true);
document.addEventListener('click', onClick, true);
document.addEventListener('contextmenu', onContextMenu, true);

/**
 * The viewport changed (window resized, phone rotated): the layout may switch, and a pocket window must stay on screen.
 */
window.addEventListener('resize', debounce(() => {
  if (state.preview) applyLayout(state.preview);
}));

// A page that is left takes its preview with it, so the header rules never outlive the page that asked for them.
window.addEventListener('pagehide', () => {
  cancelPress();
  if (state.preview) destroyPreview(state.preview);
});
