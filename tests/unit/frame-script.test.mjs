import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadScripts } from '../helpers/sandbox.mjs';

// The script as it loads in a frame that is not a preview: it must do nothing there.
function load(name, isTop = false, isNested = false) {
  const added = [];
  const window = { name, location: { href: 'https://target.test/article?id=1' }, history: { length: 1 },
    addEventListener: (type) => added.push(type) };
  window.self = window;
  window.top = isTop ? window : {};
  window.parent = isNested ? {} : window.top;
  const document = { addEventListener: (type) => added.push(type) };
  const env = loadScripts(['Common/components/shared.js', 'Common/content_iframe.js'],
    ['previewFrameToken', 'linkToOpenInPreview', 'FRAME_NAME_PREFIX'], { window, document });
  return { ...env, added };
}

test('an ordinary frame is left alone: no listeners, no messages', () => {
  const env = load('some-widget');
  assert.equal(env.previewFrameToken(), null);
  assert.deepEqual(env.added, []);
  assert.deepEqual(env.api.calls.runtimeSendMessage, []);
});

test('a top-level page is never a preview frame, whatever its window is called', () => {
  const env = load('link-previewer-frame:abc.1', true);
  assert.equal(env.previewFrameToken(), null);
  assert.deepEqual(env.added, []);
});

test('a frame nested in the previewed page cannot pose as the preview by copying its name', () => {
  const env = load('link-previewer-frame:abc.1', false, true);
  assert.equal(env.previewFrameToken(), null);
  assert.deepEqual(env.api.calls.runtimeSendMessage, []);
});

test('the preview frame reports its location at once, with the token from its name', () => {
  const env = load('link-previewer-frame:abc.1');
  assert.equal(env.previewFrameToken(), 'abc.1');
  assert.deepEqual({ ...env.api.calls.runtimeSendMessage[0] },
    { action: 'frameLocation', token: 'abc.1', kind: 'load', url: 'https://target.test/article?id=1' });
});

const click = (href, extra = {}, attributes = {}) => ({
  button: 0, defaultPrevented: false, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false,
  composedPath: () => [{ localName: 'a', href, hasAttribute: (n) => n === 'href' || n in attributes }], ...extra,
});

test('a plain click on a link to another page is taken over by the preview', () => {
  const { linkToOpenInPreview } = load('x');
  assert.equal(linkToOpenInPreview(click('https://target.test/next')), 'https://target.test/next');
});

test('clicks the page handled itself, modifier clicks, downloads and in-page jumps are not', () => {
  const { linkToOpenInPreview } = load('x');
  assert.equal(linkToOpenInPreview(click('https://target.test/next', { defaultPrevented: true })), null, 'in-page router');
  for (const key of ['ctrlKey', 'metaKey', 'shiftKey', 'altKey']) {
    assert.equal(linkToOpenInPreview(click('https://target.test/next', { [key]: true })), null, key);
  }
  assert.equal(linkToOpenInPreview(click('https://target.test/next', { button: 1 })), null);
  assert.equal(linkToOpenInPreview(click('https://target.test/file.zip', {}, { download: '' })), null);
  assert.equal(linkToOpenInPreview(click('https://target.test/article?id=1#section')), null);
  assert.equal(linkToOpenInPreview(click({ baseVal: '/next' })), null, 'an SVG link with no document to resolve against');
  assert.equal(linkToOpenInPreview(click('mailto:someone@example.test')), null);
});
