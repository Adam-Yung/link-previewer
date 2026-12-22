// ui.js: the preview window: building it, loading pages into it, following what the previewed page does, and taking it down.
// One preview at a time, held in `state.preview`. See docs/code/Common/components/ui.js.md for the lifecycle.

const IMAGE_URL = /\.(jpeg|jpg|gif|png|webp|svg|avif|bmp|ico)(\?|#|$)/i;
// The loading bar stays at least this long, so a fast load does not flicker.
const LOADING_MIN_MS = 600;
// No `load` after this long: say so, and offer the new tab.
const LOAD_TIMEOUT_MS = 15000;
// After `load`, the previewed document's content script should already have reported in. If it has not, the frame shows something the
// extension cannot run in (a browser error page, a refused connection, a plug-in document), which usually means "nothing to see".
const NO_REPORT_GRACE_MS = 1500;
const CLOSE_FADE_MS = 200;
const LOADING_CLASSES = ['is-loading', 'ocean-blue', 'ocean-orange', 'ocean-magenta'];

const NOTICE_TEXT = {
  blocked: 'Nothing showing? This page may not work inside a preview.',
  slow: 'This page is taking a long time to load.'
};

function randomToken() {
  return Array.from(crypto.getRandomValues(new Uint32Array(3)), (n) => n.toString(36)).join('');
}

/**
 * Whether two URLs differ only in their fragment. Unparseable URLs are never the same document.
 */
function isSameDocument(a, b) {
  try {
    const from = new URL(a);
    const to = new URL(b);
    return from.origin === to.origin && from.pathname === to.pathname && from.search === to.search;
  } catch {
    return false;
  }
}

function sendToBackground(payload) {
  try {
    return chrome.runtime.sendMessage(payload).catch(() => null);
  } catch {
    return Promise.resolve(null); // the extension was reloaded under this page
  }
}

function iconButton(id, label, icon) {
  return `<button type="button" id="${id}" title="${label}" aria-label="${label}">${icon}</button>`;
}

function buildWindow(preview) {
  const backdrop = document.createElement('div');
  backdrop.id = 'link-preview-backdrop';

  const container = document.createElement('div');
  container.id = 'link-preview-container';
  container.className = resolveTheme(settings.theme);
  container.tabIndex = -1;
  container.setAttribute('role', 'dialog');
  container.setAttribute('aria-label', 'Link preview');

  const bar = document.createElement('div');
  bar.id = 'link-preview-address-bar';
  // Constant markup: labels and icons only. The URL is set as text, never as HTML.
  bar.innerHTML = `
    <div class="link-preview-nav-controls">
      ${iconButton('link-preview-back', 'Go back', backIcon)}
      ${iconButton('link-preview-forward', 'Go forward', forwardIcon)}
      ${iconButton('link-preview-reload', 'Reload', reloadIcon)}
    </div>
    <div class="url-container">
      <span class="link-preview-url"></span>
      <button type="button" id="link-preview-copy" title="Copy URL" aria-label="Copy URL">${copyIcon}${tickIcon}</button>
    </div>
    <div class="link-preview-controls">
      ${iconButton('link-preview-restore', 'Center stage', maximizedIcon)}
      ${iconButton('link-preview-enlarge', 'Open in new tab', enlargeIcon)}
      ${iconButton('link-preview-close', 'Close preview', closeIcon)}
    </div>`;

  const notice = document.createElement('div');
  notice.id = 'link-preview-notice';
  notice.hidden = true;
  notice.setAttribute('role', 'status');
  notice.innerHTML = `<span></span>
    <button type="button" id="link-preview-notice-open">Open in new tab</button>
    ${iconButton('link-preview-notice-dismiss', 'Dismiss', closeIcon)}`;

  const content = document.createElement('div');
  content.id = 'link-preview-content';

  container.append(bar, notice, content);
  for (const dir of ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw']) {
    const handle = document.createElement('div');
    handle.className = `resize-handle ${dir}`;
    handle.addEventListener('pointerdown', (e) => initResize(e, container, dir));
    container.appendChild(handle);
  }
  Object.assign(preview, { backdrop, container, bar, notice, content });
  preview.shadow.append(backdrop, container);
}

function wireWindow(preview) {
  const { shadow, bar, container, backdrop } = preview;
  const on = (id, handler) => shadow.getElementById(id).addEventListener('click', handler);
  on('link-preview-back', () => showHistoryEntry(preview, preview.history.back()));
  on('link-preview-forward', () => showHistoryEntry(preview, preview.history.forward()));
  on('link-preview-reload', () => renderUrl(preview, preview.history.current));
  on('link-preview-copy', () => copyCurrentUrl(preview));
  on('link-preview-restore', () => setExpanded(!preview.isExpanded));
  on('link-preview-enlarge', () => openCurrentInNewTab(preview));
  on('link-preview-close', closePreview);
  on('link-preview-notice-open', () => openCurrentInNewTab(preview));
  on('link-preview-notice-dismiss', () => { preview.notice.hidden = true; });

  bar.addEventListener('pointerdown', (e) => initDrag(e, container));
  // Clicking beside a modal preview closes it, but not with the click that opened it.
  backdrop.addEventListener('click', () => { if (preview.armed) closePreview(); });
  // While the mouse is over the pocket window, wheel scrolling that runs off the end of the previewed page must not move the host page.
  container.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') scrollLock(true); });
  container.addEventListener('pointerleave', (e) => {
    if (e.pointerType === 'mouse' && preview.mode === 'pocket') scrollLock(false);
  });
}

/**
 * Builds the preview for `url` and starts loading it.
 * With `hidden`, everything is built and the page loads, but nothing is shown and the host page is left alone until revealPreview():
 * a press uses this to load during the hold. With `armed: false` the shown window ignores pointer input until armPreview(), so the
 * release of the press that opened it cannot land on it.
 * @returns {object|null} the preview, or null when none was built.
 */
function createPreview(url, { hidden = false, armed = true } = {}) {
  if (state.preview || state.isClosing || !document.documentElement || !isWebUrl(url)) return null;
  if (/^http:/i.test(url)) {
    if (!hidden) createHttpWarningPopup(url);
    return null;
  }
  const preview = {
    token: randomToken(),
    hidden,
    armed: false,
    contextLost: false,
    isExpanded: Boolean(settings.isExpanded),
    mode: null,
    render: null,
    renderCount: 0,
    shadow: acquireUiRoot()
  };
  state.preview = preview;
  if (hidden) uiHost().setAttribute('data-hidden', '');
  buildWindow(preview);
  preview.history = new HistoryManager(url, () => syncAddressBar(preview));
  wireWindow(preview);
  applyLayout(preview);
  syncAddressBar(preview);
  renderUrl(preview, url);
  if (!hidden) showPreview(preview, armed);
  return preview;
}

/**
 * Shows a preview built hidden, and upgrades its header rules to the full set (cookies included) now that the user asked for it.
 */
function revealPreview({ armed = true } = {}) {
  const preview = state.preview;
  if (!preview?.hidden) return;
  preview.hidden = false;
  if (preview.contextLost) {
    destroyPreview(preview);
    showContextExpiredPopup();
    return;
  }
  sendToBackground({ action: message.prepareToPreview, speculative: false, previewId: preview.token });
  showPreview(preview, armed);
}

function showPreview(preview, armed) {
  const host = uiHost();
  host.removeAttribute('data-hidden');
  if (armed) preview.armed = true;
  else host.setAttribute('data-unarmed', '');
  preview.container.classList.add('is-shown');
  rememberPageFocus();
  document.addEventListener('keydown', onPreviewKey, true);
  applyLayout(preview);
  if (preview.mode !== 'pocket') preview.container.focus({ preventScroll: true });
}

/**
 * Lets the shown preview take pointer input. Called when the press that opened it ends.
 */
function armPreview() {
  const preview = state.preview;
  if (!preview || preview.hidden || preview.armed) return;
  preview.armed = true;
  uiHost()?.removeAttribute('data-unarmed');
}

/**
 * Drops a preview that was never shown (the press ended early). Returns whether there was one.
 */
function discardSpeculativePreview() {
  const preview = state.preview;
  if (!preview?.hidden) return false;
  destroyPreview(preview);
  return true;
}

function onPreviewKey(e) {
  if (!isCloseKey(e, settings.closeKey)) return;
  // The key closes the preview and nothing else: the page's own handler for it does not run.
  e.preventDefault();
  e.stopPropagation();
  closePreview();
}

/**
 * Applies the layout the viewport and the user's choice call for (sheet, center stage, pocket), and covers or frees the host page.
 */
function applyLayout(preview) {
  const mode = layoutMode(preview.isExpanded);
  const { container, backdrop } = preview;
  container.classList.toggle('is-sheet', mode === 'sheet');
  container.classList.toggle('is-centered', mode === 'centered');
  container.style.transform = '';
  if (mode === 'pocket') {
    if (preview.mode !== 'pocket') {
      Object.assign(container.style, {
        width: settings.userWidth, height: settings.userHeight, top: settings.userTop, left: settings.userLeft
      });
    }
    keepInBounds(container);
  } else {
    Object.assign(container.style, { width: '', height: '', top: '', left: '' });
  }
  preview.mode = mode;
  // On a desktop-only page shown zoomed out on a phone, the bar is scaled back up to a size a finger can use.
  const scale = mode === 'sheet' ? zoomedOutScale() : 1;
  preview.bar.style.zoom = scale > 1 ? String(scale) : '';
  backdrop.classList.toggle('is-modal', mode !== 'pocket');
  const restore = preview.shadow.getElementById('link-preview-restore');
  const label = preview.isExpanded ? 'Pocket window' : 'Center stage';
  restore.innerHTML = preview.isExpanded ? minimizedIcon : maximizedIcon;
  restore.title = label;
  restore.setAttribute('aria-label', label);
  if (!preview.hidden) setPageCovered(mode !== 'pocket');
}

/**
 * Switches between center stage and the pocket window and remembers the choice, with the pocket geometry when a drag or resize
 * produced one. `settings` is updated at once; storage tells the other tabs.
 */
function setExpanded(isExpanded, geometry = {}) {
  const change = { ...geometry, isExpanded };
  Object.assign(settings, change);
  try {
    chrome.storage.local.set(change).catch(() => {});
  } catch {
    // The extension was reloaded under this page; the choice still holds for this preview.
  }
  const preview = state.preview;
  if (!preview) return;
  preview.isExpanded = isExpanded;
  applyLayout(preview);
}

function syncAddressBar(preview) {
  const { shadow, history } = preview;
  const urlText = shadow.querySelector('.link-preview-url');
  urlText.textContent = history.current;
  urlText.title = history.current;
  shadow.getElementById('link-preview-back').disabled = !history.canGoBack;
  shadow.getElementById('link-preview-forward').disabled = !history.canGoForward;
}

function copyCurrentUrl(preview) {
  const button = preview.shadow.getElementById('link-preview-copy');
  const flash = (className) => {
    button.classList.add(className);
    setTimeout(() => button.classList.remove(className), 1500);
  };
  navigator.clipboard.writeText(preview.history.current).then(() => flash('copied'), () => flash('copy-failed'));
}

function openCurrentInNewTab(preview) {
  openInNewTab(preview.history.current);
  closePreview();
}

function showHistoryEntry(preview, url) {
  if (url) renderUrl(preview, url);
}

// --- Loading ---

function startLoading(preview) {
  preview.bar.classList.remove(...LOADING_CLASSES);
  if (settings.loadingAnimation !== 'off') preview.bar.classList.add('is-loading', `ocean-${settings.loadingAnimation}`);
}

function finishLoading(preview, render) {
  const shownFor = performance.now() - render.startedAt;
  render.timers.push(setTimeout(() => preview.bar.classList.remove(...LOADING_CLASSES), Math.max(0, LOADING_MIN_MS - shownFor)));
}

function showNotice(preview, kind) {
  preview.notice.firstElementChild.textContent = NOTICE_TEXT[kind];
  preview.notice.hidden = false;
}

function clearRender(preview) {
  const render = preview.render;
  if (!render) return;
  for (const timer of render.timers) clearTimeout(timer);
  render.element?.remove();
  preview.render = null;
}

/**
 * Replaces what the window shows with a fresh load of `url`. Every load gets a new iframe: a first load adds nothing to the tab's
 * session history, so the host page's Back button is not filled with the preview's pages.
 */
function renderUrl(preview, url) {
  clearRender(preview);
  preview.notice.hidden = true;
  startLoading(preview);
  const render = { id: `${preview.token}.${++preview.renderCount}`, url, element: null, reports: 0, loaded: false,
    startedAt: performance.now(), timers: [] };
  preview.render = render;
  if (IMAGE_URL.test(url)) renderImage(preview, render);
  else renderFrame(preview, render);
}

function renderImage(preview, render) {
  const img = document.createElement('img');
  img.id = 'link-preview-image';
  img.alt = '';
  img.addEventListener('load', () => finishLoading(preview, render));
  // The extension said "image" but the server did not: show it as a page.
  img.addEventListener('error', () => {
    if (preview.render !== render) return;
    img.remove();
    renderFrame(preview, render);
  });
  img.src = render.url;
  render.element = img;
  preview.content.appendChild(img);
}

/**
 * The header rules must be installed before the frame asks for the page, or the page's own X-Frame-Options refuses it; so the iframe
 * is created only once the background has answered.
 */
function renderFrame(preview, render) {
  render.element = null;
  const speculative = preview.hidden;
  sendToBackground({ action: message.prepareToPreview, url: render.url, speculative, previewId: preview.token }).then((reply) => {
    if (preview.render !== render || state.preview !== preview) return;
    if (!reply?.ready) {
      reportContextLost(preview);
      return;
    }
    const iframe = document.createElement('iframe');
    iframe.id = 'link-preview-iframe';
    iframe.name = FRAME_NAME_PREFIX + render.id;
    iframe.title = 'Link preview';
    iframe.addEventListener('load', () => onFrameLoad(preview, render));
    iframe.src = render.url;
    render.element = iframe;
    preview.content.appendChild(iframe);
    render.timers.push(setTimeout(() => {
      if (render.loaded || render.reports) return;
      iframe.classList.add('loaded');
      preview.bar.classList.remove(...LOADING_CLASSES);
      showNotice(preview, 'slow');
    }, LOAD_TIMEOUT_MS));
  });
}

function onFrameLoad(preview, render) {
  if (preview.render !== render) return;
  render.loaded = true;
  render.element.classList.add('loaded');
  finishLoading(preview, render);
  if (render.reports) return;
  render.timers.push(setTimeout(() => {
    if (!render.reports) showNotice(preview, 'blocked');
  }, NO_REPORT_GRACE_MS));
}

/**
 * The extension was reloaded under this page, so previews cannot work until it reloads. Said when the user can see it: at once for a
 * shown preview, at reveal for one still loading during the hold.
 */
function reportContextLost(preview) {
  if (preview.hidden) {
    preview.contextLost = true;
    return;
  }
  destroyPreview(preview);
  showContextExpiredPopup();
}

// --- Messages from the previewed document (relayed by the background) ---

/**
 * The previewed document reports where it is: a new document ('load'), a URL it rewrote itself ('push', 'replace'), or that it is
 * being left ('leaving'). This is what keeps the address bar and the back list true through redirects, form posts and in-page routing.
 */
function onFrameLocation(preview, { kind, url }) {
  const render = preview.render;
  if (kind === 'leaving') {
    render.loaded = false;
    startLoading(preview);
    return;
  }
  if (!isWebUrl(url)) return;
  if (kind === 'load') {
    render.reports++;
    render.element?.classList.add('loaded');
    preview.notice.hidden = true;
    // The first document of a load is the page that was asked for, wherever redirects took it; later ones are navigations made
    // inside the frame.
    if (render.reports === 1) preview.history.replace(url);
    else preview.history.push(url);
  } else if (kind === 'replace') {
    preview.history.replace(url);
  } else {
    preview.history.push(url);
  }
}

/**
 * Points the open preview at another page: a link clicked inside it, or on the host page while it is open.
 */
function navigatePreview(url) {
  const preview = state.preview;
  if (!preview || preview.hidden || !isWebUrl(url)) return;
  if (/^http:/i.test(url)) {
    createHttpWarningPopup(url);
    return;
  }
  const from = preview.history.current;
  preview.history.push(url);
  const frame = preview.render?.element;
  if (frame?.tagName === 'IFRAME' && url !== from && isSameDocument(from, url)) {
    frame.src = url; // only the fragment changed: the frame scrolls to it without reloading
    return;
  }
  renderUrl(preview, url);
}

/**
 * Handles a message from the frame. Only the frame of the current load is listened to: its name carries the token it must echo.
 */
function onFrameMessage(request) {
  const preview = state.preview;
  if (!preview?.render || request.token !== preview.render.id) return;
  switch (request.action) {
    case message.updatePreviewUrl:
      navigatePreview(request.url);
      break;
    case message.frameLocation:
      onFrameLocation(preview, request);
      break;
    case message.closePreviewFromIframe:
      closePreview();
      break;
    case message.iFrameHasFocus:
      // Wheel scrolling over the pocket window is locked while the mouse is over it (wireWindow), and a modal preview locks the
      // page anyway. Focus alone locks nothing: a finger or the keyboard gives no "left the window" event to unlock on.
      break;
  }
}

// --- Closing ---

function releasePage(preview) {
  document.removeEventListener('keydown', onPreviewKey, true);
  setPageCovered(false);
  const hadFocus = document.activeElement === uiHost();
  if (hadFocus) restorePageFocus();
}

/**
 * Removes the preview at once, without the fade: a hidden preview, a lost context, a page that is going away.
 */
function destroyPreview(preview) {
  if (state.preview === preview) state.preview = null;
  if (!preview.hidden) releasePage(preview);
  clearRender(preview);
  preview.backdrop.remove();
  preview.container.remove();
  const host = uiHost();
  host?.removeAttribute('data-hidden');
  host?.removeAttribute('data-unarmed');
  releaseUiRoot();
  sendToBackground({ action: message.clearPreview });
}

/**
 * Closes the preview: hands the page back at once, fades the window out, then removes it and has the header rules removed.
 */
function closePreview() {
  const preview = state.preview;
  if (!preview) return;
  if (preview.hidden) {
    destroyPreview(preview);
    return;
  }
  state.preview = null;
  state.isClosing = true;
  releasePage(preview);
  preview.hidden = true; // released already; destroyPreview must not release again
  preview.container.classList.add('is-closing');
  preview.backdrop.classList.remove('is-modal');
  setTimeout(() => {
    destroyPreview(preview);
    state.isClosing = false;
  }, CLOSE_FADE_MS);
}
