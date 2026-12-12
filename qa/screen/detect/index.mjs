import { labelCovered } from './label-covered.mjs';
import { labelFaint } from './label-faint.mjs';
import { labelUnderControl } from './label-under-control.mjs';
import { labelCut } from './label-cut.mjs';
import { labelFar } from './label-far.mjs';
import { labelOverlap } from './label-overlap.mjs';
import { nameMissing } from './name-missing.mjs';
import { namesUneven } from './names-uneven.mjs';
import { chromeFaint, chromeCovers } from './chrome.mjs';

export const DETECTORS = {
  'label-covered': labelCovered, 'label-faint': labelFaint, 'label-under-control': labelUnderControl, 'label-cut': labelCut,
  'label-far': labelFar, 'label-overlap': labelOverlap, 'name-missing': nameMissing, 'names-uneven': namesUneven,
  'chrome-faint': chromeFaint, 'chrome-covers': chromeCovers,
};
/** Every detector over the records: raw findings, one per instance (collect merges them). */
export function detectAll(records, config) { return Object.values(DETECTORS).flatMap((d) => d(records, config)); }
