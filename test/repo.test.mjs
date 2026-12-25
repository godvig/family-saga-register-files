import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const git = (...args) => execFileSync('git', args, { cwd: fileURLToPath(new URL('../', import.meta.url)), encoding: 'utf8' });

test('the registers and the site are not for git', () => {
  for (const f of ['data/births.zip', 'data/births/x.csv', 'site/1/x/name/births-father/1.gz', 'site.building/1/x.gz']) assert.equal(git('check-ignore', f).trim(), f);
});
test('and nothing like them is in it', () => {
  assert.deepEqual(git('ls-files').split('\n').filter((f) => /\.(csv|zip|gz|tsv|txt)$/i.test(f) && f !== 'static/robots.txt'), []);
});
