// The sweep for the notes: how much of each pinned name is covered at each zoom of a band.
//   node qa/screen/sweep-table.mjs RUN_DIR      (a run of --set sweep)
import { fileURLToPath } from 'node:url';
import { loadRecords } from './inputs.mjs';
import { squash } from './detect/common.mjs';

export function sweepRows(records) {
  const rows = new Map();
  for (const r of records) {
    const flat = (t) => squash(t).replace(/\s+/g, '');
    const [, name, z] = r.id.match(/^sweep-(.+)-([\d.]+)$/) ?? [];
    if (!name) continue;
    // the label of the swept name: the name-class label nearest the screen centre whose text starts like the id's name
    const want = name;
    const labs = r.labels.filter((l) => l.cls === 'name' && flat(l.text).startsWith(want.slice(0, 10)));
    const c = [r.size.w / 2, r.size.h / 2];
    labs.sort((a, b) => Math.hypot(a.box[0] + a.box[2] / 2 - c[0], a.box[1] + a.box[3] / 2 - c[1]) - Math.hypot(b.box[0] + b.box[2] / 2 - c[0], b.box[1] + b.box[3] / 2 - c[1]));
    const l = labs[0];
    (rows.get(name) ?? rows.set(name, []).get(name)).push({ zoom: +z, text: l ? squash(l.text) : null, covered: l?.covered ?? null, coveredPx: l?.coveredPx ?? null });
  }
  return rows;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const rows = sweepRows(await loadRecords(process.argv[2]));
  const zs = [...new Set([...rows.values()].flat().map((r) => r.zoom))].sort((a, b) => a - b);
  console.log(['name', ...zs].join(' | '));
  for (const [name, list] of rows) console.log([list.find((x) => x.text)?.text ?? name, ...zs.map((z) => { const x = list.find((y) => y.zoom === z); return x?.covered == null ? '-' : `${x.covered.toFixed(2)}/${x.coveredPx.toFixed(2)}`; })].join(' | '));
}
