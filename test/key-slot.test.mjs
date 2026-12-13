// The stop-group key's corner (#431): a corner covering a place or station name, or a
// Live alert mark, is worse than a corner covering any amount of network lines, and the
// key moves rather than hiding either. Only the key moves; names and marks never do.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  isKeyNameLayer, isKeyAlertLayer, isKeyRouteLayer, keyNameLayerIds, keyAlertLayerIds, keyRouteLayerIds,
  distinctCount, slotScore, compareSlotScores, chooseSlot, coversProtected,
  stationNameShown, stationEntries, placeEntries, hallEntries, landmarkEntries, routeEntries,
  boxesIntersect, polylineIntersectsRect, nameIdentity, routeIdentity,
} from '../public/js/sheets/key-slot.js';

const layer = (id, type = 'symbol', extra = {}) => ({ id, type, layout: {}, ...extra });

test('the names the key keeps clear are place, station, hall and landmark names, as drawn', () => {
  const layers = [
    layer('place-3'), layer('name-3'), layer('hall-label-3'), layer('landmark-1'),
    layer('place-1.5'), layer('name-0'),
    // Not place names: streets, route numbers, line letters, keep-off marks, grounds.
    layer('street-name-3'), layer('bus-number-3'), layer('bus-street-3'), layer('letter-3'),
    layer('keep-off-bus-3'), layer('landmark', 'fill'), layer('landmark-airport', 'fill'),
    layer('place-3', 'symbol', { layout: { visibility: 'none' } }),
    layer('rail-3', 'line'),
  ];
  assert.deepEqual(keyNameLayerIds(layers), ['place-3', 'name-3', 'hall-label-3', 'landmark-1', 'place-1.5', 'name-0']);
  assert.ok(isKeyNameLayer(layer('name-4')));
  assert.ok(!isKeyNameLayer(layer('street-name-4')));
});

test("Live alert marks count, vehicles and Go markers do not move for the key", () => {
  const layers = [
    layer('live-alert-closed'), layer('live-alert-elevator'),
    layer('live-alert-routes-3'), layer('live-alert-routes-place-3'),
    layer('live-buses'), layer('live-trains'), layer('live-go-pill'), layer('live-go-tip'),
    layer('live-alert-closed', 'symbol', { layout: { visibility: 'none' } }),
  ];
  assert.deepEqual(keyAlertLayerIds(layers), ['live-alert-closed', 'live-alert-elevator', 'live-alert-routes-3', 'live-alert-routes-place-3']);
  assert.ok(isKeyAlertLayer(layer('live-alert-closed')));
  assert.ok(!isKeyAlertLayer(layer('live-buses')));
});

test('one drawn name or mark counted once, however many tiles the query came from', () => {
  const empower = { layer: { id: 'name-3' }, properties: { name: 'Empower Field at Mile High', nid: '14.0' }, geometry: { type: 'Point', coordinates: [-105.0132, 39.7436] } };
  const arapahoe = { layer: { id: 'place-3' }, properties: { name: 'Arapahoe Square' }, geometry: { type: 'Point', coordinates: [-104.9884, 39.7524] } };
  const closed = { layer: { id: 'live-alert-closed' }, properties: { kind: 'closed' }, geometry: { type: 'Point', coordinates: [-104.9898, 39.7483] } };
  assert.equal(distinctCount([empower, { ...empower }]), 1, 'the same name from two tiles is one name');
  assert.equal(distinctCount([empower, arapahoe, closed]), 3);
  assert.equal(distinctCount([]), 0);
  assert.equal(distinctCount(undefined), 0);
});

test('covering a name or a Live mark loses to covering none, however much network the other corner covers', () => {
  const busyClear = slotScore({ network: 999, names: 0, marks: 0 });
  const emptyName = slotScore({ network: 0, names: 1, marks: 0 });
  const emptyMark = slotScore({ network: 0, names: 0, marks: 1 });
  assert.ok(compareSlotScores(busyClear, emptyName) < 0);
  assert.ok(compareSlotScores(busyClear, emptyMark) < 0);
  assert.equal(compareSlotScores(emptyName, emptyMark), 0, 'a name and a mark weigh the same: both are facts the rider needs');
  // Between two covering corners, the least protected wins before network is counted.
  assert.ok(compareSlotScores(slotScore({ network: 50, names: 1 }), slotScore({ network: 0, names: 2 })) < 0);
});

test('chooseSlot picks a free corner over a covering one, and the earliest on a tie', () => {
  const scores = {
    'top-right': { network: 2, names: 1, marks: 0 }, // covers Arapahoe Square
    'top-left': { network: 40, names: 0, marks: 0 },
    'bottom-right': { network: 0, names: 0, marks: 1 }, // covers a closure mark
    'bottom-left': { network: 3, names: 0, marks: 0 },
  };
  assert.equal(chooseSlot(['top-right', 'top-left', 'bottom-right', 'bottom-left'], (s) => scores[s]), 'bottom-left');
  assert.equal(chooseSlot(['top-right', 'top-left'], (s) => scores[s]), 'top-left');
  // No corner free of names/marks: the least-covering corner still wins (documented behaviour).
  assert.equal(chooseSlot(['top-right', 'bottom-right'], (s) => scores[s]), 'bottom-right', 'tie on protected: less network wins');
  assert.equal(chooseSlot([], (s) => scores[s]), null);
});

test('a settled corner covering a name or a mark is not kept', () => {
  assert.equal(coversProtected({ names: 0, marks: 0 }), false);
  assert.equal(coversProtected({ names: 1, marks: 0 }), true);
  assert.equal(coversProtected({ names: 0, marks: 1 }), true);
});

test('main.js scores corners with names and alert marks, as actually drawn', () => {
  const main = fs.readFileSync(new URL('../public/js/sheets/main.js', import.meta.url), 'utf8');
  assert.match(main, /from '\.\/key-slot\.js'/, 'the corner scoring lives in key-slot.js');
  assert.match(main, /keyNameLayerIds\(/, 'place and station names join the count');
  assert.match(main, /keyAlertLayerIds\(/, 'Live alert marks join the count');
  assert.match(main, /coversProtected\(scores/, 'a corner the map has slid a name or mark under is given up on settling');
  assert.match(main, /chooseSlot\(free,/, 'the least-covering free corner is chosen, protected first');
});

// Gate 482 round 2 (#431): a name already dropped under the key (#435 filter /
// #366 keepout marks) must still count against that corner, from its source box,
// and route-number lists steer the key below names/marks.

test('route-number layers are a protected tier of their own, below names and marks', () => {
  const layers = [
    layer('bus-number-3'), layer('bus-stack-3'), layer('picked-number-3'), layer('picked-stack-3'),
    layer('bus-street-3'), layer('street-name-3'), layer('live-buses'),
    layer('bus-number-3', 'symbol', { layout: { visibility: 'none' } }),
  ];
  assert.deepEqual(keyRouteLayerIds(layers), ['bus-number-3', 'bus-stack-3', 'picked-number-3', 'picked-stack-3']);
  assert.ok(isKeyRouteLayer(layer('bus-stack-2.5')));
  assert.ok(!isKeyRouteLayer(layer('bus-street-3')));
});

test('ranking: names and marks first, then route numbers, then network', () => {
  const clearBusy = slotScore({ network: 999, names: 0, marks: 0, routes: 0 });
  const routeOnly = slotScore({ network: 0, names: 0, marks: 0, routes: 1 });
  const nameOnly = slotScore({ network: 0, names: 1, marks: 0, routes: 0 });
  assert.ok(compareSlotScores(clearBusy, routeOnly) < 0, 'covering no route list beats covering one, however much network');
  assert.ok(compareSlotScores(routeOnly, nameOnly) < 0, 'names and marks outrank route numbers');
  const scores = {
    'top-left': { network: 0, names: 0, marks: 0, routes: 1 }, // "19, 52" under the key
    'bottom-left': { network: 500, names: 0, marks: 0, routes: 0 },
  };
  assert.equal(chooseSlot(['top-left', 'bottom-left'], (s) => scores[s]), 'bottom-left');
  assert.equal(coversProtected({ names: 0, marks: 0, routes: 1 }), true, 'a settled corner over a route list is re-chosen');
  assert.equal(coversProtected({ names: 0, marks: 0, routes: 0 }), false);
});

test('a station name shows only in the place the layer filter picks (namePlace)', () => {
  const primary = { under: '|28|', railUnder: '|A|' };
  assert.ok(stationNameShown(primary, {}));
  assert.ok(!stationNameShown(primary, { bus: '28' }), 'gives way to a picked bus route running under it');
  assert.ok(!stationNameShown(primary, { rail: 'A' }));
  const alt = { alt: '|28|', railAlt: '|A|' };
  assert.ok(!stationNameShown(alt, {}), 'an alternate place shows only for the pick it names');
  assert.ok(stationNameShown(alt, { bus: '28', rail: 'A' }));
  assert.ok(!stationNameShown({ edge: 'x' }, {}), 'edge alternates never show');
});

test('a station name hidden by the key itself still counts against its corner (bx box)', () => {
  // Mirrors the pan case: point projected to (100, 170), measured box from the build.
  const at = () => ({ x: 100, y: 170 });
  const name = { properties: { nid: '0.0', name: 'Union Station', bx: '-60,-40,-10,-10' }, geometry: { type: 'Point', coordinates: [-105, 39.75] } };
  const alt = { properties: { nid: '0.1', name: 'Union Station', bx: '-60,-40,-10,-10', alt: '|28|' }, geometry: { type: 'Point', coordinates: [-105, 39.75] } };
  const KEY = { left: 12, top: 122, right: 184, bottom: 200 };
  const entries = stationEntries([name, { ...name }, alt], at, {});
  assert.equal(entries.length, 1, 'tiles duplicate a name once; the unpicked alternate does not show');
  assert.ok(boxesIntersect(entries[0].box, KEY), 'its measured box runs under the key rect though nothing is rendered there');
  assert.equal(nameIdentity({ layer: { id: 'name-3' }, properties: name.properties, geometry: name.geometry }), entries[0].id, 'source and rendered name are one identity');
  assert.ok(!boxesIntersect(entries[0].box, { left: 200, top: 400, right: 300, bottom: 500 }));
});

test('a place name dropped by the keepout marks counts from its source point and size', () => {
  const at = () => ({ x: 103, y: 160 });
  const riverfront = { properties: { name: 'Riverfront', class: 'neighbourhood', rank: 21 }, geometry: { type: 'Point', coordinates: [-105.002, 39.755] } };
  const KEY = { left: 12, top: 122, right: 184, bottom: 200 };
  const entries = placeEntries([riverfront, { ...riverfront }], at, { sizeFor: () => ({ size: 10, spacing: 0.22 }), named: new Set() });
  assert.equal(entries.length, 1, 'one place, however many tiles carry it');
  assert.ok(boxesIntersect(entries[0].box, KEY));
  const named = placeEntries([{ properties: { name: 'union station north', class: 'neighbourhood', rank: 41 }, geometry: riverfront.geometry }], at, { sizeFor: () => ({ size: 10, spacing: 0.22 }), named: new Set(['UNION STATION NORTH']) });
  assert.equal(named.length, 0, 'a place sharing a station name is not lettered twice, so it is not counted');
});

test('a route list whose run passes under the key counts, rendered or not', () => {
  const project = ([x, y]) => ({ x, y });
  const line = { properties: { kind: 'bus-label', label: '19, 52' }, geometry: { type: 'LineString', coordinates: [[114, 119], [151, 143]] } };
  const stack = { properties: { kind: 'bus-stack', label: '0, 15\n38, 52', angle: 0 }, geometry: { type: 'Point', coordinates: [150, 180] } };
  const KEY = { left: 12, top: 122, right: 184, bottom: 200 };
  const [lineEntry, stackEntry] = routeEntries([line, stack], project, 10);
  assert.ok(polylineIntersectsRect(lineEntry.points, KEY, 18), 'the label run crosses the key top edge at 375px');
  assert.ok(boxesIntersect(stackEntry.box, KEY), 'a stacked list centred in the corner counts');
  assert.equal(routeIdentity({ properties: { label: '19, 52' } }), lineEntry.id, 'rendered and source runs are one route list');
  assert.ok(polylineIntersectsRect([{ x: 122, y: 207 }, { x: 158, y: 231 }], KEY, 18), 'the run just below the key at 390px, glyphs beside the street, still counts');
  assert.ok(!polylineIntersectsRect([{ x: 122, y: 240 }, { x: 158, y: 260 }], KEY, 18));
});

test('hall and landmark names count from their source points, clear air included', () => {
  const at = () => ({ x: 150, y: 160 });
  const halls = hallEntries([{ properties: { text: 'Civic Center', r: 10 }, geometry: { type: 'Point', coordinates: [0, 0] } }], at, 11);
  assert.ok(boxesIntersect(halls[0].box, { left: 12, top: 122, right: 184, bottom: 200 }));
  const marks = landmarkEntries([{ properties: { name: 'Somewhere', tier: 1 }, geometry: { type: 'Point', coordinates: [0, 0] } }], at);
  assert.ok(boxesIntersect(marks[0].box, { left: 12, top: 122, right: 184, bottom: 200 }));
  assert.ok(!boxesIntersect(marks[0].box, { left: 300, top: 400, right: 360, bottom: 460 }));
});

test('main.js scores corners from source boxes (hidden names count) plus rendered, on settling only', () => {
  const main = fs.readFileSync(new URL('../public/js/sheets/main.js', import.meta.url), 'utf8');
  for (const call of ['stationEntries(', 'placeEntries(', 'hallEntries(', 'landmarkEntries(', 'routeEntries(', 'slotScores(']) {
    assert.ok(main.includes(call), call);
  }
  assert.match(main, /querySourceFeatures\(source,/, 'station/hall/route boxes come from source features, not the rendered frame');
  assert.match(main, /function slotSourceEntries\(\)/, 'source boxes are built once per settling, from the sheet source');
  const moving = main.slice(main.indexOf('function keyMoving'), main.indexOf('function placeKey'));
  assert.ok(!moving.includes('slotScores'), 'no symbol or source queries while the map moves');
  assert.match(main, /map\.on\('moveend', placeKey\)/);
  assert.match(main, /map\.on\('idle', placeKey\)/);
});
