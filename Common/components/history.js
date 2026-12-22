// history.js: the preview's own back/forward list. Pure bookkeeping: no DOM, no navigation; ui.js renders what it returns.

const HISTORY_LIMIT = 50;

class HistoryManager {
  #entries;
  #index = 0;
  #onChange;

  /**
   * @param {string} initialUrl The first entry.
   * @param {() => void} [onChange] Called after any change, so the buttons and the address bar can follow.
   */
  constructor(initialUrl, onChange = () => {}) {
    this.#entries = [initialUrl];
    this.#onChange = onChange;
  }

  get current() { return this.#entries[this.#index]; }
  get canGoBack() { return this.#index > 0; }
  get canGoForward() { return this.#index < this.#entries.length - 1; }

  /** A new page after the current one; whatever lay ahead is dropped. Re-adding the current URL does nothing. */
  push(url) {
    if (url === this.current) return;
    this.#entries.length = this.#index + 1;
    this.#entries.push(url);
    if (this.#entries.length > HISTORY_LIMIT) this.#entries.shift();
    this.#index = this.#entries.length - 1;
    this.#onChange();
  }

  /** The current page turned out to live at another URL (a redirect, history.replaceState). */
  replace(url) {
    if (url === this.current) return;
    this.#entries[this.#index] = url;
    this.#onChange();
  }

  /** Steps back and returns the URL to show, or null at the start. */
  back() {
    if (!this.canGoBack) return null;
    this.#index--;
    this.#onChange();
    return this.current;
  }

  /** Steps forward and returns the URL to show, or null at the end. */
  forward() {
    if (!this.canGoForward) return null;
    this.#index++;
    this.#onChange();
    return this.current;
  }
}
