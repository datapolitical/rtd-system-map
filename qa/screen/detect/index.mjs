import { labelCovered } from './label-covered.mjs';
import { labelFaint } from './label-faint.mjs';
import { labelUnderControl } from './label-under-control.mjs';
import { labelCut } from './label-cut.mjs';
import { labelFar } from './label-far.mjs';
import { labelOverlap } from './label-overlap.mjs';
import { labelJump } from './label-jump.mjs';
import { nameMissing } from './name-missing.mjs';
import { namesUneven } from './names-uneven.mjs';
import { endDetached, lineWobble, lineGap, markCovered, markOffLine, numberRotated, numberSparse } from './lines.mjs';
import { chromeFaint, chromeCovers } from './chrome.mjs';
import { controlUnnamed, thumbReach } from './controls.mjs';
import { PHONE_DETECTORS } from '../phone/index.mjs';

export const DETECTORS = {
  'label-covered': labelCovered, 'label-faint': labelFaint, 'label-under-control': labelUnderControl, 'label-cut': labelCut,
  'label-far': labelFar, 'label-overlap': labelOverlap, 'label-jump': labelJump, 'name-missing': nameMissing, 'names-uneven': namesUneven,
  'chrome-faint': chromeFaint, 'chrome-covers': chromeCovers, 'control-unnamed': controlUnnamed, 'thumb-reach': thumbReach,
  'end-detached': endDetached, 'line-wobble': lineWobble, 'line-gap': lineGap, 'mark-covered': markCovered, 'mark-off-line': markOffLine,
  'number-rotated': numberRotated, 'number-sparse': numberSparse,
  ...PHONE_DETECTORS, // qa/screen/phone/: kinds that read what only the page itself gives (controls, clutter, flicker, key, select)
};
/** Every detector over the records: raw findings, one per instance (collect merges them). */
export function detectAll(records, config) {
  const cap = config.severity ?? {}; // config.severity[kind] === 'note' caps the kind (measured rate under 70%: look-audit.md)
  return Object.values(DETECTORS).flatMap((d) => d(records, config)).map((f) => (cap[f.kind] === 'note' && f.severity !== 'note' ? { ...f, severity: 'note', capped: true } : f));
}
