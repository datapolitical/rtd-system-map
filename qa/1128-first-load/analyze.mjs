// Summarise the #1128 first-visit runs into the report's tables.
//   node qa/1128-first-load/analyze.mjs qa/1128-first-load/raw-typical.json qa/1128-first-load/raw-fast4g.json qa/1128-first-load/raw-coverage.json
import { readFileSync } from 'node:fs';

const allArgs = process.argv.slice(2);
const pageArg = allArgs.find((a) => a.startsWith('--page='));
const files = allArgs.filter((a) => !a.startsWith('--'));
const runs = files.flatMap((f) => JSON.parse(readFileSync(f, 'utf8')).runs);
const median = (a) => { const s = a.filter((x) => x != null).sort((x, y) => x - y); return s.length ? s[Math.floor((s.length - 1) / 2)] : null; };
const spread = (a) => { const s = a.filter((x) => x != null).sort((x, y) => x - y); return s.length ? `${s[0]}-${s[s.length - 1]}` : ''; };
const kb = (b) => Math.round(b / 102.4) / 10;

// The stamped opening ranges (#poster data-ranges), read from the page itself.
const html = readFileSync(pageArg ? pageArg.slice(7) : new URL('../../public/index.html', import.meta.url), 'utf8');
const attr = (name) => {
  const m = new RegExp(`data-${name}="([^"]*)"`).exec(html);
  return m ? JSON.parse(m[1].replaceAll('&quot;', '"').replaceAll('&amp;', '&')) : null;
};
const stamped = attr('ranges') ?? {};
const stampedByFile = new Map();
for (const [path, [file, start, end]] of Object.entries(stamped)) {
  if (!stampedByFile.has(file)) stampedByFile.set(file, []);
  stampedByFile.get(file).push([start, end, path]);
}
for (const list of stampedByFile.values()) list.sort((a, b) => a[0] - b[0]);
const covers = (file, range) => {
  const m = /bytes=(\d+)-(\d+)/.exec(range ?? '');
  if (!m) return null;
  const [s, e] = [Number(m[1]), Number(m[2])];
  const inside = (stampedByFile.get(file) ?? []).filter(([a, b]) => a >= s && b <= e);
  return inside.length;
};

const timing = runs.filter((r) => !r.coverage);
const groups = new Map();
for (const r of timing) {
  const k = `${r.profile} ${r.theme}`;
  if (!groups.has(k)) groups.set(k, []);
  groups.get(k).push(r);
}
console.log('## Timing\n');
console.log('| case | n | TTFB | FCP | rtd:main | map-made | ready | idle | TBT | KB | req |');
console.log('|---|---|---|---|---|---|---|---|---|---|---|');
for (const [k, rs] of groups) {
  const mark = (name, r) => r.marks.find(([n]) => n === name)?.[1] ?? null;
  console.log(`| ${k} | ${rs.length} | ${median(rs.map((r) => r.ttfb))} | ${median(rs.map((r) => r.fcp))} | ${median(rs.map((r) => mark('rtd:main', r)))} | ${median(rs.map((r) => mark('rtd:map-made', r)))} | **${median(rs.map((r) => r.ready))}** (${spread(rs.map((r) => r.ready))}) | ${median(rs.map((r) => mark('rtd:idle', r)))} | ${median(rs.map((r) => r.tbt))} | ${kb(median(rs.map((r) => r.bytes.total)))} | ${median(rs.map((r) => r.beforeReady))} |`);
}

console.log('\n## Bytes by type, before ready (one run; the waterfall is the same every run)\n');
const one = runs.find((r) => r.profile === 'typical' && r.theme === 'light');
console.log('| type | KB | requests |');
console.log('|---|---|---|');
for (const [t, b] of Object.entries(one.bytes.byType).sort((a, b) => b[1] - a[1])) console.log(`| ${t} | ${kb(b)} | ${one.bytes.countByType[t]} |`);
console.log(`| **total** | **${kb(one.bytes.total)}** | **${one.beforeReady}** |`);

console.log('\n## Requests before ready\n');
console.log('| start | end | KB | type | initiator | url | range | stamped tiles in range |');
console.log('|---|---|---|---|---|---|---|---|');
for (const q of one.requests.filter((r) => r.e != null && r.e <= one.ready + 5)) {
  const file = q.url.split('/').pop();
  const n = q.cat === 'tiles' && q.range ? covers(file, q.range) : null;
  console.log(`| ${q.s} | ${q.e} | ${q.kb} | ${q.cat} | ${q.init ?? ''} | ${q.url} | ${q.range ?? ''} | ${n ?? ''} |`);
}

console.log('\n## Requests after ready\n');
console.log('| start | end | KB | type | initiator | url |');
console.log('|---|---|---|---|---|---|');
for (const q of one.requests.filter((r) => r.s > one.ready + 5)) console.log(`| ${q.s} | ${q.e ?? 'open'} | ${q.kb} | ${q.cat} | ${q.init ?? ''} | ${q.url} |`);

console.log('\n## Tiles before ready, by archive (stamped = asked for by the opening warm-up)\n');
const tiles = new Map();
for (const q of one.requests.filter((r) => r.cat === 'tiles' && r.e != null && r.e <= one.ready + 5)) {
  const k = q.url.split('/').pop();
  const file = q.url.split('/').pop();
  const n = q.range ? covers(file, q.range) : 0;
  const cur = tiles.get(k) ?? { n: 0, bytes: 0, stamped: 0 };
  cur.n++; cur.bytes += q.bytes; cur.stamped += n ?? 0; tiles.set(k, cur);
}
console.log('| archive | ranges | KB | ranges the warm-up stamped |');
console.log('|---|---|---|---|');
for (const [k, v] of tiles) console.log(`| ${k} | ${v.n} | ${kb(v.bytes)} | ${v.stamped} |`);

console.log('\n## JS coverage at ready (site scripts only)\n');
const cov = runs.filter((r) => r.coverage).at(-1);
console.log('| script | source KB | used KB | unused KB | unused % | transfer KB | est. unused transfer KB |');
console.log('|---|---|---|---|---|---|---|');
let totUnused = 0, totSource = 0, totWaste = 0;
for (const c of cov.coverage) {
  if (!c.url || c.url.startsWith('(')) continue;
  const ratio = c.sourceBytes ? c.transferred / c.sourceBytes : 0;
  totUnused += c.unusedBytes; totSource += c.sourceBytes; totWaste += c.unusedBytes * ratio;
  console.log(`| ${c.url} | ${kb(c.sourceBytes)} | ${kb(c.usedBytes)} | ${kb(c.unusedBytes)} | ${c.unusedPct}% | ${kb(c.transferred)} | ${kb(Math.round(c.unusedBytes * ratio))} |`);
}
console.log(`| **total** | **${kb(totSource)}** | **${kb(totSource - totUnused)}** | **${kb(totUnused)}** | **${Math.round((100 * totUnused) / totSource)}%** | | **~${kb(Math.round(totWaste))}** |`);

console.log('\n## CPU self time (timing run, no coverage overhead)\n');
const cpuRun = timing.find((r) => r.profile === 'typical' && r.theme === 'light') ?? timing[0];
for (const c of cpuRun.cpu.byUrl.slice(0, 12)) console.log(`- ${c.ms} ms ${c.name}`);
console.log('\nTop functions:');
for (const c of cpuRun.cpu.byFn.slice(0, 15)) console.log(`- ${c.ms} ms ${c.name}`);
console.log('\n## Long tasks (timing run)\n');
console.log(JSON.stringify(cpuRun.longTasks));
