// TEMPORARY diagnostic: print the first-frame bundle this environment builds,
// so the PR's test log shows what differs from the committed one. Removed
// before the PR is merged.
import { test } from 'node:test';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { bundleFirst } from '../scripts/bundle-first.mjs';

test('CI bundle diagnostic', async () => {
  const built = await bundleFirst();
  const committed = readFileSync(new URL('../public/js/sheets/first.js', import.meta.url), 'utf8');
  const version = JSON.parse(readFileSync(new URL('../node_modules/esbuild/package.json', import.meta.url), 'utf8')).version;
  const sha = (s) => createHash('sha256').update(s).digest('hex').slice(0, 16);
  let i = 0;
  while (i < built.length && i < committed.length && built[i] === committed[i]) i++;
  console.error(`CI-DIAG node=${process.version} esbuild=${version} built=${sha(built)}/${built.length} committed=${sha(committed)}/${committed.length} firstDiff=${i}`);
  if (built !== committed) console.error(`CI-DIAG-B64 ${Buffer.from(built).toString('base64')}`);
});
