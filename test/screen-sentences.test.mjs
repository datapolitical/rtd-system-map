// The detectors' sentences say what the pixels showed (qa/screen/notes/look-audit.md, section d), and name a cause only when the measure shows it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { coveredText } from '../qa/screen/detect/label-covered.mjs';
import { endText, markText, controlShare } from '../qa/screen/detect/lines.mjs';
import { labelOverlap } from '../qa/screen/detect/label-overlap.mjs';
import { CONFIG } from '../qa/screen/config.mjs';

test('label-covered: a cause only when over half the pixels are one class', () => {
  const lab = { text: 'Eastlake', cls: 'name', coveredPx: 0.208, covered: 0.6 };
  assert.match(coveredText(lab, 'lost', ['bus', 0.62]), /21% of the pixels of "Eastlake" have something drawn over them \(bus over 62% of those pixels\), and 60% of its letters are hit\./);
  assert.doesNotMatch(coveredText(lab, 'struck', ['bus', 0.4]), /bus|painted/);
  assert.doesNotMatch(coveredText(lab, 'struck', ['bus', 0.4]), /reads/);
});

test('end-detached: the badge is spoken of as at the end only where it is drawn there', () => {
  const base = { route: 'E', end: [100, 100], inkShort: 12, toBadge: 24, badge: { at: [100, 101], r: 6 } };
  assert.match(endText(base), /stops 24 px short of the end badge drawn at its end/);
  const beside = endText({ ...base, badge: { at: [100, 140], r: 6 } });
  assert.match(beside, /ink ends 12 px before its end point/);
  assert.doesNotMatch(beside, /short of/);
});

test('mark-covered: both numbers where a control covers the mark', () => {
  const m = { cls: 'letter-chip', lines: 'G', ink: 0.74, box: [10, 10, 10, 10] };
  assert.equal(controlShare(m.box, [{ box: [0, 0, 100, 15] }]), 0.5);
  assert.match(markText(m, { controls: [{ box: [0, 0, 100, 15] }] }), /shows 74% of its pixels on the map alone, and a control covers 50% of its box on the rider's screen/);
  assert.doesNotMatch(markText(m, { controls: [] }), /control/);
});

test('label-overlap: merged names say how far apart, and do not claim they are on top of each other', () => {
  const rec = { id: 'v', theme: 'dark', size: { w: 402, h: 654, dpr: 3 }, labels: [{ key: 'a', cls: 'name', text: 'Garrison', stable: true, box: [0, 0, 40, 10], merged: ['Federal Ctr'], mergedGap: [2.5] }] };
  const [f] = labelOverlap([rec], CONFIG);
  assert.match(f.text, /sit 2\.5 px apart and read as one name/);
  assert.doesNotMatch(f.text, /on top of/);
});
