// content_iframe.js: runs in every frame at document_start, acts only inside the extension's preview iframe. It tells the page
// hosting the preview what the previewed document is doing, since that page cannot look into a cross-origin frame itself.

/**
 * The token of this frame if it is a preview frame, else null. The host page names the iframe FRAME_NAME_PREFIX + token; a frame
 * keeps its name across navigations, so every document loaded into the preview sees it.
 */
function previewFrameToken() {
  // Only the preview iframe itself, a direct child of the tab's page. The previewed page can read its own window.name and give it
  // to a frame nested inside it; such a frame must not be able to report a location in the preview's name.
  if (window.self === window.top || window.parent !== window.top) return null;
  let name = '';
  try {
    name = window.name;
  } catch {
    return null;
  }
  return typeof name === 'string' && name.startsWith(FRAME_NAME_PREFIX) ? name.slice(FRAME_NAME_PREFIX.length) : null;
}

function isPlainPrimaryClick(e) {
  return e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey;
}

/**
 * The URL of a click the preview should take over: plain, primary, on a web link to another document, and not already handled by
 * the page itself (an in-page router calls preventDefault and is left alone). Right, middle and modifier clicks, downloads and jumps
 * within the document keep their browser meaning.
 */
function linkToOpenInPreview(e) {
  if (e.defaultPrevented || !isPlainPrimaryClick(e)) return null;
  const anchor = anchorFromEvent(e);
  if (!anchor || anchor.hasAttribute('download')) return null;
  const href = hrefOf(anchor);
  return isWebUrl(href) && !isJumpWithin(href, window.location.href) ? href : null;
}

function initPreviewFrame(token) {
  const send = (action, extra = {}) => {
    try {
      chrome.runtime.sendMessage({ action, token, ...extra }).catch(() => {});
    } catch {
      // The extension was reloaded; the host page says so when the user next acts.
    }
  };

  let closeKey = DEFAULT_SETTINGS.closeKey;
  chrome.storage.local.get('closeKey').then((stored) => {
    closeKey = stored.closeKey || closeKey;
  }).catch(() => {});
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && Object.hasOwn(changes, 'closeKey')) closeKey = changes.closeKey.newValue || DEFAULT_SETTINGS.closeKey;
  });

  // Where this document is. Reported at once (a redirect has already settled by now) and again whenever the page rewrites its own
  // URL. The isolated world cannot see the page's pushState calls, so the URL is compared after the events that accompany them.
  let reported = window.location.href;
  let historyLength = window.history.length;
  send(message.frameLocation, { kind: 'load', url: reported });
  const reportIfChanged = () => {
    const url = window.location.href;
    if (url === reported) return;
    // A longer session history means an entry was added; the same length, that the current one was rewritten.
    const kind = window.history.length > historyLength ? 'push' : 'replace';
    reported = url;
    historyLength = window.history.length;
    send(message.frameLocation, { kind, url });
  };
  const reportSoon = () => {
    setTimeout(reportIfChanged, 0);
    setTimeout(reportIfChanged, 400);
  };
  window.addEventListener('popstate', reportIfChanged);
  window.addEventListener('hashchange', reportIfChanged);
  window.navigation?.addEventListener?.('currententrychange', reportIfChanged);
  window.addEventListener('pagehide', () => send(message.frameLocation, { kind: 'leaving' }));

  document.addEventListener('keydown', (e) => {
    if (!isCloseKey(e, closeKey)) return;
    e.preventDefault();
    e.stopPropagation();
    send(message.closePreviewFromIframe);
  }, true);

  // On window, bubble phase: after every handler of the page, so `defaultPrevented` tells whether the page dealt with the click.
  window.addEventListener('click', (e) => {
    const url = linkToOpenInPreview(e);
    if (url) {
      e.preventDefault();
      send(message.updatePreviewUrl, { url });
    } else {
      reportSoon();
    }
  });
  window.addEventListener('focus', () => send(message.iFrameHasFocus));
}

const frameToken = previewFrameToken();
if (frameToken) initPreviewFrame(frameToken);
