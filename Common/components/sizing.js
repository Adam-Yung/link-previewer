// sizing.js: where the preview window sits and how it is moved. The arithmetic is in pure functions (unit-tested); the interactions
// use pointer events with pointer capture, so mouse, pen and touch share one path and nothing is listened for on the page.

const MIN_WIDTH = 260;
const MIN_HEIGHT = 180;
// A viewport this narrow or this short is a phone: the preview becomes a bottom sheet instead of a floating window.
const SHEET_MAX_WIDTH = 600;
const SHEET_MAX_HEIGHT = 440;
// A press on the title bar becomes a drag after this much travel; less is a tap.
const DRAG_START_PX = 4;
// A sheet dragged down this far (or flicked down this fast) closes.
const SHEET_DISMISS_PX = 120;
const SHEET_DISMISS_VELOCITY = 0.6; // px per ms

/**
 * The space the preview is laid out in. `phoneScreen` is true on a small touch screen even when the page lays itself out wider than
 * the screen (a desktop-only page on a phone, shown zoomed out).
 */
function viewportSize() {
  const coarse = window.matchMedia?.('(pointer: coarse)').matches;
  return {
    width: document.documentElement.clientWidth,
    height: document.documentElement.clientHeight,
    phoneScreen: Boolean(coarse) && Math.min(window.screen.width, window.screen.height) <= SHEET_MAX_WIDTH
  };
}

function isCompactViewport({ width, height, phoneScreen }) {
  return Boolean(phoneScreen) || width <= SHEET_MAX_WIDTH || height <= SHEET_MAX_HEIGHT;
}

/**
 * How much larger than the screen the page lays itself out, when that is enough to make the title bar too small to touch.
 */
function zoomedOutScale(viewport = viewportSize()) {
  if (!viewport.phoneScreen) return 1;
  const scale = viewport.width / Math.min(window.screen.width, window.screen.height);
  return scale > 1.25 ? Math.min(scale, 3) : 1;
}

/**
 * 'sheet' on a phone-sized viewport, otherwise the user's choice between 'centered' (center stage) and the 'pocket' window.
 */
function layoutMode(isExpanded, viewport = viewportSize()) {
  if (isCompactViewport(viewport)) return 'sheet';
  return isExpanded ? 'centered' : 'pocket';
}

/**
 * The rectangle moved, and if need be shrunk, to lie inside the viewport. Never smaller than the minimum unless the viewport is.
 */
function clampRect({ left, top, width, height }, viewport) {
  const w = Math.min(Math.max(width, Math.min(MIN_WIDTH, viewport.width)), viewport.width);
  const h = Math.min(Math.max(height, Math.min(MIN_HEIGHT, viewport.height)), viewport.height);
  return {
    left: Math.min(Math.max(left, 0), viewport.width - w),
    top: Math.min(Math.max(top, 0), viewport.height - h),
    width: w,
    height: h
  };
}

/**
 * The rectangle after dragging the handle `dir` ('n', 'se', ...) by (dx, dy): the opposite edges stay put, the dragged edges stop at
 * the viewport and at the minimum size.
 */
function resizeRect(start, dir, dx, dy, viewport) {
  let { left, top } = start;
  let right = start.left + start.width;
  let bottom = start.top + start.height;
  const minW = Math.min(MIN_WIDTH, viewport.width);
  const minH = Math.min(MIN_HEIGHT, viewport.height);
  if (dir.includes('e')) right = Math.min(Math.max(right + dx, left + minW), viewport.width);
  if (dir.includes('w')) left = Math.max(Math.min(left + dx, right - minW), 0);
  if (dir.includes('s')) bottom = Math.min(Math.max(bottom + dy, top + minH), viewport.height);
  if (dir.includes('n')) top = Math.max(Math.min(top + dy, bottom - minH), 0);
  return { left, top, width: right - left, height: bottom - top };
}

function rectOf(element) {
  const r = element.getBoundingClientRect();
  return { left: r.left, top: r.top, width: r.width, height: r.height };
}

function applyRect(element, rect) {
  element.style.left = `${Math.round(rect.left)}px`;
  element.style.top = `${Math.round(rect.top)}px`;
  element.style.width = `${Math.round(rect.width)}px`;
  element.style.height = `${Math.round(rect.height)}px`;
}

/**
 * Pulls a pocket window back inside the viewport (after it opens, and when the browser window shrinks).
 */
function keepInBounds(container) {
  if (!container || container.classList.contains('is-centered') || container.classList.contains('is-sheet')) return;
  const rect = rectOf(container);
  const clamped = clampRect(rect, viewportSize());
  if (['left', 'top', 'width', 'height'].some((k) => Math.abs(clamped[k] - rect[k]) > 0.5)) applyRect(container, clamped);
}

/**
 * Follows one pointer from `e` (a pointerdown on `handle`) until it is released or cancelled. Moves are delivered at most once per
 * frame with the total travel; `onEnd` also gets the vertical speed of the last stretch, for flicks.
 */
function trackPointer(e, handle, { onMove, onEnd }) {
  const start = { x: e.clientX, y: e.clientY };
  let latest = { dx: 0, dy: 0 };
  let previous = { dy: 0, at: e.timeStamp };
  let velocityY = 0;
  let frame = 0;
  state.isDragging = true;
  try {
    handle.setPointerCapture(e.pointerId);
  } catch {
    // The pointer is already gone; the moves that follow simply will not arrive.
  }

  const flush = () => {
    frame = 0;
    onMove(latest.dx, latest.dy);
  };
  const move = (ev) => {
    if (ev.pointerId !== e.pointerId) return;
    latest = { dx: ev.clientX - start.x, dy: ev.clientY - start.y };
    const elapsed = ev.timeStamp - previous.at;
    if (elapsed > 0) velocityY = (latest.dy - previous.dy) / elapsed;
    previous = { dy: latest.dy, at: ev.timeStamp };
    frame ||= requestAnimationFrame(flush);
  };
  const end = (ev) => {
    if (ev.pointerId !== e.pointerId) return;
    handle.removeEventListener('pointermove', move);
    handle.removeEventListener('pointerup', end);
    handle.removeEventListener('pointercancel', end);
    handle.removeEventListener('lostpointercapture', end);
    if (frame) {
      cancelAnimationFrame(frame);
      flush();
    }
    state.isDragging = false;
    onEnd({ ...latest, velocityY, cancelled: ev.type === 'pointercancel' });
  };
  handle.addEventListener('pointermove', move);
  handle.addEventListener('pointerup', end);
  handle.addEventListener('pointercancel', end);
  handle.addEventListener('lostpointercapture', end);
}

/**
 * Leaves center stage for a free-floating window of the same size and place, so a drag or resize can start from it.
 */
function floatFromCenter(container) {
  if (!container.classList.contains('is-centered')) return;
  const rect = rectOf(container);
  container.classList.remove('is-centered');
  applyRect(container, rect);
}

function savePocketGeometry(container) {
  const { left, top, width, height } = container.style;
  setExpanded(false, { userLeft: left, userTop: top, userWidth: width, userHeight: height });
}

function isPrimaryPress(e) {
  return e.isPrimary !== false && (e.pointerType !== 'mouse' || e.button === 0);
}

/**
 * A press on the title bar: drags the window, or on a sheet pulls it down to dismiss.
 */
function initDrag(e, container) {
  if (!isPrimaryPress(e) || e.target.closest('button')) return;
  if (container.classList.contains('is-sheet')) {
    initSheetSwipe(e, container);
    return;
  }
  let origin = null;
  container.classList.add('is-interacting');
  trackPointer(e, e.currentTarget, {
    onMove: (dx, dy) => {
      if (!origin) {
        if (Math.hypot(dx, dy) < DRAG_START_PX) return;
        floatFromCenter(container);
        origin = rectOf(container);
      }
      applyRect(container, clampRect({ ...origin, left: origin.left + dx, top: origin.top + dy }, viewportSize()));
    },
    onEnd: () => {
      container.classList.remove('is-interacting');
      if (origin) savePocketGeometry(container);
    }
  });
}

function initSheetSwipe(e, container) {
  container.classList.add('is-interacting');
  trackPointer(e, e.currentTarget, {
    onMove: (dx, dy) => {
      container.style.transform = `translateY(${Math.max(0, dy)}px)`;
    },
    onEnd: ({ dy, velocityY, cancelled }) => {
      container.classList.remove('is-interacting');
      if (!cancelled && (dy > SHEET_DISMISS_PX || (dy > 24 && velocityY > SHEET_DISMISS_VELOCITY))) {
        closePreview();
        return;
      }
      container.style.transform = '';
    }
  });
}

/**
 * A press on one of the eight resize handles.
 */
function initResize(e, container, dir) {
  if (!isPrimaryPress(e) || container.classList.contains('is-sheet')) return;
  e.preventDefault();
  floatFromCenter(container);
  const origin = rectOf(container);
  container.classList.add('is-interacting');
  trackPointer(e, e.currentTarget, {
    onMove: (dx, dy) => applyRect(container, resizeRect(origin, dir, dx, dy, viewportSize())),
    onEnd: () => {
      container.classList.remove('is-interacting');
      savePocketGeometry(container);
    }
  });
}
