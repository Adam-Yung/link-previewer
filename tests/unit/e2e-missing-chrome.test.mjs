// The e2e suite on a machine without Chrome: each file must stop at once and say why, once. Runs a real e2e file in a child process.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');

test('an e2e file with no Chrome fails at once, with one message naming the missing path', () => {
  // NODE_TEST_CONTEXT would make the child report to this run instead of acting as its own `node --test`.
  const env = { ...process.env, LP_CHROME: '/nonexistent/chrome' };
  delete env.NODE_TEST_CONTEXT;
  const run = spawnSync(process.execPath, ['--test', '--test-timeout=60000', 'tests/e2e/preview.test.mjs'],
    { cwd: ROOT, env, encoding: 'utf8', timeout: 20000 });
  assert.equal(run.error, undefined, 'finished well before the test timeout');
  assert.equal(run.status, 1);
  const output = run.stdout + run.stderr;
  assert.equal(output.split('Chrome not found').length - 1, 1, output.slice(0, 2000));
  assert.match(output, /LP_CHROME=\/nonexistent\/chrome/);
});
