// #285: the whole district fits between the search bar and the sheet buttons at phone sizes.
// Run on the build's real frame (sheets.json), so nothing here names a place.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { wholeFit, frameEdges } from '../public/js/sheets/fit.js';

const file = new URL('../public/data/sheets.json', import.meta.url);
const HAS = fs.existsSync(file);
const frame = HAS ? JSON.parse(fs.readFileSync(file, 'utf8')).frame : null;
const opts = { skip: HAS ? false : 'public/data is not built (npm run build:data)' };

// CSS px; the bars are what index.html lays over the map: the search bar's foot (--under) and the
// sheet buttons' height with the home-bar inset.
const PHONES = [
  { name: 'iPhone SE', width: 375, height: 667, top: 62, bottom: 76 },
  { name: 'iPhone 14', width: 390, height: 844, top: 109, bottom: 92 },
  { name: 'iPhone 17 Pro Max', width: 440, height: 956, top: 113, bottom: 92 },
];
const SIDE = 44, PAD = 16;

for (const p of PHONES) {
  for (const [dir, width, height] of [['portrait', p.width, p.height], ['landscape', p.height, p.width]]) {
    test(`${p.name} ${dir}: the district clears the search bar and the buttons, or is as near as it can be`, opts, () => {
      const room = { width, height, top: dir === 'portrait' ? p.top : 62, bottom: dir === 'portrait' ? p.bottom : 76, side: SIDE, pad: PAD };
      const { zoom } = wholeFit(frame, room);
      assert.ok(Number.isFinite(zoom));
      const [w, , e] = frame;
      const wide = ((e - w) / 360) * 512 * 2 ** zoom;
      const { north, south } = frameEdges(frame, room, zoom);
      assert.ok(wide <= width - 2 * SIDE + 0.01, `${wide}px wide in ${width}`);
      assert.ok(north >= room.top + PAD - 0.01, `north edge ${north} under the search bar (${room.top})`);
      assert.ok(south <= height - room.bottom - PAD + 0.01, `south edge ${south} above the buttons`);
      // It touches one limit: nothing is left on the table.
      const tightSide = Math.abs(wide - (width - 2 * SIDE)) < 0.01;
      const tightTall = Math.abs(north - (room.top + PAD)) < 0.01 && Math.abs(south - (height - room.bottom - PAD)) < 0.01;
      assert.ok(tightSide || tightTall);
    });
  }
}

test('a taller screen fits the district closer; bars on it fit it farther out', opts, () => {
  const a = wholeFit(frame, { width: 390, height: 844 }).zoom;
  assert.ok(wholeFit(frame, { width: 390, height: 1000 }).zoom >= a);
  assert.ok(wholeFit(frame, { width: 390, height: 844, top: 100, bottom: 90 }).zoom <= a);
});

test('the frame sits in the middle of the free band', opts, () => {
  const room = { width: 390, height: 844, top: 109, bottom: 92 };
  const { zoom, offset } = wholeFit(frame, room);
  const { north, south } = frameEdges(frame, room, zoom);
  assert.ok(Math.abs((north - room.top) - (844 - room.bottom - south)) < 0.01);
  assert.equal(offset, (room.top - room.bottom) / 2);
});
