// background.js for Firefox (Manifest V2, also Firefox for Android). `components/shared.js` is prepended at build time.

// Tabs with a preview, mapped to:
//   previewId   the page's id for its preview (answers isPreviewAlive)
//   speculative still hidden, loading during a hold: no cookie rewriting yet
//   expectedUrl the page the preview is about to load, until its request is seen
//   frames      frameIds of the preview iframe (webRequest tells frames apart, so only the preview's requests are rewritten)
const previewingTabs = new Map();

const STRIPPED_RESPONSE_HEADERS = new Set([
  'content-security-policy', 'x-frame-options', 'x-content-type-options', 'cross-origin-embedder-policy',
  'cross-origin-opener-policy', 'cross-origin-resource-policy', 'referrer-policy'
]);
const FRAME_CSP = 'sandbox allow-scripts allow-same-origin allow-forms allow-modals allow-presentation allow-popups;';
// Fetch metadata that says "top-level navigation", so servers that refuse to be framed serve the page.
const FRAME_REQUEST_HEADERS = { 'sec-fetch-dest': 'document', 'sec-fetch-mode': 'navigate', 'sec-fetch-site': 'none' };

function withoutFragment(url) {
  try {
    const parsed = new URL(url);
    parsed.hash = '';
    return parsed.href;
  } catch {
    return '';
  }
}

/**
 * Whether a request belongs to the tab's preview: made by the preview iframe or by a frame nested in it. The iframe itself is
 * recognized by its first request: a direct child frame of the page asking for exactly the URL the page announced.
 */
function isPreviewRequest(details) {
  const preview = previewingTabs.get(details.tabId);
  if (!preview) return false;
  if (preview.frames.has(details.frameId)) return true;
  if (details.frameAncestors?.some((ancestor) => preview.frames.has(ancestor.frameId))) return true;
  if (details.type !== 'sub_frame' || details.parentFrameId !== 0) return false;
  if (!preview.expectedUrl || withoutFragment(details.url) !== preview.expectedUrl) return false;
  preview.frames.add(details.frameId);
  preview.expectedUrl = '';
  return true;
}

function requestHeadersListener(details) {
  if (details.type !== 'sub_frame' || !isPreviewRequest(details)) return {};
  for (const header of details.requestHeaders) {
    const spoofed = FRAME_REQUEST_HEADERS[header.name.toLowerCase()];
    if (spoofed) header.value = spoofed;
  }
  return { requestHeaders: details.requestHeaders };
}

function responseHeadersListener(details) {
  if (!isPreviewRequest(details)) return {};
  const headers = details.responseHeaders.filter((header) => !STRIPPED_RESPONSE_HEADERS.has(header.name.toLowerCase()));
  // Cookies set inside a cross-site frame are rejected unless SameSite=None, which breaks consent and login flows in the preview. Only
  // for a preview the user has seen: a hidden one may be an ordinary click, and a downgraded cookie outlives the preview.
  if (!previewingTabs.get(details.tabId).speculative) {
    for (const header of headers) {
      if (header.name.toLowerCase() === 'set-cookie') header.value += '; SameSite=None; Secure';
    }
  }
  if (details.type === 'sub_frame') headers.push({ name: 'Content-Security-Policy', value: FRAME_CSP });
  return { responseHeaders: headers };
}

// The listeners exist only while some tab has a preview.
let listenersRegistered = false;

function syncListeners() {
  const needed = previewingTabs.size > 0;
  if (needed === listenersRegistered) return;
  listenersRegistered = needed;
  if (!needed) {
    browser.webRequest.onBeforeSendHeaders.removeListener(requestHeadersListener);
    browser.webRequest.onHeadersReceived.removeListener(responseHeadersListener);
    return;
  }
  const filter = { urls: ['<all_urls>'], types: ['sub_frame', 'xmlhttprequest'] };
  browser.webRequest.onBeforeSendHeaders.addListener(requestHeadersListener, filter, ['blocking', 'requestHeaders']);
  browser.webRequest.onHeadersReceived.addListener(responseHeadersListener, filter, ['blocking', 'responseHeaders']);
}

/**
 * prepareToPreview: with a URL, a load is about to start in a new iframe (the frames of the previous load are forgotten); without
 * one, the preview is only being revealed and gets the full rules.
 */
function startPreview(tabId, request) {
  const preview = previewingTabs.get(tabId) || { frames: new Set(), expectedUrl: '' };
  preview.previewId = request.previewId;
  preview.speculative = Boolean(request.speculative);
  if (request.url) {
    preview.expectedUrl = withoutFragment(request.url);
    preview.frames.clear();
  }
  previewingTabs.set(tabId, preview);
  syncListeners();
}

function stopPreview(tabId) {
  if (previewingTabs.delete(tabId)) syncListeners();
}

// Messages from the previewed document that the background passes on to the page hosting the preview: the two cannot talk directly.
const RELAYED = new Set([message.iFrameHasFocus, message.updatePreviewUrl, message.frameLocation, message.closePreviewFromIframe]);

// Only the preview iframe of a tab with a preview is relayed, only the known fields, and only to the tab's top frame.
function relayToPage(tabId, request, frameId) {
  if (!previewingTabs.get(tabId)?.frames.has(frameId)) return; // the preview iframe itself, not a frame nested in it
  const relayed = { action: request.action, token: String(request.token || '') };
  if (typeof request.url === 'string') relayed.url = request.url;
  if (typeof request.kind === 'string') relayed.kind = request.kind;
  browser.tabs.sendMessage(tabId, relayed, { frameId: 0 }).catch(() => {});
}

browser.runtime.onMessage.addListener((request, sender, sendResponse) => {
  const tabId = sender.tab?.id;
  if (tabId === undefined) return;
  const fromPage = sender.frameId === 0;
  if (request.action === message.prepareToPreview && fromPage) {
    startPreview(tabId, request);
    sendResponse({ ready: true });
  } else if (request.action === message.clearPreview && fromPage) {
    stopPreview(tabId);
  } else if (RELAYED.has(request.action) && !fromPage) {
    relayToPage(tabId, request, sender.frameId);
  }
});

/**
 * A URL change is either a real navigation (the page hosting the preview is gone) or the page rewriting its own URL (pushState, hash).
 * The tab's top frame is asked: only the document that opened the preview knows its id. No answer, or any other answer, ends the
 * preview: fail closed.
 */
function checkPreviewSurvives(tabId) {
  const preview = previewingTabs.get(tabId);
  if (!preview) return;
  browser.tabs.sendMessage(tabId, { action: message.isPreviewAlive }, { frameId: 0 })
    .then((reply) => {
      if (!reply?.alive || reply.previewId !== preview.previewId) stopPreview(tabId);
    })
    .catch(() => stopPreview(tabId));
}

// A preview never survives its tab navigating away or closing.
browser.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.url) checkPreviewSurvives(tabId);
});
browser.tabs.onRemoved.addListener(stopPreview);

// A "Preview link" item in the link context menu. Firefox for Android has no context menu API.
const MENU_ID = 'preview-link';
if (browser.contextMenus) {
  browser.contextMenus.create({ id: MENU_ID, title: 'Preview link', contexts: ['link'] });
  browser.contextMenus.onClicked.addListener((info, tab) => {
    if (info.menuItemId !== MENU_ID || tab?.id === undefined || !isWebUrl(info.linkUrl)) return;
    browser.tabs.sendMessage(tab.id, { action: message.previewLink, url: info.linkUrl }, { frameId: 0 }).catch(() => {});
  });
}
