// settings.js: keeps `settings` and `state.isCurrentSiteDisabled` in step with storage.

function refreshSiteDisabled() {
  state.isCurrentSiteDisabled = Array.isArray(settings.disabledSites) && settings.disabledSites.includes(window.location.hostname);
}

chrome.storage.local.get(defaultSettings()).then((stored) => {
  Object.assign(settings, stored);
  refreshSiteDisabled();
}).catch(() => {});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  for (const key of Object.keys(changes)) {
    // A removed key (storage cleared, Reset) falls back to its default.
    if (Object.hasOwn(settings, key)) settings[key] = changes[key].newValue ?? defaultSettings()[key];
  }
  refreshSiteDisabled();
});
