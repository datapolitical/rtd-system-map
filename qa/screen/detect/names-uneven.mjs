// On one rail line in one view, a named station is outranked by an unnamed neighbour. The rank is the build's own:
// end, then hub, then the number of lines. A station named full size is uneven against a neighbour of equal or higher
// rank shown smaller or not at all. A note, with the list.
import { make } from './common.mjs';

// How strongly a station is named: 2 a full-size name, 1 a small one (cap height per line under config.uneven.bigCap css px), 0 none.
export function tierOf(lab, config) {
  if (!lab) return 0;
  const lines = String(lab.text ?? '').split('\n').length || 1;
  return lab.box[3] / lines >= config.uneven.bigCap ? 2 : 1;
}
export const rankOf = (st, lab) => [st?.end ? 1 : 0, st?.hub ? 1 : 0, String(st?.lines ?? lab?.lines ?? '').split(/\s+/).filter(Boolean).length];
export function cmpRank(a, b) { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i]; return 0; }
const ctr = (b) => [b[0] + b[2] / 2, b[1] + b[3] / 2];

export function namesUneven(records, config) {
  const out = [], { stations = {} } = config;
  for (const rec of records) {
    const labels = new Map(rec.labels.filter((l) => l.cls === 'name' && l.id != null).map((l) => [l.id, l]));
    const marks = new Map();
    for (const m of rec.marks) if (m.cls === 'station' && m.id != null && !marks.has(m.id)) marks.set(m.id, m);
    const byLine = new Map();
    for (const [id, m] of marks) {
      const lines = String(stations[id]?.lines ?? m.lines ?? '').split(/\s+/).filter(Boolean);
      for (const L of lines) (byLine.get(L) ?? byLine.set(L, []).get(L)).push(id);
    }
    for (const [L, ids] of byLine) {
      const outranked = [];
      for (const id of ids) {
        const lab = labels.get(id), mine = tierOf(lab, config);
        if (!mine) continue;
        const rank = rankOf(stations[id], lab);
        const beats = ids.filter((o) => o !== id && tierOf(labels.get(o), config) < mine && Math.hypot(ctr(marks.get(o).box)[0] - ctr(marks.get(id).box)[0], ctr(marks.get(o).box)[1] - ctr(marks.get(id).box)[1]) <= config.uneven.neighbourPx && cmpRank(rankOf(stations[o], labels.get(o)), rank) >= 0);
        if (beats.length) outranked.push({ named: stations[id]?.name ?? lab.text, unnamed: beats.map((o) => stations[o]?.name ?? `station ${o}`), shown: beats.map((o) => (labels.has(o) ? 'small' : 'none')) });
      }
      if (!outranked.length) continue;
      out.push(make(rec, config, {
        kind: 'names-uneven', rule: 'LB-09', severity: 'note', target: `line:${L}`,
        text: `On line ${L}, ${outranked.length} station${outranked.length > 1 ? 's are' : ' is'} named bigger than a neighbour of equal or higher rank: ${outranked.map((o) => `${String(o.named).replace(/\s+/g, ' ')} (over ${o.unnamed.map((u, i) => `${u}, ${o.shown[i]}`).join('; ')})`).join('; ')}.`,
        measure: { outranked }, threshold: {}, box: null,
      }));
    }
  }
  return out;
}
