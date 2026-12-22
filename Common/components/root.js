// root.js: the one element the extension adds to a page. Everything it draws (preview window, backdrop, warnings) lives in this
// element's shadow root, styled by a stylesheet that exists only there: no CSS is injected into the page itself.

const HOST_ID = 'link-preview-host';

let uiRoot = null;
let sharedSheet = null;

/**
 * PREVIEW_CSS is generated from preview_style.css by the build (components/style.js). A constructed stylesheet is not subject to the
 * page's Content-Security-Policy and applies synchronously, so the window never shows unstyled; where the browser refuses one from a
 * content script, a <style> element inside the shadow root carries the same text.
 */
function attachStyles(shadow) {
  try {
    sharedSheet ??= new CSSStyleSheet();
    if (!sharedSheet.cssRules.length) sharedSheet.replaceSync(PREVIEW_CSS);
    shadow.adoptedStyleSheets = [sharedSheet];
    if (shadow.adoptedStyleSheets.length === 1) return;
  } catch {
    sharedSheet = null;
  }
  const style = document.createElement('style');
  style.textContent = PREVIEW_CSS;
  shadow.appendChild(style);
}

/**
 * The shadow root to draw into, created on first use. On <html> rather than <body>: it survives pages that replace their body, and a
 * transform or filter on the body cannot capture its fixed positioning.
 */
function acquireUiRoot() {
  if (uiRoot?.host.isConnected) return uiRoot.shadow;
  const host = document.createElement('div');
  host.id = HOST_ID;
  const shadow = host.attachShadow({ mode: 'open' });
  attachStyles(shadow);
  document.documentElement.appendChild(host);
  uiRoot = { host, shadow };
  return shadow;
}

function uiHost() {
  return uiRoot?.host.isConnected ? uiRoot.host : null;
}

/**
 * Removes the host element once nothing is drawn in it.
 */
function releaseUiRoot() {
  if (!uiRoot) return;
  if (uiRoot.shadow.querySelector('#link-preview-container, .link-preview-warning-popup')) return;
  uiRoot.host.remove();
  uiRoot = null;
}
