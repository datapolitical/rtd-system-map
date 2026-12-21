// #1025: the deploy build must plan the ground's place names before it cuts
// tiles, or public/data/basenames.json is never made and every planned place
// stands at its centre on the live map (scripts/tiles.mjs bakes the plan into
// the ground tiles only when the file exists).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const pkg = JSON.parse(read('package.json'));
const steps = (name) => (pkg.scripts[name] ?? '').split('&&').map((s) => s.trim());

test('the deploy workflow builds with build:data', () => {
  // The chain below is only the deploy build while deploy.yml runs this script.
  assert.match(read('.github/workflows/deploy.yml'), /run: npm run build:data\b/);
});

test('every build that cuts tiles plans the place names first', () => {
  for (const name of ['build:data', 'build:sheets']) {
    const list = steps(name);
    const plan = list.indexOf('node scripts/basenames.mjs');
    const tiles = list.indexOf('node scripts/tiles.mjs');
    assert.ok(plan >= 0, `${name} never runs scripts/basenames.mjs`);
    assert.ok(tiles >= 0, `${name} no longer runs scripts/tiles.mjs`);
    assert.ok(plan < tiles, `${name} cuts tiles before planning place names, so the plan is not baked`);
  }
});
