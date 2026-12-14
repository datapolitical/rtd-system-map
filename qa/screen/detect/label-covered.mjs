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

/** What the pixels showed: the share of the name's pixels with something drawn over them, and a cause only when more than half of them are one class. */
export function coveredText(lab, lv, by) {
  const name = squash(lab.text) || lab.cls, share = Math.round(lab.coveredPx * 100);
  const cause = by && by[1] > 0.5 ? ` (${by[0] === 'other' ? 'something other than a line' : by[0]} over ${Math.round(by[1] * 100)}% of those pixels)` : '';
  return `${share}% of the pixels of "${name}" have something drawn over them${cause}${lv === 'lost' ? `, and ${Math.round(lab.covered * 100)}% of its letters are hit` : ''}.`;
}

export function labelCovered(records, config) {
  const out = [];
  for (const rec of records) for (const lab of rec.labels) {
    if (!lab.stable || lab.px < config.covered.minPx) continue;
    // A box with no attached text is not a name whose pixels can be counted: an icon, or a symbol the
    // tile no longer lists (the report calls it "name"). label-cut and mark-covered own its geometry.
    if (!squash(lab.text)) continue;
    // A name cut down to a sliver is label-cut's finding: its few visible pixels are not the name, and
    // a line over them says nothing about a name the rider cannot see (60th/Sheridan at p05-wm shows
    // 4 px of a 198 px box). A partially cut name that still reads is not skipped: onScreen stays high.
    if (lab.cut && lab.onScreen != null && lab.onScreen < config.covered.cutOnScreen) continue;
    const lv = level(lab, config.covered);
    if (!lv) continue;
    // Mostly under a control: the control hides it; that is label-under-control's finding, and A (controls hidden) says nothing about what a rider sees.
    if (lab.hidden >= config.covered.hiddenSkip || Math.max(0, ...(lab.under ?? []).map((u) => u.share)) >= config.covered.underSkip) continue;
    // Text set on a line (a freeway shield on its road, a street name on its street, a bus number on its route) has that line behind it by design.
    if (config.covered.onLineClasses.includes(lab.cls)) continue;
    // Pixels that are "covered" only because the text is no different from plain ground (grey freeway shields) have no cause
    // on the map: that is label-faint's finding, not this one's.
    if (lab.coveredBy && 1 - lab.coveredBy.other < config.covered.minCause) continue;
    const by = lab.coveredBy ? Object.entries(lab.coveredBy).sort((a, b) => b[1] - a[1])[0] : null;
    out.push(make(rec, config, {
      kind: 'label-covered', rule: 'LB-02', level: lv, target: targetOf(rec, lab),
      severity: isBasemap(lab, config) || lv === 'struck' ? 'note' : 'fault', // struck reads (reading test: a model typed 91% or more exactly up to coveredPx 0.50)
      text: coveredText(lab, lv, by),
      measure: { coveredPx: lab.coveredPx, covered: lab.covered, coveredBy: lab.coveredBy }, threshold: { struck: config.covered.struck, lost: config.covered.lost },
      box: lab.box, extra: { cls: lab.cls },
    }));
  }
  return out;
}
