// The stop-group key's corner (#431): a corner covering a place or station name, or a
// Live alert mark, is worse than a corner covering any amount of network lines, and the
// key moves rather than hiding either. Only the key moves; names and marks never do.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  isKeyNameLayer, isKeyAlertLayer, isKeyRouteLayer, isKeyLetterLayer, isKeyShieldLayer, keyNameLayerIds, keyAlertLayerIds, keyRouteLayerIds, keyLetterLayerIds, keyShieldLayerIds,
  distinctCount, slotScore, compareSlotScores, chooseSlot, coversProtected, isGroupMarkerLayer, groupMarkerLayerIds, markerLayersLive, markerLiveFromZoom,
  stationNameShown, stationEntries, placeEntries, hallEntries, landmarkEntries, routeEntries,
  boxesIntersect, obbIntersectsRect, nameIdentity, routeIdentity, letterIdentity, countLetters, countRouteLists, shieldIdentity, countShields,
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

test('the stop-group key shows only while its letter markers are live at this zoom (#521)', () => {
  // Bands as style.js sets them for the marker layers: street squares from the
  // drawing at zoom 14, stop letters from zoom 16 (fixtures mirror those bands;
  // the rule reads them off the layers, no zoom repeated in key-slot.js/main.js).
  const layers = [
    layer('group-stop-3', 'symbol', { minzoom: 14, maxzoom: 15 }),
    layer('group-stop-3.5', 'symbol', { minzoom: 15, maxzoom: 16 }),
    layer('stop-letter-4', 'symbol', { minzoom: 16, maxzoom: 24 }),
    layer('bus-number-2.5', 'symbol', { minzoom: 13, maxzoom: 14 }),
  ];
  assert.deepEqual(groupMarkerLayerIds(layers), ['group-stop-3', 'group-stop-3.5', 'stop-letter-4']);
  assert.ok(isGroupMarkerLayer(layers[0]));
  assert.equal(markerLayersLive(layers, 13), false, 'z13: key data exists but no X/Y/Z squares are drawn');
  assert.equal(markerLayersLive(layers, 13.9), false);
  assert.equal(markerLayersLive(layers, 14), true, 'z14: the street squares appear');
  assert.equal(markerLayersLive(layers, 15.5), true);
  assert.equal(markerLayersLive(layers, 16), true, 'z16: stop letters take over');
  assert.equal(markerLayersLive([], 16), false);
  assert.equal(markerLayersLive([layer('group-stop-3', 'symbol', { minzoom: 14, layout: { visibility: 'none' } })], 15), false);
  assert.equal(markerLiveFromZoom(layers), 14, 'the threshold is the first marker band\'s own minzoom');
  assert.equal(markerLiveFromZoom([]), null);
  const main = fs.readFileSync(new URL('../public/js/sheets/main.js', import.meta.url), 'utf8');
  assert.match(main, /markerLiveFromZoom\(sheetStyle\(theme\(\), stations, colors/, 'the threshold comes from the built style, before mapStyle widens its bands');
  assert.doesNotMatch(main, /markerLayersLive\(map\.getStyle/, 'the live style\'s widened bands would always read live (job 538 pictures)');
  assert.match(main, /!keyMarkersLive\(\)\) return keyShown\(false\)/, 'placeKey hides the key below the marker threshold');
  const style = fs.readFileSync(new URL('../public/js/sheets/style.js', import.meta.url), 'utf8');
  assert.match(style, /if \(n >= 3\) \{\s*\n\s*\/\/ A lettered stop's letter on its street/, 'no street-square layer before the drawing that draws squares');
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
  assert.match(main, /import\('\.\/key-slot\.js'\)/, 'the corner scoring lives in key-slot.js (loaded dynamically after sheetsready)');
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

test('a route list whose glyphs pass under the key counts, rendered or not (tight box)', () => {
  const project = ([x, y]) => ({ x, y });
  // The page's lift beside a street of this class at size 10 (style.js numberOffset):
  // the street's half width, 1.5px of air and half the figures' height, a stack
  // half a row farther.
  const liftFor = (p, stack) => (2.19 / 2 + 1.5 + 0.36 * 10) + (stack ? (1.15 / 2) * 10 : 0);
  const line = { properties: { kind: 'bus-label', label: '19, 52', cls: 'c30' }, geometry: { type: 'LineString', coordinates: [[114, 119], [151, 143]] } };
  const stack = { properties: { kind: 'bus-stack', label: '0, 15\n38, 52', angle: 0, cls: 'c30' }, geometry: { type: 'Point', coordinates: [150, 180] } };
  const KEY = { left: 12, top: 122, right: 184, bottom: 200 };
  const [lineEntry, stackEntry] = routeEntries([line, stack], project, 10, liftFor);
  assert.ok(obbIntersectsRect(lineEntry.box, KEY), 'the label glyphs cross the key top edge at 375px');
  assert.ok(obbIntersectsRect(stackEntry.box, KEY), 'a stacked list centred in the corner counts at its lifted place');
  assert.equal(routeIdentity({ properties: { label: '19, 52' } }), lineEntry.id, 'rendered and source runs are one route list');
  assert.equal(countRouteLists([], [lineEntry], KEY), 1, 'a list the keepout suppressed under the key still counts from its source box');
  assert.equal(countRouteLists([line], [lineEntry], KEY), 1, 'rendered and source copies of one list are one list');
});

// Gate 484 (#431): at Union the 18px pad round a label's street run scored the
// clear top-left corner as covering two lists (pixels: none) over the top-right
// really cutting one, and the B disc under the key counted for nothing. Route
// scoring now uses what is drawn plus each list's own glyph box, and rail letters
// count with the names. Numbers are Union's at 375x844, measured on the live map:
// key rects (12,122)-(184,200) and (191,122)-(363,200), the "19, 52" stretch just
// below the top-left rect, the "38, 120X, ..." stretch down through the top-right.
test('gate 484: a padded-estimate hit with no drawn label scores 0 routes; a drawn label scores', () => {
  const project = ([x, y]) => ({ x, y });
  const widths = { c15: 4, c30: 2.19 }; // busStreetWidth on sheet 3
  const liftFor = (p, stack) => (widths[p.cls] / 2 + 1.5 + 0.36 * 10) + (stack ? (1.15 / 2) * 10 : 0);
  const below = { properties: { kind: 'bus-label', label: '19, 52', cls: 'c30' }, geometry: { type: 'LineString', coordinates: [[114, 207], [151, 231]] } };
  const TOPLEFT = { left: 12, top: 122, right: 184, bottom: 200 };
  const [entry] = routeEntries([below], project, 10, liftFor);
  assert.ok(!obbIntersectsRect(entry.box, TOPLEFT), 'its glyphs sit below the corner: the 18px pad round its run reached the rect, its letters do not');
  assert.equal(countRouteLists([], routeEntries([below], project, 10, liftFor), TOPLEFT), 0, 'no drawn label and no glyph box in the corner: 0 routes');
  assert.equal(countRouteLists([below], [], TOPLEFT), 1, 'a rendered label meeting the corner counts, drawn or from source alone');
});

test('gate 484: Union top-left wins over top-right, which cuts a list and covers B', () => {
  const project = ([x, y]) => ({ x, y });
  const widths = { c15: 4, c30: 2.19 };
  const liftFor = (p, stack) => (widths[p.cls] / 2 + 1.5 + 0.36 * 10) + (stack ? (1.15 / 2) * 10 : 0);
  const feat = (label, cls, coordinates) => ({ properties: { kind: 'bus-label', label, cls }, geometry: { type: 'LineString', coordinates } });
  const near = feat('19, 52', 'c30', [[114, 207], [151, 231]]); // glyphs just below the top-left rect
  const cut = feat('38, 120X, FF, LD1, LX2, RX', 'c15', [[320, 56], [322, 135], [329, 214]]); // down through the top-right rect
  const entries = routeEntries([near, cut], project, 10, liftFor);
  const TOPLEFT = { left: 12, top: 122, right: 184, bottom: 200 };
  const TOPRIGHT = { left: 191, top: 122, right: 363, bottom: 200 };
  // As drawn with the key in the top-right (before): the cut list is held off by
  // the key's keepout (rendered: none there), the B disc still draws (its layer
  // allows overlap) and "19, 52" meets the top-left rect's edge in the query.
  const bDisc = { layer: { id: 'letter-3' }, properties: { route: 'B', px: '-1.36,0.44' }, geometry: { type: 'Point', coordinates: [-104.996, 39.763] } };
  const scores = {
    'top-left': { names: 0, marks: 0, letters: 0, routes: countRouteLists([near], entries, TOPLEFT), network: 5 },
    'top-right': { names: 0, marks: 0, letters: countLetters([bDisc]), routes: countRouteLists([], entries, TOPRIGHT), network: 5 },
  };
  assert.equal(scores['top-right'].routes, 1, 'the suppressed list still counts against the corner it is cut in, from its glyph box');
  assert.equal(scores['top-right'].letters, 1, 'the B disc under the key counts with the names');
  assert.equal(chooseSlot(['top-right', 'top-left'], (s) => scores[s]), 'top-left', 'the clear corner wins: no letter covered, where the other cuts a list and covers B');
  assert.ok(coversProtected(scores['top-right']), 'a settled corner over B is given up');
});

test('rail letters are a protected tier of their own, as drawn', () => {
  const layers = [
    layer('letter-3'), layer('letter-chip-3'), layer('letter-2.5'),
    layer('letter-disc-3', 'circle'), layer('bus-number-3'), layer('name-3'),
    layer('letter-3', 'symbol', { layout: { visibility: 'none' } }),
  ];
  assert.deepEqual(keyLetterLayerIds(layers), ['letter-3', 'letter-chip-3', 'letter-2.5']);
  assert.ok(isKeyLetterLayer(layer('letter-chip-0')));
  assert.ok(!isKeyLetterLayer(layer('letter-disc-3', 'circle')));
  const b = { layer: { id: 'letter-3' }, properties: { route: 'B', px: '-1.36,0.44' }, geometry: { type: 'Point', coordinates: [292, 137] } };
  const n = { layer: { id: 'letter-3' }, properties: { route: 'N', px: '3.21,1.55' }, geometry: { type: 'Point', coordinates: [346, 245] } };
  assert.equal(countLetters([b, { ...b }, n]), 2, 'one disc from two tiles is one letter; another disc is another');
  assert.equal(letterIdentity(b), letterIdentity({ ...b }));
  const clearBusy = slotScore({ network: 999, names: 0, marks: 0, letters: 0, routes: 0 });
  const letterOnly = slotScore({ network: 0, names: 0, marks: 0, letters: 1, routes: 0 });
  assert.ok(compareSlotScores(clearBusy, letterOnly) < 0, 'covering a rail letter loses to covering none, however much network');
  assert.equal(coversProtected({ names: 0, marks: 0, letters: 1 }), true, 'a settled corner over a letter is re-chosen');
});

test('express shields count in corner scoring, below route lists (#502)', () => {
  const layers = [
    layer('express-shield-3'), layer('express-shield-2.5'),
    layer('bus-number-3'), layer('name-3'), layer('letter-3'),
    layer('express-shield-3', 'symbol', { layout: { visibility: 'none' } }),
  ];
  assert.deepEqual(keyShieldLayerIds(layers), ['express-shield-3', 'express-shield-2.5']);
  assert.ok(isKeyShieldLayer(layer('express-shield-3')));
  assert.ok(!isKeyShieldLayer(layer('express-3')));
  const ff = { layer: { id: 'express-shield-3' }, properties: { shield: 'FF', kind: 'bus' }, geometry: { type: 'LineString', coordinates: [[0, 0], [10, 10]] } };
  const lx = { layer: { id: 'express-shield-3' }, properties: { shield: 'LX', kind: 'bus' }, geometry: { type: 'LineString', coordinates: [[20, 20], [30, 30]] } };
  assert.equal(countShields([ff, { ...ff }, lx]), 2, 'one shield from two tiles is one shield; another street is another');
  assert.equal(shieldIdentity(ff), shieldIdentity({ ...ff }));
  const clearBusy = slotScore({ network: 999, names: 0, marks: 0, letters: 0, shields: 0, routes: 0 });
  const shieldOnly = slotScore({ network: 0, names: 0, marks: 0, letters: 0, shields: 1, routes: 0 });
  assert.ok(compareSlotScores(clearBusy, shieldOnly) < 0, 'covering an express shield loses to covering none, however much network');
  const routeOnly = slotScore({ network: 0, names: 0, marks: 0, letters: 0, shields: 0, routes: 1 });
  assert.ok(compareSlotScores(routeOnly, shieldOnly) > 0, 'a route list outranks a shield (#502 Union gate: the only shield-free corner cut the 38/120X list, which names the same routes)');
  assert.equal(coversProtected({ names: 0, marks: 0, letters: 0, shields: 1 }), true, 'a settled corner over a shield is re-chosen');
  const scores = {
    'top-left': { names: 0, marks: 0, letters: 0, shields: countShields([ff]), routes: 0, network: 5 },
    'bottom-left': { names: 0, marks: 0, letters: 0, shields: 0, routes: 0, network: 50 },
  };
  assert.equal(chooseSlot(['top-left', 'bottom-left'], (s) => scores[s]), 'bottom-left', 'the shield-free corner wins over the busier one');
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
  assert.match(main, /keyLetterLayerIds\(/, 'rail letters join the count, as drawn');
  assert.match(main, /countLetters\(map\.queryRenderedFeatures/, 'letters are counted from rendered features');
  assert.match(main, /keyShieldLayerIds\(/, 'express shields join the count (#502)');
  assert.match(main, /countShields\(map\.queryRenderedFeatures/, 'shields are counted from rendered features, as drawn');
  assert.match(main, /countRouteLists\(routeIds\.length \? map\.queryRenderedFeatures/, 'route lists are counted from rendered features first');
  assert.ok(!main.includes('polylineIntersectsRect'), 'no padded street run scores a corner any more (gate 484)');
  assert.match(main, /querySourceFeatures\(source,/, 'station/hall/route boxes come from source features, not the rendered frame');
  assert.match(main, /function slotSourceEntries\(\)/, 'source boxes are built once per settling, from the sheet source');
  assert.match(main, /for \(const slot of SLOTS\) enqueueSettle\(/, 'each key corner is its own settle step (#1084)');
  const moving = main.slice(main.indexOf('function keyMoving'), main.indexOf('function placeKey'));
  assert.ok(!moving.includes('slotScores'), 'no symbol or source queries while the map moves');
  assert.match(main, /map\.on\('moveend', placeKey\)/);
  assert.match(main, /map\.on\('idle', placeKey\)/);
});
