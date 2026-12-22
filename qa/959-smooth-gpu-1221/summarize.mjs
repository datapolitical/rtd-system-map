// Aggregates the six qa/perf/interaction.mjs runs (3 per theme) into the
// per-gesture table qa/959-smooth-gpu-1221/REPORT.md quotes.
//   node qa/959-smooth-gpu-1221/summarize.mjs qa/959-smooth-gpu-1221/raw/*.json
import fs from 'node:fs';
import path from 'node:path';

const files = process.argv.slice(2);
if (!files.length) {
  console.error('usage: node qa/959-smooth-gpu-1221/summarize.mjs <result.json...>');
  process.exit(2);
}

const runs = files.map((f) => ({ file: path.basename(f), ...JSON.parse(fs.readFileSync(f, 'utf8')) }));
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0; };
const r1 = (n) => Math.round(n * 10) / 10;
const GESTURES = ['pan1', 'pan2', 'pan3', 'zoomIn', 'zoomOut'];

const by = new Map();
for (const run of runs) {
  for (const s of run.scenarios ?? []) {
    for (const g of GESTURES) {
      const x = s.gestures?.[g];
      if (!x) continue;
      const k = `${run.theme}\t${g}`;
      if (!by.has(k)) by.set(k, []);
      by.get(k).push({ ...x, scenario: `${s.mode} z${s.zoom}`, run: run.file });
    }
  }
}

const line = (theme, g) => {
  const xs = by.get(`${theme}\t${g}`) ?? [];
  const frames = xs.reduce((a, x) => a + x.frames, 0), over50 = xs.reduce((a, x) => a + x.over50, 0);
  const ours = xs.reduce((a, x) => a + x.longOurs, 0);
  const worst = xs.reduce((a, x) => (x.p95 > (a?.p95 ?? -1) ? x : a), null);
  return `| ${theme} | ${g} | ${xs.length} | ${r1(median(xs.map((x) => x.p50)))} | ${r1(median(xs.map((x) => x.p95)))} | ${r1(worst?.p95 ?? 0)} | ${over50}/${frames} (${frames ? Math.round((100 * over50) / frames) : 0}%) | ${r1(Math.max(0, ...xs.map((x) => x.max)))} | ${ours} | ${Math.max(0, ...xs.map((x) => x.longestOursMs))} |`;
};

console.log('| theme | gesture | samples | median p50 (ms) | median p95 (ms) | worst p95 (ms) | frames >50 ms | worst frame (ms) | long tasks ours | longest flagged task (ms) |');
console.log('|---|---|---:|---:|---:|---:|---:|---:|---:|---:|');
for (const theme of ['light', 'dark']) for (const g of GESTURES) console.log(line(theme, g));

console.log('\nSlowest frames from the long-animation-frame dump (ours only):');
for (const theme of ['light', 'dark']) for (const g of GESTURES) {
  const xs = (by.get(`${theme}\t${g}`) ?? []).flatMap((x) => (x.longDump ?? []).map((l) => ({ ...l, scenario: x.scenario, run: x.run })));
  const top = xs.sort((a, b) => (b.maxOursMs ?? b.ms) - (a.maxOursMs ?? a.ms)).slice(0, 2);
  for (const l of top) console.log(`- ${theme} ${g} (${l.scenario}, ${l.run}): task ${l.ms} ms at +${l.at} ms; largest overlapping frame ${l.maxOursMs} ms ours (${(l.maxByName ?? []).join('; ') || 'no first-party script'})`);
}

console.log('\nRefresh and entering Go:');
for (const run of runs) {
  for (const r of run.refresh ?? []) console.log(`- ${run.theme} ${r.mode} refresh (${run.file}): median ${r.medianMs} ms, p90 ${r.p90Ms} ms, max ${r.maxMs} ms, ${r.rendersPerUpdate} redraws`);
  for (const e of run.entering ?? []) console.log(`- ${run.theme} entering Go, location ${e.location} (${run.file}): ${e.cameraMoves} camera move(s)`);
}

console.log('\nFailures recorded by the check:');
for (const run of runs) for (const f of run.failures ?? []) console.log(`- ${run.theme} (${run.file}): ${f}`);
