// popups.js: the two small dialogs (insecure link, extension context lost). Drawn in the shared shadow root, above an open preview.

/**
 * @param {object} options
 * @param {string} options.id Element id of the dialog.
 * @param {string} options.icon One of the constant icons from svg.js.
 * @param {string} options.title
 * @param {string} options.text
 * @param {Array<{label: string, primary?: boolean, onClick?: () => void}>} options.buttons
 */
function createWarningPopup({ id, icon, title, text, buttons }) {
  const shadow = acquireUiRoot();
  if (shadow.getElementById(id)) return;

  const overlay = document.createElement('div');
  overlay.className = 'link-preview-warning-overlay';

  const popup = document.createElement('div');
  popup.id = id;
  popup.className = `link-preview-warning-popup ${resolveTheme(settings.theme)}`;
  popup.setAttribute('role', 'alertdialog');
  popup.setAttribute('aria-modal', 'true');
  popup.setAttribute('aria-label', title);

  const header = document.createElement('div');
  header.className = 'popup-header';
  header.innerHTML = icon; // constant markup from svg.js
  const heading = document.createElement('h3');
  heading.textContent = title;
  header.appendChild(heading);
  const body = document.createElement('p');
  body.textContent = text;
  const row = document.createElement('div');
  row.className = 'link-preview-popup-buttons';
  popup.append(header, body, row);

  const close = () => {
    overlay.remove();
    popup.remove();
    document.removeEventListener('keydown', onKey, true);
    releaseUiRoot();
  };
  const onKey = (e) => {
    if (!isCloseKey(e, settings.closeKey) && e.key !== 'Escape') return;
    e.stopPropagation(); // the same key must not also close the preview underneath
    close();
  };

  for (const { label, primary, onClick } of buttons) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    if (primary) button.className = 'primary';
    button.addEventListener('click', () => {
      close();
      onClick?.();
    });
    row.appendChild(button);
  }

  overlay.addEventListener('click', close);
  document.addEventListener('keydown', onKey, true);
  shadow.append(overlay, popup);
  row.lastElementChild?.focus({ preventScroll: true });
}

function openInNewTab(url) {
  window.open(url, '_blank', 'noopener');
}

/**
 * Plain-HTTP pages are not previewed: the framing headers would have to be removed from an unencrypted response.
 */
function createHttpWarningPopup(url) {
  createWarningPopup({
    id: 'link-preview-http-warning',
    icon: warningIcon,
    title: 'Insecure Link',
    text: 'Previews are disabled for non-encrypted (HTTP) pages for your security.',
    buttons: [{ label: 'Cancel' }, { label: 'Open in New Tab', primary: true, onClick: () => openInNewTab(url) }]
  });
}

/**
 * The extension was updated or reloaded under this page; its scripts here can no longer reach it until the page reloads.
 */
function showContextExpiredPopup() {
  createWarningPopup({
    id: 'link-preview-context-warning',
    icon: expiredIcon,
    title: 'Context Expired',
    text: 'Link Previewer needs to be re-initialized. Please reload the page to continue using previews.',
    buttons: [{ label: 'Dismiss' }, { label: 'Reload Page', primary: true, onClick: () => window.location.reload() }]
  });
}
