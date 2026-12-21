// Issue #960: medians, spreads, group costs and the largest transfers from raw.json.
//   node qa/960-load/analyze.mjs [qa/960-load/raw.json]
// Prints the tables REPORT.md uses and writes summary.json beside raw.json.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const file = path.resolve(process.argv[2] || path.join(HERE, 'raw.json'));
const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
const runs = raw.runs.filter((r) => !r.failed);
const median = (xs) => { const s = xs.filter((x) => x != null && Number.isFinite(x)).sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)] : null; };
const spread = (xs) => { const s = xs.filter((x) => x != null && Number.isFinite(x)); return s.length ? [Math.min(...s), Math.max(...s)] : [null, null]; };
const r0 = (n) => (n == null ? null : Math.round(n));
const ms = (a, b) => (a == null || b == null ? null : b - a);
const KB = (n) => Math.round((n / 1024) * 10) / 10;

const GROUP = (p, it) => {
  const q = p.split('?')[0];
  if (q === '/' || q === '/index.html') return 'document';
  if (q.includes('/tiles/')) return 'tiles';
  if (q.includes('/glyphs/')) return 'glyphs';
  if (q.endsWith('.woff2')) return 'font';
  if (q.startsWith('/data/')) return 'data';
  if (q.endsWith('.mjs') || q.endsWith('.js') || it === 'script') return 'modules';
  if (q.endsWith('.css')) return 'style';
  if (q.includes('/cdn-cgi/')) return 'rum';
  return 'other';
};
const isMapLib = (p) => p.includes('/vendor/maplibre-gl') || p.includes('maplibre-gl-worker');

const row = (r) => {
  const nav = r.nav || {};
  const load = r.marks?.load ?? null;
  const idle = r.marks?.idle ?? null;
  const toLoad = r.resources.filter((x) => x.e <= (load ?? 0) + 1);
  const toIdle = r.resources.filter((x) => x.e <= (idle ?? 0) + 1);
  const sum = (a, k = 'tr') => a.reduce((s, x) => s + (x[k] || 0), 0);
  const lt = r.obs?.lt ?? [];
  const tbt = lt.filter((x) => x.s >= (r.fcp ?? 0) && x.s <= (load ?? 0)).reduce((s, x) => s + Math.max(0, x.d - 50), 0);
  const after = lt.filter((x) => x.s >= (load ?? 0) && (r.tapAnswer == null || x.s <= r.tapAnswer));
  return {
    theme: r.theme, kind: r.kind, pair: r.pair,
    ttfb: nav.responseStart, fcp: r.fcp, main: r.marks?.main, mapMade: r.marks?.['map-made'], load, idle,
    tap: r.tapAnswer, tapLat: r.tapLatency,
    bytesLoad: (nav.transferSize || 0) + sum(toLoad), reqLoad: toLoad.length + 1,
    bytesIdle: (nav.transferSize || 0) + sum(toIdle), reqIdle: toIdle.length + 1,
    bytesAll: (nav.transferSize || 0) + sum(r.resources), reqAll: r.resources.length + 1,
    tbt, afterLoadLong: after.reduce((s, x) => s + Math.max(0, x.d), 0), maxAfterLoad: after.length ? Math.max(...after.map((x) => x.d)) : 0,
    controlled: r.controlled, saved: r.saved?.keys ?? null, errors: r.errors?.length ?? null,
  };
};
const rows = runs.map(row);

const metrics = ['ttfb', 'fcp', 'main', 'mapMade', 'load', 'idle', 'tap', 'tapLat', 'bytesLoad', 'reqLoad', 'bytesIdle', 'reqIdle', 'bytesAll', 'reqAll', 'tbt', 'afterLoadLong', 'maxAfterLoad'];
const summary = { meta: raw.meta, cases: {}, groups: {}, largestCold: [], largestWarm: [], atFcp: [], stages: {}, runs: rows };
console.log('meta', JSON.stringify(raw.meta));
console.log('\n## Times and sizes (median, min-max)');
console.log('case\t' + metrics.join('\t'));
for (const theme of raw.meta.themes) for (const kind of ['first', 'return']) {
  const set = rows.filter((r) => r.theme === theme && r.kind === kind);
  summary.cases[`${kind}-${theme}`] = { n: set.length };
  const cells = metrics.map((m) => {
    const v = median(set.map((r) => r[m]));
    const [a, b] = spread(set.map((r) => r[m]));
    summary.cases[`${kind}-${theme}`][m] = { median: v, min: a, max: b };
    return v == null ? '' : `${r0(v)} (${r0(a)}-${r0(b)})`;
  });
  console.log(`${kind}-${theme}\t` + cells.join('\t'));
}
console.log('\n## Stage split (median ms)');
for (const theme of raw.meta.themes) for (const kind of ['first', 'return']) {
  const set = rows.filter((r) => r.theme === theme && r.kind === kind);
  const f = (a, b) => r0(median(set.map((r) => ms(r[a], r[b]))));
  const cells = [f('fcp', 'main'), f('main', 'mapMade'), f('mapMade', 'load'), f('load', 'idle'), f('idle', 'tap')];
  summary.stages[`${kind}-${theme}`] = cells;
  console.log(`${kind}-${theme}\t` + cells.join('\t'));
}

console.log('\n## Group costs to rtd:load, cold visits (median per run, both themes)');
const cold = runs.filter((r) => r.kind === 'first');
const groups = {};
for (const r of cold) {
  const load = r.marks.load;
  const seen = new Set();
  for (const x of r.resources.filter((y) => y.e <= load + 1)) {
    const g = GROUP(x.n, x.it);
    groups[g] ??= { runs: new Map(), n: 0 };
    const m = groups[g].runs.get(r.theme + r.pair) ?? { bytes: 0, count: 0, s: 1e9, e: 0 };
    m.bytes += x.tr; m.count++; m.s = Math.min(m.s, x.s); m.e = Math.max(m.e, x.e);
    groups[g].runs.set(r.theme + r.pair, m);
    if (!seen.has(r.theme + r.pair)) { groups[g].n++; seen.add(r.theme + r.pair); }
  }
}
const groupRows = [];
for (const [g, v] of Object.entries(groups)) {
  const list = [...v.runs.values()];
  const bytes = median(list.map((m) => m.bytes));
  const count = median(list.map((m) => m.count));
  const s = median(list.map((m) => m.s));
  const e = median(list.map((m) => m.e));
  groupRows.push({ group: g, bytes, count, s, e, window: ms(s, e), transferSec: bytes / 200000 });
}
groupRows.sort((a, b) => b.bytes - a.bytes);
summary.groups.cold = groupRows;
for (const g of groupRows) console.log(`${g.group}\t${g.count}\t${KB(g.bytes)} KB\t${r0(g.s)}-${r0(g.e)} ms (${r0(g.window)})\t${g.transferSec.toFixed(2)} s at 200 KB/s`);

console.log('\n## 10 largest transfers to rtd:load, cold visits (median bytes per run)');
const byPath = new Map();
for (const r of cold) {
  const load = r.marks.load;
  for (const x of r.resources.filter((y) => y.e <= load + 1)) {
    const k = x.n;
    const m = byPath.get(k) ?? { path: k, group: GROUP(x.n, x.it), bytes: [], s: [], e: [], perRun: 0 };
    m.bytes.push(x.tr); m.s.push(x.s); m.e.push(x.e); m.perRun++;
    byPath.set(k, m);
  }
}
const largest = [...byPath.values()].map((m) => ({ path: m.path, group: m.group, kb: KB(median(m.bytes)), bytes: median(m.bytes), perRun: m.perRun / cold.length, s: median(m.s), e: median(m.e) })).sort((a, b) => b.bytes - a.bytes).slice(0, 10);
summary.largestCold = largest;
for (const x of largest) console.log(`${x.kb} KB\t${x.path}\t${x.group}\t${r0(x.s)}-${r0(x.e)} ms\t${x.perRun.toFixed(1)}/run`);

console.log('\n## Largest resources on the return visit (median body bytes, served from the worker cache)');
const warm = runs.filter((r) => r.kind === 'return');
const warmBy = new Map();
for (const r of warm) for (const x of r.resources) {
  const m = warmBy.get(x.n) ?? { path: x.n, group: GROUP(x.n, x.it), enc: [], tr: [], del: new Set() };
  m.enc.push(x.enc); m.tr.push(x.tr); if (x.del) m.del.add(x.del);
  warmBy.set(x.n, m);
}
const warmLargest = [...warmBy.values()].map((m) => ({ path: m.path, group: m.group, kb: KB(median(m.enc)), transferKB: KB(median(m.tr)), delivery: [...m.del].join(',') })).sort((a, b) => b.kb - a.kb).slice(0, 10);
summary.largestWarm = warmLargest;
for (const x of warmLargest) console.log(`${x.kb} KB body (${x.transferKB} KB network)\t${x.path}\t${x.group}\t${x.delivery}`);

console.log('\n## Requests in flight at first paint (cold)');
const fcpBy = new Map();
for (const r of cold) for (const x of r.resources.filter((y) => y.s < r.fcp && y.e > r.fcp)) {
  const m = fcpBy.get(x.n) ?? { path: x.n, group: GROUP(x.n, x.it), n: 0, bytes: [] };
  m.n++; m.bytes.push(x.tr); fcpBy.set(x.n, m);
}
const atFcp = [...fcpBy.values()].map((m) => ({ path: m.path, group: m.group, runs: m.n, kb: KB(median(m.bytes)) })).sort((a, b) => b.runs - a.runs);
summary.atFcp = atFcp;
for (const x of atFcp) console.log(`${x.runs}/${cold.length} runs\t${x.kb} KB\t${x.path}\t${x.group}`);

const out = path.join(path.dirname(file), 'summary.json');
fs.writeFileSync(out, JSON.stringify(summary, null, 1));
console.log(`\nwrote ${out}`);
