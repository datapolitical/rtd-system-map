// #1131 before/after: bytes before ready, stage times and request counts, from
// measure.mjs runs. The shader warm-up's programs.json is fetched in a blob
// worker the page's CDP session does not see, so it is counted from the
// worker's own start/end times (window.warmed) against ready; its transfer is
// the dev server's brotli body (PROGRAMS_BYTES, measured with curl).
//
//   before-*  HEAD (b4cc4b6)
//   after-*   the branch: loadlog, startup.js, the css duplicate and the shader
//             warm-up all moved after ready
//   ab-early-* / ab-late-*  the interleaved 5-pair A/B of the warm-up's start
import { readFileSync } from 'node:fs';

const PROGRAMS_BYTES = 7291; // /data/programs.json, brotli, as the dev server sends it
const CASES = [
  ['typical light', 'before-typical-light.json', 'after-typical-light.json'],
  ['typical dark', 'before-typical-dark.json', 'after-typical-dark.json'],
  ['fast4g light', 'before-fast4g-light.json', 'after-fast4g-light.json'],
  ['fast4g dark', 'before-fast4g-dark.json', 'after-fast4g-dark.json'],
];
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2); };
const runs = (file) => JSON.parse(readFileSync(new URL(file, import.meta.url))).runs;
const mapMade = (r) => r.marks.find((m) => m[0] === 'rtd:map-made')?.[1] ?? null;
const warmStart = (r) => { const m = /(\d+)–(\d+)/.exec(r.shaderWarm ?? ''); return m ? Number(m[1]) : null; };
const workerBytes = (r) => { const s = warmStart(r); return s != null && s < r.ready ? PROGRAMS_BYTES : 0; };
const cssRequests = (r) => r.requests.filter((q) => /maplibre-gl\.css/.test(q.url)).length;
const kb = (n) => Math.round(n / 102.4) / 10;

console.log('| case | ready before | ready after | map-made→ready before | after | page bytes before | after | worker before | after | total before | total after | requests before | after | css |');
console.log('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
for (const [name, b, a] of CASES) {
  const B = runs(b), A = runs(a);
  const total = (rs) => median(rs.map((r) => r.bytes.total + workerBytes(r)));
  console.log(`| ${name} | ${median(B.map((r) => r.ready))} | ${median(A.map((r) => r.ready))} | ${median(B.map((r) => r.ready - mapMade(r)))} | ${median(A.map((r) => r.ready - mapMade(r)))} | ${kb(median(B.map((r) => r.bytes.total)))} KB | ${kb(median(A.map((r) => r.bytes.total)))} KB | ${median(B.map(workerBytes))} B | ${median(A.map(workerBytes))} B | ${kb(total(B))} KB | ${kb(total(A))} KB | ${median(B.map((r) => r.beforeReady))} | ${median(A.map((r) => r.beforeReady))} | ${[...new Set(B.map(cssRequests))]}→${[...new Set(A.map(cssRequests))]} |`);
}
for (const [label, files] of [
  ['before (HEAD)', CASES.map(([, b]) => b)],
  ['after (branch)', CASES.map(([, , a]) => a)],
]) {
  const rs = files.flatMap(runs);
  console.log(`\n${label}: ${rs.length} runs; ready median ${median(rs.map((r) => r.ready))} ms, map-made→ready ${median(rs.map((r) => r.ready - mapMade(r)))} ms, page bytes ${kb(median(rs.map((r) => r.bytes.total)))} KB, worker bytes ${median(rs.map(workerBytes))} B, total ${kb(median(rs.map((r) => r.bytes.total + workerBytes(r))))} KB`);
}

const stages = (file) => runs(file).map((r) => r.ready - mapMade(r));
const early = [1, 2, 3, 4, 5].flatMap((i) => stages(`ab-early-${i}.json`));
const late = [1, 2, 3, 4, 5].flatMap((i) => stages(`ab-late-${i}.json`));
console.log(`\nwarm-up A/B (typical light, interleaved): early stage median ${median(early)} ms, late ${median(late)} ms; per-pair late-early ${late.map((x, i) => x - early[i]).join(', ')}`);
