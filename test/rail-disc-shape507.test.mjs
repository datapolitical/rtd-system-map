import test from 'node:test';
import assert from 'node:assert/strict';
import { SHEETS, SIZES, toPx, toLonLat, railLines, letters, length, resample } from '../scripts/lib/sheets.mjs';
import { pickFrom, pickCard } from '../public/js/sheets/pick.js';
import { keySections } from '../public/js/sheets/key.js';

const sheet = SHEETS.find((s) => s.id === 2);
const origin = toPx([-105, 39.75], sheet.zoom);
const at = (x, y) => toLonLat([origin[0] + x, origin[1] + y], sheet.zoom);
const line = (properties, coordinates) => ({ type: 'Feature', properties, geometry: { type: 'LineString', coordinates } });
const all = (features) => ({ type: 'FeatureCollection', features });

// Disc-spacing check (#507 from #316): along every drawn rail line, no stretch
// may go without a letter disc (which now carries the commuter/light category).
// Gaps are measured along the line's own path between successive discs, and
// from each end to its first disc.
test('every rail stretch has a category-bearing disc within disc-spacing of it', () => {
  const rail = (route, slot, coords, railKind) => line({ mode: 'rail', route, color: '#57C1E9', slot, railKind }, coords);
  const routes = all([
    rail('A', 0, [at(0, 0), at(600, 0)], 'commuter'),
    // C and E share track to x=300, then branch apart so each has open track of its own.
    rail('C', -0.5, [at(0, 0), at(300, 0)], 'light'),
    rail('C', 0, [at(300, 0), at(600, 150)], 'light'),
    rail('E', 0.5, [at(0, 0), at(300, 0)], 'light'),
    rail('E', 0, [at(300, 0), at(600, -150)], 'light'),
  ]);
  const lines = railLines(routes, sheet);
  const discs = letters(lines, [], sheet);
  const { w, h } = SIZES.letterView;
  for (const ln of lines) {
    const mine = discs.filter((d) => d.route === ln.route);
    assert.ok(mine.length >= 1, `${ln.route} has discs`);
    for (const d of mine) assert.equal(d.railKind, ln.route === 'A' ? 'commuter' : 'light');
    const path = resample(ln.paths[0], 2); // dense samples: discs sit between sparse vertices
    const total = length(path);
    const along = mine.map((d) => {
      // distance along path to nearest sample point of the disc's centre (discs sit on the path)
      let best = 0, bd = Infinity, acc = 0;
      for (let i = 0; i < path.length; i++) {
        if (i) acc += Math.hypot(path[i][0] - path[i-1][0], path[i][1] - path[i-1][1]);
        const dd = Math.hypot(path[i][0] - d.at[0], path[i][1] - d.at[1]);
        if (dd < bd) { bd = dd; best = acc; }
      }
      return best;
    }).sort((a,b)=>a-b);
    // Within a view of both ends, and never three copies in one view (#951).
    assert.ok(along[0] <= w, `${ln.route}: first disc ${along[0].toFixed(0)}px from end > ${w}`);
    assert.ok(total - along.at(-1) <= w, `${ln.route}: last disc ${(total-along.at(-1)).toFixed(0)}px from end > ${w}`);
    for (let i = 0; i < mine.length; i++) for (let j = i + 1; j < mine.length; j++) for (let k = j + 1; k < mine.length; k++) {
      const xs = [mine[i].at[0], mine[j].at[0], mine[k].at[0]], ys = [mine[i].at[1], mine[j].at[1], mine[k].at[1]];
      assert.ok(Math.max(...xs) - Math.min(...xs) > w || Math.max(...ys) - Math.min(...ys) > h, `${ln.route}: three discs fit one view`);
    }
  }
});

test('pick text names the family from railKind', () => {
  assert.equal(pickFrom({ letter: { route: 'A', railKind: 'commuter' } }).note, 'Commuter rail');
  assert.equal(pickFrom({ letter: { route: 'C', railKind: 'light' } }).note, 'Light rail');
  assert.equal(pickFrom({ rail: [{ route: 'C', railKind: 'light' }, { route: 'A', railKind: 'commuter' }] }).note, 'Rail');
  assert.equal(pickCard({ mode: 'rail', route: 'A' }, { railKind: 'commuter' }).note, 'Commuter rail');
});

test('key shows both shapes when both families are in the data', () => {
  const sections = keySections({ rail: [{ route: 'C', color: '#009879', railKind: 'light' }, { route: 'A', color: '#57C1E9', railKind: 'commuter' }] });
  const rows = sections.find((s) => s.id === 'trains').rows.filter((r) => r.swatch.kind === 'letterdisc');
  assert.deepEqual(rows.map((r) => r.swatch.shape).sort(), ['disc', 'square']);
  assert.match(rows.find((r) => r.swatch.shape === 'square').label, /Commuter/);
});
