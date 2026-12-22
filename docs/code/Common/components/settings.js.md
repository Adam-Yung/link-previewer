# Common/components/settings.js

Loads the user's settings over the defaults and keeps them live: a change saved in the settings page reaches open pages through
`storage.onChanged` without a reload.

- Only keys that exist in `DEFAULT_SETTINGS` are copied, so stale keys from older versions are ignored.
- The site switch is by exact hostname (`www.example.com` and `example.com` are different entries).
- The content scripts run at `document_start`; until storage answers, the defaults apply. A press in those first milliseconds uses
  the default hold time.
