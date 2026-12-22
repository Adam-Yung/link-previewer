// options.js: the settings page. Shown as the toolbar popup, and as a full page from the browser's add-on manager (the only way in on
// some Android browsers). Defaults come from shared.js, the same list the content scripts use.

const form = document.getElementById('settings-form');
const themeToggle = document.getElementById('theme-toggle');
const saveButton = document.getElementById('save-button');
const resetButton = document.getElementById('reset-button');
const siteEnableToggle = document.getElementById('site-enable-toggle');
const currentHostnameSpan = document.getElementById('current-hostname');
const closeKeyInput = document.getElementById('closeKey');
const sitesList = document.getElementById('disabled-sites-list');

const DIMENSION_PATTERN = /^\d+(\.\d+)?(px|%|vw|vh|vmin|vmax)?$/;
// Form field id -> stored setting, for the plain value fields.
const FIELDS = { duration: 'duration', modifier: 'modifier', width: 'userWidth', height: 'userHeight', userTop: 'userTop',
  userLeft: 'userLeft', loadingAnimation: 'loadingAnimation' };

let currentHostname = '';
// The stored choice: 'auto' until the user flips the theme switch.
let themeChoice = DEFAULT_SETTINGS.theme;

const field = (id) => document.getElementById(id);

/**
 * Applies a theme choice ('auto', 'light' or 'dark') to the settings page.
 */
function applyTheme(theme) {
  themeChoice = theme;
  const isDark = resolveTheme(theme) === 'dark';
  document.body.className = isDark ? 'dark-theme' : 'light-theme';
  document.documentElement.classList.toggle('dark-theme', isDark);
  themeToggle.checked = isDark;
}

function flash(button, className) {
  button.classList.add(className);
  setTimeout(() => button.classList.remove(className), 2000);
}

/**
 * Marks invalid fields and returns whether the form can be saved.
 */
function validate() {
  let valid = true;
  const mark = (input, ok) => {
    input.classList.toggle('input-error', !ok);
    valid &&= ok;
  };
  for (const id of ['width', 'height', 'userTop', 'userLeft']) mark(field(id), DIMENSION_PATTERN.test(field(id).value.trim()));
  const duration = parseInt(field('duration').value, 10);
  mark(field('duration'), duration >= 100 && duration <= 10000);
  return valid;
}

function showSettings(items) {
  for (const [id, key] of Object.entries(FIELDS)) field(id).value = items[key];
  field('touchLongPress').checked = Boolean(items.touchLongPress);
  closeKeyInput.textContent = items.closeKey;
  closeKeyInput.dataset.placeholder = items.closeKey;
  applyTheme(items.theme);
}

function readSettings() {
  const items = { theme: themeChoice, touchLongPress: field('touchLongPress').checked,
    closeKey: closeKeyInput.textContent || closeKeyInput.dataset.placeholder };
  for (const [id, key] of Object.entries(FIELDS)) items[key] = field(id).value.trim();
  // A bare number is pixels; CSS would ignore it without a unit.
  for (const key of ['userWidth', 'userHeight', 'userTop', 'userLeft']) {
    if (/^\d+(\.\d+)?$/.test(items[key])) items[key] += 'px';
  }
  items.duration = parseInt(items.duration, 10);
  return items;
}

function saveOptions(e) {
  e.preventDefault();
  if (saveButton.classList.contains('is-saved') || !validate()) return;
  chrome.storage.local.set(readSettings()).then(() => flash(saveButton, 'is-saved'),
    (error) => console.error('Error saving settings:', error));
}

/**
 * Puts every setting back to its default, saved at once. The list of disabled sites is not a setting of that kind and stays; this
 * site is switched back on.
 */
function resetSettings(e) {
  e.preventDefault();
  if (resetButton.classList.contains('is-reset')) return;
  const defaults = defaultSettings();
  delete defaults.disabledSites;
  showSettings(defaults);
  validate();
  chrome.storage.local.set(defaults);
  if (currentHostname) setSiteDisabled(currentHostname, false);
  flash(resetButton, 'is-reset');
}

function setSiteDisabled(hostname, disabled) {
  return chrome.storage.local.get({ disabledSites: [] }).then(({ disabledSites }) => {
    const sites = disabledSites.filter((site) => site !== hostname);
    if (disabled) sites.push(hostname);
    return chrome.storage.local.set({ disabledSites: sites });
  });
}

function showDisabledSites(sites) {
  sitesList.textContent = '';
  for (const site of [...sites].sort()) {
    const item = document.createElement('li');
    const name = document.createElement('span');
    name.textContent = site;
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'site-remove';
    remove.textContent = 'Enable';
    remove.setAttribute('aria-label', `Enable Link Previewer on ${site}`);
    remove.addEventListener('click', () => setSiteDisabled(site, false));
    item.append(name, remove);
    sitesList.appendChild(item);
  }
  document.getElementById('disabled-sites-count').textContent = sites.length ? `(${sites.length})` : '';
  document.getElementById('disabled-sites-empty').hidden = sites.length > 0;
  if (currentHostname) siteEnableToggle.checked = !sites.includes(currentHostname);
}

/**
 * The site switch is for the page the popup was opened on. Opened as a page of its own there is no such site, and it is hidden.
 */
async function findCurrentSite() {
  const ownTab = await chrome.tabs.getCurrent().catch(() => undefined);
  if (ownTab) document.documentElement.classList.add('is-page');
  const [tab] = ownTab ? [] : await chrome.tabs.query({ active: true, currentWindow: true }).catch(() => []);
  let url = null;
  try {
    url = new URL(tab?.url);
  } catch {
    // No tab, or a page whose address the extension is not told.
  }
  if (url && /^https?:$/.test(url.protocol)) {
    currentHostname = url.hostname;
    currentHostnameSpan.textContent = url.hostname;
  } else {
    document.querySelector('.site-toggle-container').hidden = true;
    document.querySelector('.separator').hidden = true;
  }
}

async function restoreOptions() {
  await findCurrentSite();
  const items = await chrome.storage.local.get(defaultSettings());
  showSettings(items);
  showDisabledSites(items.disabledSites);
}

document.addEventListener('DOMContentLoaded', restoreOptions);
form.addEventListener('submit', saveOptions);
resetButton.addEventListener('click', resetSettings);
themeToggle.addEventListener('change', (e) => applyTheme(e.target.checked ? 'dark' : 'light'));
siteEnableToggle.addEventListener('change', () => {
  if (currentHostname) setSiteDisabled(currentHostname, !siteEnableToggle.checked);
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.disabledSites) showDisabledSites(changes.disabledSites.newValue || []);
});

// --- Close key capture: focus the field, press a key ---
closeKeyInput.addEventListener('keydown', (e) => {
  e.preventDefault();
  closeKeyInput.textContent = e.key === ' ' ? 'Space' : e.key;
  closeKeyInput.blur();
});
closeKeyInput.addEventListener('focus', () => {
  closeKeyInput.dataset.placeholder = closeKeyInput.textContent;
  closeKeyInput.textContent = '';
});
closeKeyInput.addEventListener('blur', () => {
  if (!closeKeyInput.textContent) closeKeyInput.textContent = closeKeyInput.dataset.placeholder;
});
