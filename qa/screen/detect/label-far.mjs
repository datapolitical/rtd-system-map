// A name nearer another station's mark than its own, or further from its own than config.far.maxPx.
import { make, squash, targetOf } from './common.mjs';

export function labelFar(records, config) {
  const out = [], c = config.far;
  for (const rec of records) {
    const pointers = rec.marks.filter((m) => /pointer/.test(m.cls ?? m.key ?? ''));
    for (const lab of rec.labels) {
      if (!lab.mark || !lab.stable) continue;
      const own = lab.mark.d, other = lab.mark.other?.d ?? Infinity;
      const max = c.maxPx * (lab.hub ? c.hubFactor : 1);
      const nearer = other < own * c.nearestOther, far = own > max;
      if (!nearer && !far) continue;
      const pad = c.leaderPx, b = lab.box;
      const leader = pointers.some((p) => p.box[0] < b[0] + b[2] + pad && p.box[0] + p.box[2] > b[0] - pad && p.box[1] < b[1] + b[3] + pad && p.box[1] + p.box[3] > b[1] - pad);
      out.push(make(rec, config, {
        kind: 'label-far', rule: 'LB-03', level: nearer ? 'nearer-other' : 'far', target: targetOf(rec, lab),
        text: `"${squash(lab.text)}" sits ${own.toFixed(0)} px from its own mark${nearer ? `, nearer another station's (${other.toFixed(0)} px)` : ''}${leader ? ', with a leader line' : ', with no leader line'}.`,
        measure: { own, other: Number.isFinite(other) ? other : null, leader }, threshold: { maxPx: max }, box: lab.box, extra: { leader },
      }));
    }
  }
  return out;
}
