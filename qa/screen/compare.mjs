// node qa/screen/compare.mjs RUN_A RUN_B  : the largest per-label difference in ink between two runs of the same views.
import { readdir, readFile } from 'node:fs/promises';

const dist = (a, b) => Math.hypot(a.box[0] - b.box[0], a.box[1] - b.box[1]);

export function compareRecords(a, b, { reach = 8 } = {}) {
  const rows = []; let unmatched = 0;
  const free = new Set(b.labels);
  for (const l of a.labels) {
    let best = null;
    for (const m of free) if (m.cls === l.cls && m.text === l.text && dist(l, m) <= reach && (!best || dist(l, m) < dist(l, best))) best = m;
    if (!best) { unmatched++; continue; }
    free.delete(best);
    rows.push({ view: a.id, cls: l.cls, text: l.text, a: l.ink, b: best.ink, d: Math.abs(l.ink - best.ink) });
  }
  return { rows, unmatched: unmatched + free.size };
}

export async function compareRuns(dirA, dirB) {
  const views = (await readdir(dirA)).filter((d) => d.startsWith('pin-'));
  const all = []; let unmatched = 0;
  for (const v of views) {
    const [a, b] = await Promise.all([dirA, dirB].map((d) => readFile(`${d}/${v}/record.json`, 'utf8').then(JSON.parse)));
    const r = compareRecords(a, b);
    all.push(...r.rows); unmatched += r.unmatched;
  }
  all.sort((x, y) => y.d - x.d);
  return { labels: all.length, unmatched, max: all[0], top: all.slice(0, 5), meanAbs: all.reduce((s, r) => s + r.d, 0) / all.length };
}

if (process.argv[1].endsWith('compare.mjs')) {
  const r = await compareRuns(process.argv[2], process.argv[3]);
  console.log(JSON.stringify(r, null, 1));
}
