// #1164: which control boxes moved between the before and after captures.
// Reads the measure-<size>-<theme>.json files the capture script writes.
//   node qa/small-landscape/compare.mjs
import { readdirSync, readFileSync } from 'node:fs';

const read = (dir) => {
  const pages = new Map();
  for (const name of readdirSync(dir)) {
    const m = /^measure-(.+)\.json$/.exec(name);
    if (m) pages.set(m[1], JSON.parse(readFileSync(`${dir}/${name}`, 'utf8')));
  }
  return pages;
};
const before = read('qa/small-landscape/before');
const after = read('qa/small-landscape/after');
const keys = ['x', 'y', 'w', 'h'];
let changed = 0, baselineChanged = [];
for (const [page, b] of before) {
  const a = after.get(page);
  if (!a) { console.log(`${page}: no after capture`); continue; }
  for (const state of Object.keys(b.states)) {
    if (!a.states[state]) { console.log(`${page} ${state}: no after capture`); continue; }
    const bs = b.states[state].items, as = a.states[state].items;
    for (const id of new Set([...Object.keys(bs), ...Object.keys(as)])) {
      const one = bs[id], two = as[id];
      const diff = !one || !two ? ['presence'] : keys.filter((k) => Math.abs(one[k] - two[k]) > 0.05);
      if (!diff.length) continue;
      changed++;
      const line = `${page} ${state} ${id}: ${diff.join(',')} ${one ? `[${keys.map((k) => one[k]).join(' ')}]` : '-'} -> ${two ? `[${keys.map((k) => two[k]).join(' ')}]` : '-'}`;
      console.log(line);
      // A size-only change (the card's height from its content, a mode button's
      // width from its words) keeps its anchored corner; that is not a layout move.
      const same = (k) => one && two && Math.abs(one[k] - two[k]) <= 0.05;
      const contentOnly = same('x') && (same('bottom') || same('y'));
      if (page.startsWith('390x844') && state !== 'go' && !contentOnly) baselineChanged.push(line);
    }
  }
}
console.log(`\n${changed} boxes changed; ${baselineChanged.length} of them on the 390x844 baseline outside Go`);
if (baselineChanged.length) process.exitCode = 1;
