// Something is painted over a label's text. Two levels (config.covered): `struck`, ink lands on it but it
// reads; `lost`, letters cannot be read without guessing. Uses the pixel share (coveredPx) and the letter-level
// share (covered) together; short names need more before they are lost.
import { isBasemap, make, squash, targetOf } from './common.mjs';

export function level(lab, c) {
  const short = squash(lab.text).replace(/\s/g, '').length > 0 && squash(lab.text).replace(/\s/g, '').length <= c.shortChars;
  const lost = lab.coveredPx >= (short ? c.shortLost : c.lost) && lab.covered >= c.lostLetters;
  if (lost) return 'lost';
  return lab.coveredPx >= c.struck ? 'struck' : null;
}

export function labelCovered(records, config) {
  const out = [];
  for (const rec of records) for (const lab of rec.labels) {
    if (!lab.stable || lab.px < config.covered.minPx) continue;
    const lv = level(lab, config.covered);
    if (!lv) continue;
    // Pixels that are "covered" only because the text is no different from plain ground (grey freeway shields) have no cause
    // on the map: that is label-faint's finding, not this one's.
    if (lab.coveredBy && 1 - lab.coveredBy.other < config.covered.minCause) continue;
    const by = lab.coveredBy ? Object.entries(lab.coveredBy).sort((a, b) => b[1] - a[1])[0] : null;
    out.push(make(rec, config, {
      kind: 'label-covered', rule: 'LB-02', level: lv, target: targetOf(rec, lab),
      severity: isBasemap(lab, config) ? 'note' : 'fault',
      text: `${lv === 'lost' ? 'Letters of' : 'Ink over'} "${squash(lab.text) || lab.cls}" ${lv === 'lost' ? 'cannot be read' : 'strike it but it reads'}${by && by[1] > 0.3 ? ` (${by[0] === 'other' ? 'something else' : by[0]} painted over it)` : ''}.`,
      measure: { coveredPx: lab.coveredPx, covered: lab.covered, coveredBy: lab.coveredBy }, threshold: { struck: config.covered.struck, lost: config.covered.lost },
      box: lab.box, extra: { cls: lab.cls },
    }));
  }
  return out;
}
