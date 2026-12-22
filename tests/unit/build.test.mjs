import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { ROOT } from '../helpers/sandbox.mjs';

// The build runs in a scratch copy so it can never touch the working tree's out/ or anything else.
const work = mkdtempSync(join(tmpdir(), 'lp-build-'));
for (const dir of ['tools', 'Common', 'Chrome', 'Firefox']) cpSync(join(ROOT, dir), join(work, dir), { recursive: true });
cpSync(join(ROOT, 'package.json'), join(work, 'package.json'));
after(() => rmSync(work, { recursive: true, force: true }));

const build = (target) => execFileSync(join(work, 'tools/build.sh'), [target], { cwd: work, stdio: 'ignore' });
const version = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version;

function jsFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? jsFiles(join(dir, e.name)) : e.name.endsWith('.js') ? [join(dir, e.name)] : []);
}

test('clean removes only build output, never zips elsewhere in the tree', () => {
  mkdirSync(join(work, 'keep'), { recursive: true });
  writeFileSync(join(work, 'keep/archive.zip'), 'not ours');
  build('chrome');
  assert.ok(existsSync(join(work, 'keep/archive.zip')));
});

test('chrome build stamps the version and prepends the shared message names to background.js', () => {
  build('chrome');
  const manifest = JSON.parse(readFileSync(join(work, 'out/dist/manifest.json'), 'utf8'));
  assert.equal(manifest.version, version);
  assert.equal(manifest.manifest_version, 3);
  const background = readFileSync(join(work, 'out/dist/background.js'), 'utf8');
  assert.ok(background.indexOf('const message = {') >= 0 && background.indexOf('const message = {') < background.indexOf('previewingTabs'));
  assert.ok(existsSync(join(work, `out/link-previewer-chrome-v${version}.zip`)));
});

test('firefox build has no chrome.* API calls left', () => {
  build('firefox');
  const manifest = JSON.parse(readFileSync(join(work, 'out/dist/manifest.json'), 'utf8'));
  assert.equal(manifest.manifest_version, 2);
  for (const file of jsFiles(join(work, 'out/dist'))) {
    assert.doesNotMatch(readFileSync(file, 'utf8'), /\bchrome\.(runtime|storage|tabs|declarativeNetRequest)\b/, file);
  }
});

// AMO refuses to sign versions that lack the data collection declaration; the extension sends nothing anywhere, so it declares none.
test('firefox build declares that it collects no data', () => {
  build('firefox');
  const manifest = JSON.parse(readFileSync(join(work, 'out/dist/manifest.json'), 'utf8'));
  assert.deepEqual(manifest.browser_specific_settings.gecko.data_collection_permissions, { required: ['none'] });
});

// The stylesheet reaches pages only as a constant applied inside the extension's shadow root: no CSS injected into pages, and no
// web-accessible file a page could probe to detect the extension.
for (const target of ['chrome', 'firefox']) {
  test(`${target} build ships the stylesheet as a script constant and exposes nothing to pages`, () => {
    build(target);
    const dist = join(work, 'out/dist');
    const manifest = JSON.parse(readFileSync(join(dist, 'manifest.json'), 'utf8'));
    assert.equal(manifest.web_accessible_resources, undefined);
    assert.ok(manifest.content_scripts.every((entry) => entry.css === undefined));
    assert.ok(!existsSync(join(dist, 'preview_style.css')));
    const context = {};
    new Function('out', `${readFileSync(join(dist, 'components/style.js'), 'utf8')}; out.css = PREVIEW_CSS;`)(context);
    assert.equal(context.css, readFileSync(join(ROOT, 'Common/preview_style.css'), 'utf8'));
    for (const entry of manifest.content_scripts) {
      for (const file of entry.js) assert.ok(existsSync(join(dist, file)), `${file} listed in the manifest but not built`);
    }
  });
}

test('shared.js is the first content script, so every other script can use it while loading', () => {
  for (const name of ['Chrome', 'Firefox']) {
    const manifest = JSON.parse(readFileSync(join(ROOT, name, 'manifest.json'), 'utf8'));
    assert.equal(manifest.content_scripts[0].js[0], 'components/shared.js', name);
    assert.ok(manifest.content_scripts.every((entry) => entry.run_at === 'document_start'), name);
  }
});

test('the firefox build declares Android support', () => {
  build('firefox');
  const manifest = JSON.parse(readFileSync(join(work, 'out/dist/manifest.json'), 'utf8'));
  assert.deepEqual(manifest.browser_specific_settings.gecko_android, {});
});
