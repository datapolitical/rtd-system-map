// #1209: does the search box find every rail station, bus route and Park-n-Ride?
//
// Runs every target from the built data through its exact name, lowercase, a
// common short form and one typo, and counts how often the first row shown is
// the right thing (matrix.mjs says what right means). Its exit code is about
// the names a rider types normally: any miss for an exact, lowercase or short
// form fails it; typos are reported, not failed, because the matcher only
// forgives a slip in words of four or more letters.
//
// Run after `npm run build:data` (or with the built data on disk):
//   node qa/search-check/check.mjs [--json]

import { loadWorld, targetsOf, runMatrix, causeOf } from './matrix.mjs';

const world = loadWorld();
const { index, directory, facilities } = world;
if (!directory.stations?.length || !directory.routes?.length || !facilities) {
  console.error('No built data in public/data: run `npm run build:data` first.');
  process.exit(1);
}
const targets = targetsOf(world);
const { counts, misses } = runMatrix(index, targets);
const json = process.argv.includes('--json');

const groups = {
  stations: targets.filter((t) => t.kind === 'station').length,
  'bus routes': targets.filter((t) => t.kind === 'route').length,
  'Park-n-Rides': targets.filter((t) => t.kind === 'place').length,
};
const rows = Object.entries(counts).sort(([a], [b]) => a.localeCompare(b));
const hard = misses.filter((m) => !m.variant.startsWith('typo'));

if (json) {
  console.log(JSON.stringify({ groups, counts, misses, causes: [...new Set(misses.map(causeOf))] }, null, 2));
} else {
  console.log(`# Search check: ${Object.entries(groups).map(([k, n]) => `${n} ${k}`).join(', ')}`);
  console.log('');
  console.log('| query | first result right |');
  console.log('| --- | --- |');
  for (const [key, c] of rows) console.log(`| ${key} | ${c.right} / ${c.all} |`);
  console.log('');
  console.log(`misses: ${misses.length} (${hard.length} outside typos)`);
  for (const m of misses) console.log(`- ${m.kind} ${JSON.stringify(m.name)} · ${m.variant} · ${JSON.stringify(m.query)} → ${m.first} · ${causeOf(m)}`);
}
if (hard.length) process.exitCode = 1;
