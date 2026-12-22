// parentPage.js: what a preview does to the page hosting it, and undoes again: scroll lock, paused animations, keyboard focus.
// Everything here records what it changed and restores exactly that, so a closed preview leaves the page as it found it.

const scrollLockState = { isLocked: false, overflow: '', scrollbarGutter: '' };

/**
 * Stops the page from scrolling behind a modal preview, or under the pointer while it is over the pocket window (a scroll that
 * reaches the end of the previewed page would otherwise carry on into the host page).
 */
function scrollLock(lock) {
  if (lock === scrollLockState.isLocked) return;
  const root = document.documentElement;
  if (lock) {
    scrollLockState.overflow = root.style.overflow;
    scrollLockState.scrollbarGutter = root.style.scrollbarGutter;
    // Hiding a classic scrollbar widens the page and everything shifts; keeping its gutter avoids that.
    if (window.innerWidth > root.clientWidth) root.style.scrollbarGutter = 'stable';
    root.style.overflow = 'hidden';
  } else {
    root.style.overflow = scrollLockState.overflow;
    root.style.scrollbarGutter = scrollLockState.scrollbarGutter;
  }
  scrollLockState.isLocked = lock;
}

// Host-page animations paused while a modal preview covers the page, resumed on the way out. Pausing through the Web Animations API
// touches only the running animations; a blanket `body *` rule would restyle every element of the page on open and close.
let pausedAnimations = [];

function pauseHostAnimations() {
  if (pausedAnimations.length || !document.getAnimations) return;
  const previewHost = document.getElementById(HOST_ID);
  pausedAnimations = document.getAnimations().filter((animation) => {
    const target = animation.effect?.target;
    const isOurs = target === previewHost || target?.getRootNode?.().host === previewHost;
    return animation.playState === 'running' && !isOurs;
  });
  for (const animation of pausedAnimations) animation.pause();
}

function resumeHostAnimations() {
  for (const animation of pausedAnimations) {
    if (animation.playState === 'paused') animation.play();
  }
  pausedAnimations = [];
}

/**
 * A modal preview (center stage, or the sheet on a small screen) dims and covers the page: its backdrop takes every pointer event, so
 * the page itself is never restyled. `modal === false` hands the page back.
 */
function setPageCovered(modal) {
  if (modal) {
    pauseHostAnimations();
    scrollLock(true);
  } else {
    resumeHostAnimations();
    scrollLock(false);
  }
}

let focusBeforePreview = null;

function rememberPageFocus() {
  focusBeforePreview = document.activeElement;
}

function restorePageFocus() {
  const element = focusBeforePreview;
  focusBeforePreview = null;
  if (element?.isConnected && typeof element.focus === 'function') element.focus({ preventScroll: true });
}
