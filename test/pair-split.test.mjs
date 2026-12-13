// #346: where a route that keeps its own line (the airport buses, RTD's
// SkyRide category, passed as `apart`) shares a street with other all-day routes, the street graph
// measures how often the apart routes come on their own and how often the rest come without them,
// so the page can draw them side by side, each as wide as its own buses.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildStreets } from '../scripts/lib/streets.mjs';
import { sideLines } from '../scripts/lib/pairs.mjs';
import { classOf } from '../public/js/frequency.js';

const KM = 1 / 111.32;
const NORTH = 110540 / 111320;
const at = ([x, y]) => [(x / 1000) * KM, (y / 1000 / NORTH) * KM];
const route = (name, path) => ({ type: 'Feature', geometry: { type: 'LineString', coordinates: path.map(at) }, properties: { route: name, mode: 'bus', tier: 'frequent', wk: 15 } });
const every = (min, from = 0) => Array.from({ length: Math.floor(360 / min) }, (_, i) => 9 * 3600 + from * 60 + i * min * 60);
const cells = (min, from) => [250, 500, 750].map((x) => ({ at: at([x, 0]), dir: [1, 0], tier: 'frequent', with: every(min, from), against: every(min, from) }));

test('a shared street is measured for its airport buses alone and for the rest', () => {
  const loads = new Map([['X', cells(10)], ['A', cells(30, 5)]]);
  const out = buildStreets([route('X', [[0, 0], [1000, 0]]), route('A', [[0, 0], [1000, 0]])], loads, { precision: 6, apart: new Set(['A']) }).streets;
  assert.equal(out.length, 1);
  const { routes, split } = out[0].properties;
  assert.equal(routes, 'A X');
  assert.deepEqual(split, { a: classOf(2), ahw: 30, x: classOf(6), xhw: 10 });
});

test('no split where the street has no apart route, or nothing but apart routes', () => {
  const loads = new Map([['X', cells(10)], ['A', cells(30, 5)]]);
  const plain = buildStreets([route('X', [[0, 0], [1000, 0]])], loads, { precision: 6, apart: new Set(['A']) }).streets;
  assert.equal(plain[0].properties.split, undefined);
  const alone = buildStreets([route('A', [[0, 0], [1000, 0]])], loads, { precision: 6, apart: new Set(['A']) }).streets;
  assert.equal(alone[0].properties.split, undefined);
});

const piece = (path) => ({ path, acls: 'c30', xcls: 'c15', routes: ['A'] });

test('the line beside the express is one run, on the south side whichever way the pieces were drawn', () => {
  const runs = sideLines([piece([[0, 0], [100, 0]]), piece([[200, 0], [100, 0]])]);
  assert.equal(runs.length, 1);
  assert.deepEqual(runs[0].path, [[0, 0], [100, 0], [200, 0]]);
});

test('a sliver that leads nowhere gets no stub; one that joins the line or leads on to the airport street does', () => {
  const sliver = piece([[100, 0], [100, 8]]);
  const through = [piece([[0, 0], [100, 0]]), piece([[100, 0], [200, 0]])];
  assert.equal(sideLines([...through, sliver]).length, 1);
  assert.equal(sideLines([...through, sliver], [[[100, 8], [100, 90]]]).length, 2);
  const link = sideLines([piece([[0, 0], [100, 0]]), piece([[100, 0], [108, 0]]), piece([[108, 0], [200, 0]])]);
  assert.equal(link.length, 1);
  assert.equal(link[0].path.length, 4);
});

test('a sliver left out as a second way round is kept where the line would otherwise break off', () => {
  // Two ways between x = 100 and x = 108: only one sliver is needed to join them, but a long piece ends at each.
  const runs = sideLines([piece([[0, 0], [100, 0]]), piece([[108, 0], [200, 0]]), piece([[100, 0], [108, 0]]),
    piece([[0, 0], [50, 40]]), piece([[50, 40], [200, 0]])]);
  assert.ok(runs.some((r) => r.path.some(([x]) => x === 100) && r.path.some(([x]) => x === 108)));
});
