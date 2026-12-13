// A street's name on one drawing is still there on the next closer one, or the
// build records what stands in its way (#159).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { carryNames, drawSheet, fillNames, namesOn, sheetAt, toPx, toLonLat, SIZES } from '../scripts/lib/sheets.mjs';
import { DRAWINGS } from '../public/js/sheets/style.js';

const all = (features) => ({ type: 'FeatureCollection', features });
const street = (name, from, to) => ({ routes: name.replace(/ /g, ' '), cls: 'c15', path: [[from, 0], [to, 0]] });
const options = (blocked = []) => ({ within: 100, width: () => 40, blocked });

test('a name the closer drawing already shows near its place is kept, not doubled', () => {
  const out = carryNames([{ name: 'Test St', at: [200, 0] }], [{ name: 'E Test', at: [260, 0] }], [street('Test St', 0, 600)], options());
  assert.deepEqual(out.add, []);
  assert.equal(out.log[0].outcome, 'kept');
});

test('a name that only filled free room stays spare when carried closer', () => {
  const out = carryNames([{ name: 'Test St', at: [200, 0], spare: true }], [], [street('Test St', 0, 600)], options());
  assert.equal(out.add[0].spare, true);
});

test('a missing name is carried to the clear stretch of its own street nearest its old place', () => {
  const blocked = [['a route list', (path) => path[0][0] < 230 && path.at(-1)[0] > 170]];
  const out = carryNames([{ name: 'Test St', at: [200, 0] }], [], [street('Test St', 0, 600)], options(blocked));
  assert.equal(out.log[0].outcome, 'carried');
  assert.equal(out.add[0].label, 'Test St');
  const [a, b] = [out.add[0].run.path[0], out.add[0].run.path.at(-1)];
  assert.ok(b[0] <= 170 + 1e-6 || a[0] >= 230 - 1e-6, 'clear of what blocks');
  assert.ok(Math.abs((a[0] + b[0]) / 2 - 200) <= 100);
});

test('a name that cannot be set gives way with its reason, and is never put on another street', () => {
  const wanted = [{ name: 'Test St', at: [200, 0] }];
  const taken = carryNames(wanted, [], [street('Test St', 0, 600)], options([['a route list', () => true]]));
  assert.deepEqual([taken.add.length, taken.log[0].outcome, taken.log[0].reason], [0, 'gave-way', 'every stretch near it is taken by a route list']);
  const other = carryNames(wanted, [], [street('Other Ave', 0, 600)], options());
  assert.equal(other.add.length, 0);
  assert.match(other.log[0].reason, /no street here takes this name/);
  const short = carryNames(wanted, [], [street('Test St', 190, 210)], options());
  assert.match(short.log[0].reason, /too short/);
});

test('a straight bus run names both streets where the street name changes', () => {
  const sheet = sheetAt(14);
  const origin = toPx([-105, 39.75], sheet.zoom).map((v) => Math.floor(v / SIZES.sourceTile) * SIZES.sourceTile + 100);
  const at = (x, y = 0) => toLonLat([origin[0] + x, origin[1] + y], sheet.zoom);
  const road = (from, to) => ({ type: 'Feature', properties: { mode: 'bus', cls: 'c15', routes: '1', n: 1, hw: 15 },
    geometry: { type: 'LineString', coordinates: [at(from), at(to)] } });
  const stop = (x, name) => ({ type: 'Feature', properties: { id: String(x), name: `${name} & Cross Ave`, lines: '1' },
    geometry: { type: 'Point', coordinates: at(x, 3) } });
  const data = {
    routes: all([]), stations: all([]), terminals: null,
    streets: all([road(0, 166), road(166, 371)]),
    stops: all([stop(30, 'First St'), stop(75, 'First St'), stop(260, 'Second St'), stop(320, 'Second St')]),
  };
  const names = namesOn(drawSheet(data, sheet, { continuous: true }), sheet.zoom).sort((a, b) => a.at[0] - b.at[0]);
  assert.deepEqual(names.map((n) => n.name), ['First St', 'Second St']);
  assert.ok(names[0].at[0] < origin[0] + 166 && names[1].at[0] > origin[0] + 166);
});

test("a closer drawing names a street where the wider drawing did, though its own spacing would not", () => {
  const sheet = sheetAt(16);
  const origin = toPx([-105, 39.75], sheet.zoom).map((v) => Math.floor(v / SIZES.sourceTile) * SIZES.sourceTile + 8);
  const at = (x, y = 0) => toLonLat([origin[0] + x, origin[1] + 100 + y], sheet.zoom);
  const data = {
    routes: all([]), stations: all([]), terminals: null,
    streets: all([{ type: 'Feature', properties: { mode: 'bus', cls: 'c15', routes: '15', n: 1, hw: 15 }, geometry: { type: 'LineString', coordinates: [at(0), at(600)] } }]),
    stops: all([350, 480, 620].map((x, i) => ({ type: 'Feature', properties: { id: String(i), name: 'Test St & Cross Ave', lines: '15' }, geometry: { type: 'Point', coordinates: at(x, 6) } }))),
  };
  const within = SIZES.streetEvery[sheet.id] / 2;
  const old = [origin[0] + 515, origin[1] + 100];
  const wider = { zoom: 15, features: [{ type: 'Feature', properties: { kind: 'bus-street', label: 'Test St' }, geometry: { type: 'LineString', coordinates: [at(490), at(540)] } }] };
  const near = (drawn) => namesOn(drawn, sheet.zoom).filter((n) => n.name === 'Test St' && Math.hypot(n.at[0] - old[0], n.at[1] - old[1]) <= within);
  const alone = drawSheet(data, sheet, { continuous: true });
  assert.equal(near(alone).length, 0, 'the drawing alone leaves it out');
  const drawn = drawSheet(data, sheet, { continuous: true, wider });
  assert.equal(near(drawn).length, 1);
  assert.deepEqual(drawn.nameHandover.map((e) => e.outcome), ['carried']);
});

// A short street whose route list sits on the only stretch a carried name could take.
const crowded = (len, routes = '15', old = len / 2) => {
  const sheet = sheetAt(16);
  const origin = toPx([-105, 39.75], sheet.zoom).map((v) => Math.floor(v / SIZES.sourceTile) * SIZES.sourceTile + 8);
  const at = (x, y = 0) => toLonLat([origin[0] + x, origin[1] + 100 + y], sheet.zoom);
  const cuts = [];
  for (let x = 0; x < len; x += 40) cuts.push([x, Math.min(len, x + 40)]);
  const data = {
    routes: all([]), stations: all([]), terminals: null,
    streets: all(cuts.map(([a, b]) => ({ type: 'Feature', properties: { mode: 'bus', cls: 'c15', routes, n: 1, hw: 15 }, geometry: { type: 'LineString', coordinates: [at(a), at(b)] } }))),
    stops: all([-14, len + 14].map((x, i) => ({ type: 'Feature', properties: { id: String(i), name: 'Test St & Cross Ave', lines: routes }, geometry: { type: 'Point', coordinates: at(x, 6) } }))),
  };
  const wider = { zoom: 15, features: [{ type: 'Feature', properties: { kind: 'bus-street', label: 'Test St' }, geometry: { type: 'LineString', coordinates: [at(old - 25), at(old + 25)] } }] };
  const across = (f) => f.geometry.coordinates.map((c) => toPx(c, sheet.zoom)[0] - origin[0]);
  const of = (drawn, kind) => drawn.features.filter((f) => f.properties.kind === kind);
  return { alone: drawSheet(data, sheet, { continuous: true }), drawn: drawSheet(data, sheet, { continuous: true, wider }), across, of };
};

test('a route list shifts along its own line so a carried street name keeps its place', () => {
  const { alone, drawn, across, of } = crowded(120);
  assert.equal(of(alone, 'bus-street').length, 0, 'the drawing alone leaves the name out');
  assert.deepEqual(drawn.nameHandover.map((e) => [e.outcome, e.listsMoved]), [['carried', 1]]);
  assert.equal(of(drawn, 'bus-label').length, of(alone, 'bus-label').length, 'no list is dropped');
  const [was] = of(alone, 'bus-label'), [now] = of(drawn, 'bus-label'), [name] = of(drawn, 'bus-street');
  assert.equal(now.properties.label, was.properties.label);
  const lat = was.geometry.coordinates[0][1];
  assert.ok(now.geometry.coordinates.every((c) => Math.abs(c[1] - lat) <= 2e-5), 'still on its line');
  assert.notDeepEqual(across(now), across(was));
  assert.ok(across(now)[0] >= 0 && across(now).at(-1) <= 134, 'between the street\'s own stops');
  assert.ok(across(now)[0] > across(name).at(-1) || across(now).at(-1) < across(name)[0], 'clear of the name');
});

test('a route list with no other legible spot on its line stays, and the name gives way', () => {
  const { alone, drawn, of } = crowded(100);
  assert.deepEqual(of(drawn, 'bus-label'), of(alone, 'bus-label'));
  assert.equal(of(drawn, 'bus-street').length, 0);
  assert.equal(drawn.nameHandover[0].reason, 'every stretch near it is taken by a route list; no route list in the way has another legible spot on its line');
});

test('a long list with nowhere to slide stacks its rows so a carried name keeps its place', () => {
  const { alone, drawn, of } = crowded(220, '120X FF LD1 LX2');
  assert.deepEqual([of(alone, 'bus-label').length, of(alone, 'bus-street').length], [1, 0]);
  assert.deepEqual(drawn.nameHandover.map((e) => [e.outcome, e.listsStacked]), [['carried', 1]]);
  assert.deepEqual([of(drawn, 'bus-label').length, of(drawn, 'bus-stack').length, of(drawn, 'bus-street').length], [0, 1, 1]);
  assert.equal(of(drawn, 'bus-stack')[0].properties.label.replace('\n', ' '), of(alone, 'bus-label')[0].properties.label, 'every route still listed');
});

test('lists move only for a stretch nothing else holds', () => {
  let asked = 0;
  const out = carryNames([{ name: 'Test St', at: [200, 0] }], [], [street('Test St', 0, 600)],
    { ...options([['a route list', () => true], ["a stop's ring", () => true]]), makeWay: () => { asked += 1; return false; } });
  assert.deepEqual([asked, out.add.length, out.log[0].reason], [0, 0, 'every stretch near it is taken by a route list']);
});

test('a stretch a phone screen could lie along with no whole name is named, in free room only', () => {
  const placed = [{ name: 'Test St', at: [100, 0] }, { name: 'Test St', at: [700, 0] }];
  const opts = { screen: 390, width: () => 70, ok: () => true };
  const added = fillNames(placed, [street('Test St', 0, 800)], opts);
  const at = added.map((a) => (a.run.path[0][0] + a.run.path.at(-1)[0]) / 2);
  assert.equal(at.length, 1);
  assert.ok(Math.abs(at[0] - 400) <= 4, 'nearest the middle of the gap');
  assert.deepEqual(fillNames(placed, [street('Test St', 0, 800)], { ...opts, ok: () => false }), [], 'nothing where no room is free');
  assert.deepEqual(fillNames([{ name: 'Test St', at: [200, 0] }], [street('Test St', 0, 400)], opts), [], 'a short stretch is left');
  // Broken at a junction: neither way is long enough alone, the unnamed run across the break is.
  const broken = [street('Test St', 0, 300), { ...street('Test St', 460, 760), path: [[460, 40], [760, 40]] }];
  const across = fillNames([{ name: 'Test St', at: [60, 0] }, { name: 'Test St', at: [640, 40] }], broken, opts);
  assert.ok(across.length >= 1, 'named across the break');
});

// One street on a drawing, its route list set by the drawing's own spacing, laid so that a tile's edge cuts the list.
test('a route list a tile edge cuts too short to set slides along its own line', () => {
  const sheet = sheetAt(15);
  const edge = Math.ceil(toPx([-105, 39.75], sheet.zoom)[0] / SIZES.sourceTile) * SIZES.sourceTile;
  const y = toPx([-105, 39.75], sheet.zoom)[1];
  // The list of a 200 px street sits at its middle: here, on the edge itself.
  const at = (x) => toLonLat([edge - 100 + x, y], sheet.zoom);
  const data = {
    routes: all([]), stations: all([]), terminals: null, stops: all([]),
    streets: all([{ type: 'Feature', properties: { mode: 'bus', cls: 'c15', routes: '15 15L', n: 2, hw: 15 }, geometry: { type: 'LineString', coordinates: [at(0), at(200)] } }]),
  };
  const lists = drawSheet(data, sheet, { continuous: true }).features.filter((f) => f.properties.kind === 'bus-label');
  assert.equal(lists.length, 1);
  const x = lists[0].geometry.coordinates.map((c) => toPx(c, sheet.zoom)[0] - edge);
  assert.ok(Math.max(...x) <= 0.1 || Math.min(...x) >= -0.1, `whole on one side of the edge: ${x}`);
});

const built = async (name) => { try { return JSON.parse(await readFile(new URL(`../public/data/${name}`, import.meta.url), 'utf8')); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } };

test('built drawings: every street name stays on the next drawing, or the plan says why not', async (t) => {
  const plan = await built('lettering-plan.json');
  if (!plan) return t.skip('no built data');
  const drawings = [];
  for (const { id, zoom } of DRAWINGS) drawings.push({ id, zoom, ...(await built(`sheet-${id}.geojson`)) });
  const bare = (name) => name.replace(/\s+/g, ' ').replace(/^[NSEW] /, '').replace(/ (Ave|St|Blvd|Pkwy|Rd|Dr|Pl|Ct|Ln|Hwy|Cir|Way|Trl|Ter|Loop)$/, '');
  const lost = [];
  for (let i = 1; i < drawings.length; i++) {
    const [from, to] = [drawings[i - 1], drawings[i]];
    if (to.zoom <= SIZES.streetNameFrom) continue;
    const here = namesOn(to, to.zoom);
    const within = SIZES.streetEvery[sheetAt(to.zoom).id] / 2;
    for (const { name, at } of namesOn(from, to.zoom)) {
      if (here.some((n) => bare(n.name) === bare(name) && Math.hypot(n.at[0] - at[0], n.at[1] - at[1]) <= within + 0.5)) continue;
      const said = (plan.streetNames ?? []).some((e) => e.to === to.zoom && e.name === name && e.outcome === 'gave-way' && e.reason
        && Math.hypot(...toPx(e.at, to.zoom).map((v, k) => v - at[k])) <= 1);
      if (!said) lost.push(`${name} into zoom ${to.zoom}`);
    }
  }
  assert.deepEqual(lost.slice(0, 10), [], `${lost.length} names lost without a reason`);
});
