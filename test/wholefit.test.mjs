// #285: the whole district fits between the search bar and the sheet buttons at phone sizes.
// Run on the build's real frame (sheets.json), so nothing here names a place.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { wholeFit, frameEdges, roomFrom, openingZoomFor, WHOLE_SIDE, WHOLE_PAD } from '../public/js/sheets/fit.js';
import { withServedStops } from '../scripts/lib/sheets.mjs';

const file = new URL('../public/data/sheets.json', import.meta.url);
const HAS = fs.existsSync(file);
const frame = HAS ? JSON.parse(fs.readFileSync(file, 'utf8')).frame : null;
const opts = { skip: HAS ? false : 'public/data is not built (npm run build:data)' };

// The bars as public/index.html lays them out: the search bar is 44 px tall at --top =
// max(12, top inset + 8); the sheet buttons are 44 px tall at bottom max(28, bottom inset + 20).
// CSS px. Portrait insets: SE (no notch) 20 top, 0 bottom; 14 and 17 Pro Max 47/62 top, 34 bottom;
// landscape: no top inset, 21 (home bar) at the foot, none on the SE.
const bars = (insetTop, insetBottom) => ({ top: Math.max(12, insetTop + 8) + 44, bottom: Math.max(28, insetBottom + 20) + 44 });
const PHONES = [
  { name: 'iPhone SE', width: 375, height: 667, portrait: bars(20, 0), landscape: bars(0, 0) },
  { name: 'iPhone 14', width: 390, height: 844, portrait: bars(47, 34), landscape: bars(0, 21) },
  { name: 'iPhone 17 Pro Max', width: 440, height: 956, portrait: bars(62, 34), landscape: bars(0, 21) },
];
const SIDE = WHOLE_SIDE, PAD = WHOLE_PAD;
const stopsFile = new URL('../public/data/stops.geojson', import.meta.url);
const stops = HAS && fs.existsSync(stopsFile) ? JSON.parse(fs.readFileSync(stopsFile, 'utf8')).features.map((f) => f.geometry?.coordinates).filter(Boolean) : [];
const my = (lat) => 0.5 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / (2 * Math.PI);

for (const p of PHONES) {
  for (const [dir, width, height] of [['portrait', p.width, p.height], ['landscape', p.height, p.width]]) {
    test(`${p.name} ${dir}: the whole district, every served stop included, is in the free area`, opts, () => {
      const room = { width, height, ...p[dir], side: SIDE, pad: PAD };
      const { zoom } = wholeFit(frame, room);
      assert.ok(Number.isFinite(zoom));
      const [w, s, e, n] = frame;
      const wide = ((e - w) / 360) * 512 * 2 ** zoom;
      const { north, south } = frameEdges(frame, room, zoom);
      assert.ok(wide <= width - 2 * SIDE + 0.01, `${wide}px wide in ${width}`);
      assert.ok(north >= room.top + PAD - 0.01, `north edge ${north} under the search bar (${room.top})`);
      assert.ok(south <= height - room.bottom - PAD + 0.01, `south edge ${south} above the buttons`);
      // Every stop inside the frame's east-west span (Longmont to the south end) lies in the free area.
      const px = (lat) => (my(lat) - my(n)) * 512 * 2 ** zoom + north;
      let checked = 0;
      for (const [x, lat] of stops) {
        if (x < w || x > e) continue;
        checked++;
        assert.ok(px(lat) >= room.top - 0.01 && px(lat) <= height - room.bottom + 0.01, `stop at ${x},${lat} is at ${px(lat)}`);
      }
      assert.ok(checked > 0, 'stops were checked');
      // It touches one limit: nothing is left on the table.
      const tightSide = Math.abs(wide - (width - 2 * SIDE)) < 0.01;
      const tightTall = Math.abs(north - (room.top + PAD)) < 0.01 && Math.abs(south - (height - room.bottom - PAD)) < 0.01;
      assert.ok(tightSide || tightTall);
    });
  }
}

test('the frame holds every stop inside its east-west span, so Longmont and the south end are in', opts, () => {
  const [w, s, e, n] = frame;
  const inSpan = stops.filter(([x]) => x >= w && x <= e);
  assert.ok(inSpan.length > 1000);
  assert.ok(Math.min(...inSpan.map((c) => c[1])) >= s - 1e-5);
  assert.ok(Math.max(...inSpan.map((c) => c[1])) <= n + 1e-5);
});

test('withServedStops widens only north and south, and only to stops inside the span', () => {
  const stops = { features: [[0.5, 5], [0.5, -4], [9, 50]].map((c) => ({ geometry: { type: 'Point', coordinates: c } })) };
  assert.deepEqual(withServedStops([0, -1, 1, 1], stops), [0, -4, 1, 5]);
  assert.deepEqual(withServedStops([0, -1, 1, 1], null), [0, -1, 1, 1]);
});

test('the check and the page frame from one source', () => {
  const box = { top: 0, bottom: 800, width: 400, height: 800 };
  const room = roomFrom(box, { bottom: 100 }, { top: 700 });
  assert.deepEqual(room, { width: 400, height: 800, top: 100, bottom: 100, side: WHOLE_SIDE, pad: WHOLE_PAD, left: WHOLE_SIDE, right: WHOLE_SIDE });
  const main = fs.readFileSync(new URL('../public/js/sheets/main.js', import.meta.url), 'utf8');
  const check = fs.readFileSync(new URL('../qa/wholecheck.mjs', import.meta.url), 'utf8');
  assert.match(main, /roomFrom\(/);
  assert.match(check, /roomFrom\(/);
});

test('an open Key panel narrows the room from the left, and wholeFit keeps the frame right of it', opts, () => {
  const box = { top: 0, left: 0, bottom: 768, width: 1024, height: 768 };
  const closed = roomFrom(box, { bottom: 100 }, { top: 700 });
  const open = roomFrom(box, { bottom: 100 }, { top: 700 }, { right: 460 });
  assert.equal(closed.left, WHOLE_SIDE);
  assert.equal(open.left, 460 + WHOLE_PAD);
  assert.equal(open.right, WHOLE_SIDE);
  const { zoom } = wholeFit(frame, open);
  const [w, , e] = frame;
  const wide = ((e - w) / 360) * 512 * 2 ** zoom;
  const leftEdge = open.left + (open.width - open.left - open.right - wide) / 2;
  assert.ok(leftEdge >= 460, `frame left edge ${leftEdge} clears the panel's ${460}`);
});

test('the opening zoom is the base until a short screen would cut the southern end, then it is wider', () => {
  const south = 39.52, centre = 39.746, base = 10.25;
  assert.equal(openingZoomFor({ height: 1080, bottom: 92 }, south, centre, base) <= base, true);
  const tall = openingZoomFor({ height: 2000, bottom: 92 }, south, centre, base);
  assert.equal(tall, base, 'a tall screen keeps the opening zoom');
  const short = openingZoomFor({ height: 600, bottom: 92 }, south, centre, base);
  assert.ok(short < base, `a short screen fits the south end (${short})`);
  // The fitted zoom puts the south end just above the bottom controls.
  const y = (lat) => 0.5 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / (2 * Math.PI);
  const at = 300 + (y(south) - y(centre)) * 512 * 2 ** short;
  assert.ok(Math.abs(at - (600 - 92 - WHOLE_PAD)) < 0.01, `south end at ${at}, above the controls`);
  assert.equal(openingZoomFor({ height: 600, bottom: 92 }, 40.5, centre, base), base, 'a south end already above the middle does not zoom out');
});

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

test('a screen shift moves the ground by its pixels, more at a closer zoom (#114 19)', async () => {
  const { latShift } = await import('../public/js/sheets/fit.js');
  assert.equal(latShift(0, 39.75, 10.25), 0);
  assert.ok(Math.abs(latShift(60, 39.75, 10.25) - 0.0266) < 0.0005, `${latShift(60, 39.75, 10.25)} degrees for 60 px`);
  assert.ok(Math.abs(latShift(120, 39.75, 10.25) - 2 * latShift(60, 39.75, 10.25)) < 1e-12, 'twice the pixels, twice the ground');
  assert.ok(Math.abs(latShift(60, 39.75, 11.25) - latShift(60, 39.75, 10.25) / 2) < 1e-12, 'one zoom in, half the ground');
});
