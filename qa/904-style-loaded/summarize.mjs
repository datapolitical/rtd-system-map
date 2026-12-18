// Print the report's tables from the committed probe results (#904).
//   node qa/904-style-loaded/summarize.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const load = (name) => JSON.parse(fs.readFileSync(path.join(HERE, 'results', `${name}.json`), 'utf8'));
const num = (v, d = 1) => (v == null ? '–' : Number(v).toFixed(d));
const pct = (v) => (v == null ? '–' : `${Math.round(v * 100)}%`);

console.log('### Matrix (normal, 390x844, dsf 3, one run each)\n');
console.log('| engine / theme | sweep | unloaded | interval mean/p95 | render p95 | timer p95 | frames >50 ms | LoAF max |');
console.log('| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |');
for (const name of ['chromium-light-normal', 'chromium-dark-normal', 'webkit-light-normal', 'webkit-dark-normal']) {
  const j = load(name);
  for (const [sweep, s] of Object.entries(j.sweeps)) {
    console.log(`| ${j.browser} ${j.theme} | ${sweep} | ${pct(s.unloadedShare)} | ${num(s.intervalMs?.mean)}/${num(s.intervalMs?.p95)} ms | ${num(s.renderMs?.p95)} ms | ${num(s.timerDelayMs?.p95)} ms | ${s.longFrames?.over50 ?? 0} | ${s.loaf?.n ? `${num(s.loaf.maxMs)} ms` : '–'} |`);
  }
}

console.log('\n### Attribution (Chromium light; band 11.2→11.6, cross 11.8→12.2)\n');
console.log('| condition | sweep | unloaded | used managers | render p95 | placement mean | setData calls |');
console.log('| --- | --- | ---: | ---: | ---: | ---: | ---: |');
const conditions = [
  ['normal', 'fix-chromium-light-normal'],
  ['keep-out 400 ms', 'fix2-chromium-light-keepout400'],
  ['keep-out frozen', 'chromium-light-freeze-keepout'],
  ['warm once per target', 'fix2-chromium-light-warm-once'],
  ['warm once + keep-out 400', 'fix-chromium-light-warm-once-keepout400'],
  ['no speculative drawings', 'chromium-light-target-only'],
  ['no speculative + keep-out frozen', 'chromium-light-target-only-freeze'],
];
for (const [label, name] of conditions) {
  const j = load(name);
  for (const [sweep, s] of Object.entries(j.sweeps)) {
    console.log(`| ${label} | ${sweep} | ${pct(s.unloadedShare)} | ${num(s.usedManagers?.mean)} | ${num(s.renderMs?.p95)} ms | ${num(s.placementMs?.mean)} ms | ${s.setDataCalls ?? '–'} |`);
  }
}

console.log('\n### Frame split, band sweep, Chromium light\n');
console.log('| condition | render mean/p95 | style | update (tile managers) | placement | paint | visible symbol layers |');
console.log('| --- | ---: | ---: | ---: | ---: | ---: | ---: |');
for (const [label, name] of [['normal', 'sym-chromium-light-normal'], ['no speculative drawings', 'sym-chromium-light-target-only']]) {
  const s = load(name).sweeps.band;
  const m = (x) => `${num(x.mean)}/${num(x.p95)}`;
  console.log(`| ${label} | ${m(s.renderMs)} | ${m(s.styleMs)} | ${m(s.updateMs)} | ${m(s.placementMs)} | ${m(s.paintMs)} | ${num(s.visibleSymbols?.mean)} |`);
}

console.log('\n### Negative fix candidates (Chromium light, one run each)\n');
console.log('| variant | band unloaded | cross unloaded | band render p95 | cross render p95 |');
console.log('| --- | ---: | ---: | ---: | ---: |');
for (const [label, name] of [['warm-one', 'fix-chromium-light-warm-one'], ['cover-1', 'fix-chromium-light-cover-1'], ['no whole-drawing warm', 'fix-chromium-light-no-whole-warm']]) {
  const j = load(name);
  console.log(`| ${label} | ${pct(j.sweeps.band?.unloadedShare)} | ${pct(j.sweeps.cross?.unloadedShare)} | ${num(j.sweeps.band?.renderMs?.p95)} ms | ${num(j.sweeps.cross?.renderMs?.p95)} ms |`);
}
