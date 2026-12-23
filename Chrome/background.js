// background.js (Chrome, MV3 service worker). `components/shared.js` is prepended at build time.

// Tabs with an open preview, mapped to { host: hostname of the page hosting it, speculative: still hidden, loading during a hold }. Kept in session storage because the service
// worker can be stopped while a preview is open.
const previewingTabs = new Map();

const FRAME_RESPONSE_HEADERS = [
  { header: 'x-frame-options', operation: 'remove' },
  {
    header: 'content-security-policy',
    operation: 'set',
    value: 'sandbox allow-scripts allow-same-origin allow-forms allow-modals allow-presentation allow-popups;'
  },
  { header: 'x-content-type-options', operation: 'remove' },
  { header: 'cross-origin-opener-policy', operation: 'remove' },
  { header: 'cross-origin-embedder-policy', operation: 'remove' },
  { header: 'cross-origin-resource-policy', operation: 'remove' },
];
// Meant to let cookies set inside the cross-site preview survive, by making them SameSite=None. It does not work in Chrome: "append"
// adds a Set-Cookie line of its own, which Chrome drops as empty, and no other cookie changes (tests/e2e/cookies.test.mjs). Sent only
// for a preview the user has seen.
const COOKIE_DOWNGRADE = { header: 'set-cookie', operation: 'append', value: '; SameSite=None; Secure' };

function responseHeaders(speculative) {
  return speculative ? FRAME_RESPONSE_HEADERS : [...FRAME_RESPONSE_HEADERS, COOKIE_DOWNGRADE];
}

// Fetch metadata that says "top-level navigation", so servers that refuse to be framed serve the page.
const FRAME_REQUEST_HEADERS = [
  { header: 'sec-fetch-dest', operation: 'set', value: 'document' },
  { header: 'sec-fetch-mode', operation: 'set', value: 'navigate' },
  { header: 'sec-fetch-site', operation: 'set', value: 'none' }
];

const SUBRESOURCE_TYPES = ['xmlhttprequest', 'script', 'stylesheet', 'image', 'font'];

// '' when there is no domain to exclude by: a file: page, or an IPv6 literal, which DNR rejects as a domain (and one rejected rule
// fails the whole update, for every tab).
function hostnameOf(url) {
  try {
    const { hostname } = new URL(url);
    return hostname.startsWith('[') ? '' : hostname;
  } catch {
    return '';
  }
}

/**
 * The rules for one previewing tab. The frame rules cannot tell the preview frame from the host page's other frames (DNR has no frame
 * condition), so they cover every sub_frame in the tab while the preview is open. Subresource rewriting is what the previewed page's
 * own requests need; it excludes requests the host page itself starts, and is left out entirely when the host has no domain to exclude.
 */
function rulesForTab(tabId, { host, speculative }) {
  const headers = responseHeaders(speculative);
  const rules = [
    { action: { type: 'modifyHeaders', responseHeaders: headers }, condition: { resourceTypes: ['sub_frame'], tabIds: [tabId] } },
    { action: { type: 'modifyHeaders', requestHeaders: FRAME_REQUEST_HEADERS }, condition: { resourceTypes: ['sub_frame'], tabIds: [tabId] } }
  ];
  if (host) {
    rules.push({
      action: { type: 'modifyHeaders', responseHeaders: headers },
      condition: { resourceTypes: SUBRESOURCE_TYPES, tabIds: [tabId], excludedInitiatorDomains: [host] }
    });
  }
  return rules;
}

function buildRules() {
  const rules = [...previewingTabs].flatMap(([tabId, preview]) => rulesForTab(tabId, preview));
  return rules.map((rule, i) => ({ id: i + 1, priority: 1, ...rule }));
}

let ruleUpdateQueue = Promise.resolve();

// Resolves to whether this rebuild was installed. Rule updates are asynchronous; chaining them keeps a slow update from landing
// after a newer one. The extension owns every session rule, so each rebuild removes whatever is installed: session rules outlive a
// service-worker restart, in-memory bookkeeping does not.
function syncRules() {
  ruleUpdateQueue = ruleUpdateQueue.then(async () => {
    const addRules = buildRules();
    const removeRuleIds = (await chrome.declarativeNetRequest.getSessionRules()).map((r) => r.id);
    const change = addRules.length ? { removeRuleIds, addRules } : { removeRuleIds };
    await chrome.declarativeNetRequest.updateSessionRules(change);
    log(`[BACKGROUND] Header rules now cover tabs: ${[...previewingTabs.keys()].join(', ') || 'none'}`);
    return true;
  }).catch((error) => {
    log(`[BACKGROUND] Rule update failed: ${error}`, 'error');
    return false;
  });
  return ruleUpdateQueue;
}

function persistPreviewingTabs() {
  chrome.storage.session.set({ previewingTabs: [...previewingTabs] });
}

function startPreview(tabId, hostUrl, speculative, documentId) {
  previewingTabs.set(tabId, { host: hostnameOf(hostUrl), speculative: Boolean(speculative), documentId });
  persistPreviewingTabs();
  return syncRules();
}

function stopPreview(tabId) {
  if (!previewingTabs.delete(tabId)) return;
  persistPreviewingTabs();
  syncRules();
}

// Messages from the previewed document that the background passes on to the page hosting the preview: the two cannot talk directly.
const RELAYED = new Set([message.iFrameHasFocus, message.updatePreviewUrl, message.frameLocation, message.closePreviewFromIframe]);

// Only a sub-frame of a tab with a preview is relayed, only the known fields, and only to the tab's top frame.
function relayToPage(tabId, request) {
  if (!previewingTabs.has(tabId)) return;
  const relayed = { action: request.action, token: String(request.token || '') };
  if (typeof request.url === 'string') relayed.url = request.url;
  if (typeof request.kind === 'string') relayed.kind = request.kind;
  chrome.tabs.sendMessage(tabId, relayed, { frameId: 0 }).catch(() => {});
}

// The worker may have been woken by the very event that ends a preview, so every handler that reads previewingTabs waits for the
// restore first; otherwise the event finds an empty map and the restore puts the tab back afterwards.
const restored = new Promise((resolve) => {
  chrome.storage.session.get('previewingTabs', (result) => {
    for (const [tabId, preview] of result?.previewingTabs || []) {
      if (preview && typeof preview === 'object') previewingTabs.set(tabId, preview);
    }
    // Self-healing start: installed rules are rebuilt from what was restored, so rules nothing accounts for go at once.
    syncRules();
    resolve();
  });
});
const afterRestore = (fn) => (...args) => { restored.then(() => fn(...args)); };

// A "Preview link" item in the link context menu: a trigger that works where a page swallows mouse events, and one that can be
// found without reading the manual. Not every browser has context menus (Android).
const MENU_ID = 'preview-link';

function installContextMenu() {
  if (!chrome.contextMenus) return;
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: MENU_ID, title: 'Preview link', contexts: ['link'] });
  });
}

chrome.contextMenus?.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== MENU_ID || !tab?.id || !isWebUrl(info.linkUrl)) return;
  chrome.tabs.sendMessage(tab.id, { action: message.previewLink, url: info.linkUrl }, { frameId: 0 }).catch(() => {});
});

chrome.runtime.onInstalled.addListener(afterRestore(() => {
  previewingTabs.clear();
  persistPreviewingTabs();
  syncRules();
  installContextMenu();
}));

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (!sender.tab) return;
  const tabId = sender.tab.id;
  const fromPage = sender.frameId === 0;
  if (request.action === message.prepareToPreview && fromPage) {
    afterRestore(() => {
      const installed = startPreview(tabId, sender.url || sender.tab.url, request.speculative, sender.documentId);
      // Answered only once the rules are installed: the page creates the frame on this answer, and a frame that asks for its page
      // before the rules exist is refused by the page's own framing headers.
      installed.then((ready) => sendResponse({ ready }));
    })();
    return true; // answered asynchronously
  }
  if (request.action === message.clearPreview && fromPage) {
    afterRestore(stopPreview)(tabId);
    return;
  }
  if (RELAYED.has(request.action) && !fromPage) afterRestore(relayToPage)(tabId, request);
});

/**
 * A URL change is either a real navigation (the page hosting the preview is gone) or the page rewriting its own URL (pushState, hash),
 * which tabs.onUpdated reports the same way. Asking the document that opened the preview tells them apart: a gone document cannot
 * answer. Anything but a live "yes" ends the preview: fail closed.
 */
function checkPreviewSurvives(tabId) {
  const preview = previewingTabs.get(tabId);
  if (!preview) return;
  if (!preview.documentId) {
    stopPreview(tabId);
    return;
  }
  chrome.tabs.sendMessage(tabId, { action: message.isPreviewAlive }, { documentId: preview.documentId })
    .then((reply) => { if (!reply?.alive) stopPreview(tabId); })
    .catch(() => stopPreview(tabId));
}

// A preview never survives its tab navigating away or closing.
chrome.tabs.onUpdated.addListener(afterRestore((tabId, changeInfo) => {
  if (changeInfo.url) checkPreviewSurvives(tabId);
}));
chrome.tabs.onRemoved.addListener(afterRestore((tabId) => stopPreview(tabId)));
