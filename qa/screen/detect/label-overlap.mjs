// Two labels' text pixels meet (or two names of one class were drawn as one piece: `merged`).
import { make, squash, targetOf } from './common.mjs';

export function labelOverlap(records, config) {
  const out = [];
  for (const rec of records) {
    const seen = new Set();
    for (const lab of rec.labels) {
      if (!lab.stable) continue;
      for (const o of lab.overlaps ?? []) {
        if (o.share < config.overlap.share) continue;
        const pair = [lab.key, o.key].sort().join('||');
        if (seen.has(pair)) continue;
        seen.add(pair);
        const other = rec.labels.find((l) => l.key === o.key);
        const names = [targetOf(rec, lab), other ? targetOf(rec, other) : o.key].sort();
        out.push(make(rec, config, {
          kind: 'label-overlap', rule: 'LB-01', target: names.join(' + '),
          text: `The text of "${squash(lab.text) || lab.cls}" and "${squash(o.text) || other?.cls}" have pixels that touch (${Math.round(o.share * 100)}% of the first one's).`,
          measure: { share: o.share }, threshold: { share: config.overlap.share }, box: lab.box,
        }));
      }
      for (const [mi, m] of (lab.merged ?? []).entries()) {
        const gap = lab.mergedGap?.[mi];
        out.push(make(rec, config, {
          kind: 'label-overlap', rule: 'LB-01', level: 'merged', target: [targetOf(rec, lab), `${lab.cls}:${squash(m)}`].sort().join(' + '),
          text: `"${squash(lab.text)}" and "${squash(m)}" sit ${gap == null ? 'close together' : gap > 0 ? `${gap} px apart` : 'edge to edge'} and read as one name.`, measure: { share: null }, threshold: {}, box: lab.box,
        }));
      }
    }
  }
  return out;
}
