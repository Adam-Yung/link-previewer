import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadScripts } from '../helpers/sandbox.mjs';

const listeners = { addEventListener: () => {}, removeEventListener: () => {} };
const window = { ...listeners, location: { href: 'https://host.test/list?page=1#top', hostname: 'host.test' } };
const { speculationDelay, linkFromEvent } = loadScripts(
  ['Common/components/shared.js', 'Common/components/global.js', 'Common/content.js'],
  ['speculationDelay', 'linkFromEvent'], { document: listeners, window });

test('loading starts 250 ms before the hold ends, never before 300 ms into the press', () => {
  assert.equal(speculationDelay(500), 300);
  assert.equal(speculationDelay(1000), 750);
  assert.equal(speculationDelay(400), 300);
});

test('no head start when the hold is too short for one', () => {
  assert.equal(speculationDelay(399), null);
  assert.equal(speculationDelay(100), null);
});

function anchor(href, attributes = {}) {
  return {
    localName: 'a', href, baseURI: 'https://host.test/list',
    hasAttribute: (name) => name === 'href' || name in attributes,
  };
}
const eventOn = (...path) => ({ composedPath: () => path, target: path[0] });
// Objects made inside the sandbox have its prototypes; copy before comparing.
const found = (e) => { const link = linkFromEvent(e); return link && { ...link }; };

test('a web link is previewable, also from an element inside it and through a shadow root', () => {
  const link = anchor('https://target.test/page');
  assert.deepEqual(found(eventOn({ localName: 'span' }, link, { localName: 'body' })), { href: 'https://target.test/page' });
});

test('an SVG link resolves against the document', () => {
  const link = anchor({ baseVal: '/chart/details' });
  assert.deepEqual(found(eventOn(link)), { href: 'https://host.test/chart/details' });
});

test('downloads, non-web schemes and jumps within the page are left to the browser', () => {
  assert.equal(linkFromEvent(eventOn(anchor('https://target.test/file.zip', { download: '' }))), null);
  for (const href of ['javascript:void(0)', 'mailto:someone@example.test', 'tel:+15550100', 'data:text/html,hi', 'blob:https://host.test/1',
    'file:///etc/hosts', 'chrome-extension://abc/page.html']) {
    assert.equal(linkFromEvent(eventOn(anchor(href))), null, href);
  }
  assert.equal(linkFromEvent(eventOn(anchor('https://host.test/list?page=1#comments'))), null, 'same page, other fragment');
  assert.equal(linkFromEvent(eventOn(anchor('https://host.test/list?page=1#'))), null, 'href="#" button');
  assert.deepEqual(found(eventOn(anchor('https://host.test/list?page=2#comments'))), { href: 'https://host.test/list?page=2#comments' });
});

test('no link, no preview', () => {
  assert.equal(linkFromEvent(eventOn({ localName: 'div' }, { localName: 'body' })), null);
});
