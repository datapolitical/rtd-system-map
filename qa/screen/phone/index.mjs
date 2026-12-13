// The phone kinds, for detect/index.mjs. Each reads `record.phone.*`, which only qa/screen/phone/drive.mjs writes, and is silent on any other record.
import { targetSmall } from './targets.mjs';
import { inkThin, gapThin } from './minsize.mjs';
import { clutter, clutterJump } from './clutter.mjs';
import { flicker } from './flicker.mjs';
import { keyMismatch } from './key.mjs';
import { selectFit } from './select.mjs';

export const PHONE_DETECTORS = {
  'target-small': targetSmall, 'ink-thin': inkThin, 'gap-thin': gapThin, clutter, 'clutter-jump': clutterJump, flicker, 'key-mismatch': keyMismatch, 'select-fit': selectFit,
};
