// A name nearer another station's mark than its own, or further from its own than config.far.maxPx.
import { make, squash, targetOf } from './common.mjs';

export function labelFar(records, config) {
  const out = [], c = config.far;
  for (const rec of records) {
    const pointers = rec.marks.filter((m) => /pointer/.test(m.cls ?? m.key ?? ''));
    // The usual gap in this view: names stand the same distance from their marks within one drawing, but the distance grows
    // with zoom (the line gets wider), so "far" is far for this view (judged sheet: 5 of 25 flagged by an absolute distance were real).
    const own = rec.labels.filter((l) => l.cls === 'name' && l.mark && !l.hub).map((l) => l.mark.d).sort((a, b) => a - b);
    const usual = own.length >= c.minNames ? own[own.length >> 1] : null;
    for (const lab of rec.labels) {
      if (!lab.mark || !lab.stable) continue;
      const dist = lab.mark.d, other = lab.mark.other?.d ?? Infinity;
      const max = c.maxPx * (lab.hub ? c.hubFactor : 1);
      // How far the name is off the line between a side-by-side or stacked placement: the smaller of its horizontal and
      // vertical gaps to its mark's centre. Names stand beside or above their marks (gap 0 on one axis); a diagonal float is the fault.
      const mk = rec.marks.find((m) => m.cls === 'station' && m.id === lab.id);
      let slip = null;
      if (mk) {
        const cx = mk.box[0] + mk.box[2] / 2, cy = mk.box[1] + mk.box[3] / 2, b = lab.box;
        slip = Math.min(Math.max(0, b[0] - cx, cx - (b[0] + b[2])), Math.max(0, b[1] - cy, cy - (b[1] + b[3])));
      }
      // #685: nearer-other alone faults a name at the view's usual gap beside a thick trunk
      // (neighbouring bars a few px apart at the district zoom; the name's own gap is the
      // drawing's width, notes/detect-run.md). Nearer counts only past the usual gap too;
      // with too few names to judge the usual gap it counts as before.
      const nearer = other < dist * c.nearestOther && (usual == null || dist > usual * c.relative), far = dist > max && (usual == null || dist > usual * c.relative) && (slip == null || slip >= c.slipPx);
      if (!nearer && !far) continue;
      const pad = c.leaderPx, b = lab.box;
      const leader = pointers.some((p) => p.box[0] < b[0] + b[2] + pad && p.box[0] + p.box[2] > b[0] - pad && p.box[1] < b[1] + b[3] + pad && p.box[1] + p.box[3] > b[1] - pad);
      // A pointing far-end name (#579) stands where its line leaves the frame, far from its
      // mark by design, with its arrow beside it as the leader line that ties it to its line:
      // judged by pixels it reads as its line's (#685), so a leader settles the distance.
      if (leader) continue;
      out.push(make(rec, config, {
        kind: 'label-far', rule: 'LB-03', severity: nearer ? 'fault' : 'note', level: nearer ? 'nearer-other' : 'far', target: targetOf(rec, lab),
        text: `"${squash(lab.text)}" has its box ${dist.toFixed(0)} px from its own mark${usual != null ? ` (the usual gap in this view is ${usual.toFixed(0)} px)` : ''}${nearer ? `, and ${other.toFixed(0)} px from another station's mark` : ''}.`,
        measure: { own: dist, usual, other: Number.isFinite(other) ? other : null, slip, leader }, threshold: { maxPx: max }, box: lab.box, extra: { leader },
      }));
    }
  }
  return out;
}
