// The base map's place names (#235, plan #129 step 4). Every rule the
// placement adds has a case here: the ground is read once per name and point,
// a name keeps the first zoom its tiles carry it at, it holds one ground
// position from that zoom inward, it gives way to the labels a drawing already
// has, and the plan check catches an overlap or a name that goes while zooming
// in. The names are the committed ground's (basemap/), so these run without a
// data build; the drawing tests skip when public/data is not built.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { readPack } from '../scripts/lib/basemap.mjs';
import { ALL_PLACE_CLASSES, GROUND_NAME_CONTRACT, GROUND_NAME_PRIORITY, PLACE_CLASSES, PLACE_SIDES, Room, chainPlaces, checkPlan, drawingsNeeded, groundNameAdapter, groundNameCandidates, groundNameObstacles, inwardSides, markSharedStations, nameBox, placeBaseNames, placeId, planOf, readPlaces, intermediateFrames, roomOfPlan, roomOfSheet, sideBox } from '../scripts/lib/basenames.mjs';
import { SHEETS, toLonLat, toPx } from '../scripts/lib/sheets.mjs';
import { PLACE_SIZE } from '../public/js/sheets/style.js';

const pack = await readPack();
const noGround = pack ? false : 'NO GROUND: basemap/ has no tiles; run "npm run build:basemap" to run this test';
const ground = pack ? readPlaces(pack) : { names: [], counts: {}, deepZoom: 14 };
const names = ground.names.map((r) => ({ ...r, id: placeId(r) }));

const sheetAt = (zoom) => SHEETS.find((s) => s.zoom === zoom);
const hasData = (sheet) => existsSync(new URL(`../public/data/sheet-${sheet.id}.geojson`, import.meta.url));
const drawnAt = (sheet) => JSON.parse(readFileSync(new URL(`../public/data/sheet-${sheet.id}.geojson`, import.meta.url), 'utf8'));
const framesFor = (sheets) => sheets.map((sheet) => ({ zoom: sheet.zoom, size: PLACE_SIZE[sheet.id], room: roomOfSheet(drawnAt(sheet), sheet) }));

test('the ground is read once per name and point, at every class the page letters', { skip: noGround }, () => {
  const deepest = ground.deepZoom;
  assert.ok(names.length > 250, `${names.length} names at the deepest zoom; the ground holds hundreds`);
  assert.equal(names.length, ground.counts[deepest].names, 'one record for every unique name and point');
  assert.equal(new Set(names.map((n) => n.id)).size, names.length, 'ids are unique');
  for (const n of names) {
    assert.ok(PLACE_CLASSES.includes(n.cls), `${n.name}: ${n.cls} is a class the page letters`);
    assert.ok(!/historic district/i.test(n.name), `${n.name}: a register entry is not a place name`);
    assert.equal(n.text, undefined, 'the raw record, not the plan');
    assert.ok(Number.isFinite(n.rank), `${n.name}: rank is a number`);
  }
  const classes = new Set(names.map((n) => n.cls));
  assert.deepEqual([...classes].sort(), [...PLACE_CLASSES].sort(), 'all three classes are here today');
});

test('a name keeps the first zoom the tiles carry it at', { skip: noGround }, () => {
  const deep = ground.deepZoom;
  const shallow = Math.min(...Object.keys(ground.counts).map(Number));
  assert.ok(shallow < deep, `${shallow} and ${deep}: the ground holds more than one zoom`);
  const early = names.filter((n) => n.from === shallow);
  assert.equal(early.length, ground.counts[shallow].names, 'every name at the shallow zoom is one record at the deep one');
  assert.ok(early.every((n) => n.cls === 'suburb'), 'the shallow zoom holds districts only, in this ground');
  for (const n of names) assert.ok(n.from >= shallow && n.from <= deep, `${n.name}: from ${n.from}`);
});

test('a name takes its point, and gives way to a route list there', { skip: noGround }, () => {
  const sheet = sheetAt(14);
  const name = names.find((n) => n.name === 'Baker') ?? names[0];
  const size = PLACE_SIZE[sheet.id];
  const room = new Room();
  const there = toPx(name.at, sheet.zoom);
  // A route list planted across the name's own point: the name must move.
  const list = [there[0] - 30, there[1] - 3, there[0] + 30, there[1] + 3];
  room.add(list);
  const frame = { zoom: sheet.zoom, size, room };
  const out = placeBaseNames([name], [frame]);
  assert.equal(out.names.length, 1);
  const placed = out.names[0];
  assert.ok(placed.moved > 0, `moved ${placed.moved} m`);
  const box = nameBox(name.name.toUpperCase(), placed.at, sheet.zoom, size);
  assert.ok(!(box[0] < list[2] && list[0] < box[2] && box[1] < list[3] && list[1] < box[3]), 'clear of the list');
});

test('a wide name near its whole-district frame keeps its text inward (#1099)', () => {
  const zoom = 10, size = 10;
  const at = [-105.0, 39.75];
  const [x, y] = toPx(at, zoom);
  // A frame whose west edge is 5 px east of the point: a centred name crosses it.
  const west = toLonLat([x - 5, y], zoom)[0];
  const frame = [west, toLonLat([x, y + 300], zoom)[1], toLonLat([x + 300, y], zoom)[0], toLonLat([x, y - 300], zoom)[1]];
  const name = { name: 'Boulder', cls: 'city', rank: 7, from: zoom, at, id: 'place:city:boulder:0,0' };
  const base = { zoom, size, classes: ['city', 'town'], frame };
  // 'left' sets the text to the right of the point, inward from the west edge;
  // a side across the text fits too, ordered after the inward ones.
  const framePx = [x - 5, y - 300, x + 300, y + 300];
  assert.deepEqual(inwardSides('BOULDER', at, zoom, size, framePx), ['left', 'top-left', 'bottom-left']);
  assert.deepEqual(inwardSides('BOULDER', at, zoom, size, [x - 300, y - 300, x + 300, y + 300]), []);
  const out = placeBaseNames([name], [{ ...base, room: new Room() }]);
  assert.equal(out.names.length, 1);
  assert.equal(out.names[0].side, 'left', 'the side points inward from the crossed edge');
  assert.equal(out.names[0].moved, 0, 'the point itself is kept');
  // With the inward text taken, the name is not dropped: it moves to keep the
  // inward side, which is what keeps a largest city's name whole on the screen.
  const room = new Room();
  room.add([x + 6, y - size, x + 120, y + size]);
  const blocked = placeBaseNames([name], [{ ...base, room }]);
  assert.equal(blocked.names.length, 1);
  assert.ok(['left', 'top-left', 'bottom-left'].includes(blocked.names[0].side), `side ${blocked.names[0].side} points inward`);
  assert.ok(blocked.names[0].moved > 0, `moved ${blocked.names[0].moved} m`);
  // A name that is not a largest city keeps the old order: here the centre.
  const small = { ...name, cls: 'town', rank: 20 };
  const plain = placeBaseNames([small], [{ ...base, room: new Room() }]);
  assert.equal(plain.names[0].side, 'center');
});

test('a name keeps one ground position from its first zoom inward', { skip: noGround }, () => {
  const sheet = sheetAt(14);
  const size = PLACE_SIZE[sheet.id];
  const frames = [
    { zoom: sheet.zoom, size, room: new Room() },
    { zoom: 16, size, room: new Room() },
  ];
  const out = placeBaseNames(names.slice(0, 40), frames);
  assert.equal(out.dropped.length, 0);
  for (const n of out.names) {
    assert.equal(n.from, sheet.zoom);
    assert.equal(n.to, 16, 'it is there at the closest drawing too');
    assert.ok(n.at[0] === n.at[0] && n.at[1] === n.at[1], 'a real point');
  }
  // The same ground position at both drawings: the plan has one `at` per name.
  const plan = planOf({ ...out, frames, source: {} });
  for (const n of plan.names) assert.ok(Array.isArray(n.at) && n.at.length === 2);
});

test('a name with no room anywhere does not show at all', { skip: noGround }, () => {
  const sheet = sheetAt(14);
  const size = PLACE_SIZE[sheet.id];
  const room = new Room();
  const [x, y] = toPx(names[0].at, sheet.zoom);
  // Room taken all around the point, past the furthest move: every candidate hits.
  room.add([x - 500, y - 500, x + 500, y + 500]);
  const out = placeBaseNames([names[0]], [{ zoom: sheet.zoom, size, room }]);
  assert.equal(out.names.length, 0);
  assert.equal(out.dropped.length, 1);
});

test('placement is the same every time', { skip: noGround }, () => {
  const sheet = sheetAt(14);
  const size = PLACE_SIZE[sheet.id];
  const run = () => placeBaseNames(names.slice(0, 60), [{ zoom: sheet.zoom, size, room: new Room() }]).names.map((n) => `${n.id}@${n.at.join(',')}`);
  assert.deepEqual(run(), run());
});

test('the plan check catches an overlap and a name that goes while zooming in', { skip: noGround }, () => {
  const at = names[0].at;
  const base = {
    frames: [{ zoom: 14, size: 10 }, { zoom: 16, size: 10.5 }],
    names: [
      { id: 'a', text: 'BAKER', at, from: 14, to: 16 },
      { id: 'b', text: 'BAKER', at, from: 14, to: 16 },
    ],
  };
  const overlap = checkPlan(base);
  assert.ok(overlap.some((p) => p.includes('overlaps')), overlap.join('; '));
  assert.equal(checkPlan({ ...base, names: base.names.slice(0, 1) }).length, 0, 'one name is fine');
  const gone = checkPlan({ ...base, names: [{ ...base.names[0], to: 14 }] });
  assert.ok(gone.some((p) => p.includes('zooms on to 16')), gone.join('; '));
  const twice = checkPlan({ ...base, names: [base.names[0], { ...base.names[0], at: at.map((v) => v + 0.01) }] });
  assert.ok(twice.some((p) => p.includes('id used twice')), twice.join('; '));
});

test('a name is checked only on the drawings that letter its class (#235)', () => {
  const area = ['suburb', 'quarter', 'neighbourhood'];
  const city = { name: 'Denver', cls: 'city', rank: 1, at: [-104.99, 39.74], from: 8 };
  const hood = { name: 'Baker', cls: 'neighbourhood', rank: 1, at: [-104.98, 39.72], from: 14 };
  const blocked = (at, zoom) => {
    const [x, y] = toPx(at, zoom);
    const room = new Room();
    room.add([x - 500, y - 500, x + 500, y + 500]);
    return room;
  };
  // The close drawing is fully blocked: a city never reaches it, so it places.
  const cityOut = placeBaseNames([city], [
    { zoom: 12, size: 10, classes: ['city', 'town'], room: new Room() },
    { zoom: 13, size: 10, classes: area, room: blocked(city.at, 13) },
  ]);
  assert.equal(cityOut.names.length, 1);
  assert.equal(cityOut.names[0].to, 12, 'a city stops at the last drawing that letters it');
  // The wide drawing is fully blocked: a neighbourhood arrives after it.
  const hoodOut = placeBaseNames([hood], [
    { zoom: 12, size: 10, classes: ['city', 'town'], room: blocked(hood.at, 12) },
    { zoom: 14, size: 10, classes: area, room: new Room() },
  ]);
  assert.equal(hoodOut.names.length, 1);
  assert.equal(hoodOut.names[0].from, 14);
});

test('the plan check holds a name only to the closest drawing that letters its class', () => {
  const area = ['suburb', 'quarter', 'neighbourhood'];
  const frames = [
    { zoom: 12, size: 10, classes: ['city', 'town'] },
    { zoom: 13, size: 10, classes: area },
  ];
  const city = { id: 'c', cls: 'city', text: 'DENVER', at: [-104.99, 39.74], from: 8, to: 12 };
  assert.deepEqual(checkPlan({ frames, names: [city] }), []);
  const short = checkPlan({ frames, names: [{ ...city, to: 11 }] });
  assert.ok(short.some((p) => p.includes('lettered on to 12')), short.join('; '));
  const hood = { id: 'h', cls: 'neighbourhood', text: 'BAKER', at: [-104.98, 39.72], from: 13, to: 13 };
  assert.deepEqual(checkPlan({ frames, names: [hood] }), []);
});

test('the plan records which classes each drawing letters', () => {
  const frames = [{ zoom: 12, size: 10, classes: ['city', 'town'] }, { zoom: 13, size: 10, classes: ['suburb', 'quarter', 'neighbourhood'] }];
  const plan = planOf({ names: [], frames, source: {} });
  assert.deepEqual(plan.frames.map((f) => f.classes), [['city', 'town'], ['suburb', 'quarter', 'neighbourhood']]);
});

test('the drawing\'s own route lists, street names and station names are the room', { skip: noGround || !hasData(sheetAt(14)) }, () => {
  const sheet = sheetAt(14);
  const drawn = drawnAt(sheet);
  const room = roomOfSheet(drawn, sheet);
  assert.ok(room.all.length > 10000, `${room.all.length} boxes: a dense drawing`);
  const list = drawn.features.find((f) => f.properties.kind === 'bus-label');
  const mid = list.geometry.coordinates[Math.floor(list.geometry.coordinates.length / 2)];
  const name = names[0];
  const [x, y] = toPx(mid, sheet.zoom);
  assert.ok(room.hits([x - 2, y - 2, x + 2, y + 2]), 'a route list takes room on its stretch');
  const frame = { zoom: sheet.zoom, size: PLACE_SIZE[sheet.id], room };
  const out = placeBaseNames([{ ...name, at: mid }], [frame]);
  assert.equal(out.names.length, 1, 'the name finds room near the list');
  assert.ok(out.names[0].moved > 0);
});

test('every name fits on the built drawings, and the plan checks', { skip: noGround || !hasData(sheetAt(14)) }, () => {
  const sheets = SHEETS.filter((s) => s.zoom >= Math.min(...Object.keys(ground.counts).map(Number)) && hasData(s));
  const frames = framesFor(sheets);
  const out = placeBaseNames(names, frames);
  assert.equal(out.dropped.length, 0, `${out.dropped.length} names with no room`);
  const plan = planOf({ ...out, frames, source: {} });
  assert.deepEqual(checkPlan(plan), []);
  assert.equal(plan.names.length, names.length);
});

test('a place the tiles moved by a few pixels is still one place back to its first zoom', () => {
  const rec = (zoom, [x, y]) => ({ name: 'Park Hill', cls: 'suburb', rank: 1, zoom, at: toLonLat([toPx([-104.9, 39.75], zoom)[0] + x, toPx([-104.9, 39.75], zoom)[1] + y], zoom) });
  // 3 px apart at zoom 12, 1.5 px at 11: past the old one-pixel reach, still the same place.
  const { names } = chainPlaces([rec(12, [0, 0]), rec(11, [3 / 2, 0]), rec(10, [3 / 4 * 3, 0])]);
  assert.equal(names.length, 1);
  assert.equal(names[0].from, 10);
});

test('two places with one name and one point-pair stay two, each with its own first zoom', () => {
  const rec = (zoom, [x, y]) => ({ name: 'Union', cls: 'suburb', rank: 1, zoom, at: toLonLat([toPx([-104.9, 39.75], zoom)[0] + x, toPx([-104.9, 39.75], zoom)[1] + y], zoom) });
  // Two same-name places 2 px apart at the deepest zoom; only one of them is carried to zoom 11.
  const { names } = chainPlaces([rec(12, [0, 0]), rec(12, [2, 0]), rec(11, [1, 0])]);
  assert.equal(names.length, 2);
  assert.deepEqual(names.map((n) => n.from).sort(), [11, 12], 'one place is not claimed by both');
});

test('the common plan records one centre and side per place, cities and towns included (#331)', { skip: noGround }, () => {
  const all = readPlaces(pack, { classes: ALL_PLACE_CLASSES });
  const city = all.names.find((n) => n.cls === 'city');
  const town = all.names.find((n) => n.cls === 'town');
  assert.ok(city && town, 'the ground holds cities and towns the wider drawings letter');
  const sheet = sheetAt(10);
  const frames = [{ zoom: sheet.zoom, size: PLACE_SIZE[sheet.id], room: new Room() }];
  const out = placeBaseNames([{ ...city, id: placeId(city) }], frames);
  assert.equal(out.names.length, 1);
  assert.equal(out.names[0].side, 'center', 'the planned side is recorded, not re-decided at draw time');
  const plan = planOf({ ...out, frames, source: {} });
  assert.equal(plan.names[0].kind, 'city');
  assert.equal(plan.names[0].side, 'center');
  assert.deepEqual(plan.names[0].at, out.names[0].at.map((v) => Math.round(v * 1e6) / 1e6), 'the centre is the planned ground point');
  assert.deepEqual(checkPlan(plan), []);
  const bad = { ...plan, names: [{ ...plan.names[0], side: 'sideways' }] };
  assert.ok(checkPlan(bad).some((p) => /side sideways/.test(p)), 'a side the page cannot stand is caught');
});

test('no centre room: a name stands on a clear side of its unchanged point (#331 stage 2)', { skip: noGround }, () => {
  const sheet = sheetAt(14);
  const size = PLACE_SIZE[sheet.id];
  const name = names[0];
  const text = name.name.toUpperCase();
  // Block a strip through the centre (no moves allowed): the centred box
  // hits it, a side box standing clear of the point does not. A side must be
  // taken, the point unchanged, and the reserved/checked box is the side's.
  const room = new Room();
  const by = toPx(name.at, sheet.zoom)[1];
  const bb = nameBox(text, name.at, sheet.zoom, size);
  room.add([bb[0], by - 2, bb[2], by + 2]);
  const out = placeBaseNames([name], [{ zoom: sheet.zoom, size, room }], { moves: [0] });
  assert.equal(out.names.length, 1);
  assert.notEqual(out.names[0].side, 'center');
  assert.deepEqual(out.names[0].at, name.at, 'a side keeps the place point bakePlaces joins on');
  assert.equal(out.names[0].moved, 0);
  const plan = planOf({ names: out.names, frames: [{ zoom: sheet.zoom, size }], source: {} });
  assert.equal(plan.names[0].side, out.names[0].side);
  assert.deepEqual(checkPlan(plan), [], 'checkPlan audits the side box, not the centre');
  // The side placement reserves its own box in the room it was placed against.
  assert.ok(room.hits(sideBox(text, name.at, sheet.zoom, size, out.names[0].side)), 'the placed side box is taken');
});

test('centre room anywhere keeps centre: sides never displace a centre placement', { skip: noGround }, () => {
  const sheet = sheetAt(14);
  const size = PLACE_SIZE[sheet.id];
  const out = placeBaseNames(names.slice(0, 20), [{ zoom: sheet.zoom, size, room: new Room() }]);
  assert.ok(out.names.every((n) => n.side === 'center'), 'empty room: every side fallback-preserving name stays centre');
  assert.deepEqual(sideBox('BAKER', names[0].at, sheet.zoom, size, 'center'), nameBox('BAKER', names[0].at, sheet.zoom, size));
});

test('room taken on every side too: still dropped, not nudged onto a line (#331 stage 2)', { skip: noGround }, () => {
  const sheet = sheetAt(14);
  const size = PLACE_SIZE[sheet.id];
  const room = new Room();
  const [x, y] = toPx(names[0].at, sheet.zoom);
  room.add([x - 500, y - 500, x + 500, y + 500]);
  const out = placeBaseNames([names[0]], [{ zoom: sheet.zoom, size, room }], { moves: [0] });
  assert.equal(out.names.length, 0);
  assert.equal(out.dropped.length, 1);
});

// #235 stage 2 room accounting: basenames placement reserves the lettering
// plan's carried ink (roomOfPlan), not only the drawn room's approximation of
// it, so a new place placement avoids planned place-adjacent boxes. Principles
// 4/5: "Every label clearly belongs to one thing"; "The map is calm, not crowded."
test('roomOfPlan: planned ink is reserved, so a place on it moves or takes a side', { skip: noGround }, () => {
  const sheet = sheetAt(14);
  const size = PLACE_SIZE[sheet.id];
  const name = names[0];
  const [x, y] = toPx(name.at, sheet.zoom);
  // A planned route-list stop exactly where the place would centre, wide ink.
  const plan = { drawings: [{ zoom: 14 }], labels: [
    { id: 'route-list:here', kind: 'route-list', partOf: null, stops: [{ zoom: 14, at: name.at, angle: 0, room: [240, 30] }] },
    { id: 'place-name:elsewhere', kind: 'place-name', partOf: null, stops: [{ zoom: 14, at: name.at, angle: 0, room: [240, 30] }] },
  ] };
  const room = new Room();
  roomOfPlan(plan, sheet.zoom, room);
  assert.ok(room.hits(nameBox(name.name.toUpperCase(), name.at, sheet.zoom, size)), 'the planned sheet box is taken');
  const out = placeBaseNames([name], [{ zoom: sheet.zoom, size, room }], { moves: [0] });
  // No centre move allowed: the name must not centre on the planned ink; it
  // takes a clear side or is dropped with a reason, never silently centred.
  if (out.names.length) assert.notEqual(out.names[0].side, 'center');
  else assert.match(out.dropped[0].reason, /no room/);
});


// #235 stage 3: ink that exists only between sheets (zoom 15, between the 14
// and 16 drawings) must be reserved too. All 8 cross-kind overlaps left after
// sheet-zoom plan reservation sat at zoom 15. Principles 4/5: "Every label
// clearly belongs to one thing"; "The map is calm, not crowded."
test('intermediateFrames: plan ink at a between-sheet zoom (15) is reserved in placement', { skip: noGround }, () => {
  const name = names[0];
  // Ink only at 15: clear at 14, blocked at 15.
  const plan = { labels: [{ id: 'route-list:here', kind: 'route-list', partOf: null, stops: [{ zoom: 15, at: name.at, angle: 0, room: [240, 30] }] }] };
  const frames = intermediateFrames(plan, [{ id: 3.5, zoom: 15 }, { id: 3, zoom: 14 }, { id: 1.5, zoom: 11 }], [14, 16]);
  assert.deepEqual(frames.map((f) => f.zoom), [11, 15]);
  assert.deepEqual(frames.map((f) => f.classes), [['city', 'town'], ['suburb', 'quarter', 'neighbourhood']], 'each frame letters its drawing\'s band');
  assert.ok(Math.abs(frames[1].size - 10.25) < 1e-9, `interpolated place size at 15, got ${frames[1].size}`);
  const sheetFrames = [
    { zoom: 14, size: PLACE_SIZE[3], room: new Room() },
    ...frames.filter((f) => f.zoom === 15),
  ];
  assert.ok(!sheetFrames[0].room.hits(nameBox(name.name.toUpperCase(), name.at, 14, PLACE_SIZE[3])), 'clear at 14 alone');
  const out = placeBaseNames([name], sheetFrames, { moves: [0] });
  if (out.names.length) assert.notEqual(out.names[0].side, 'center');
  else assert.match(out.dropped[0].reason, /no room/);
});

// #235 follow-up: MOVE_BY is in metres calibrated on the zoom-14 drawing, so
// at the wide drawings a town or city could only move a few pixels and kept
// the fallback. The move reach now scales with metresPerPixel on the closest
// drawing a name is lettered on: it still prefers the least move, keeps off
// every label already placed, and never takes room on a closer drawing for
// nothing. Principles 4 and 5: a label stands tied to the place it names, and
// the map stays calm rather than crowded.
test('a wide-zoom city moves enough pixels by scaling with metresPerPixel (#235)', () => {
  const city = { id: 'city:boulder', name: 'Boulder', cls: 'city', rank: 5, at: [-105.2705, 40.015], from: 8 };
  const size = 10.5;
  const classes = ['city', 'town'];
  const blocked = (zoom) => {
    const room = new Room();
    if (zoom === 8.75) {
      const [x, y] = toPx(city.at, zoom);
      // A 20 px square on the point: wider than the side gap, so neither a
      // side placement nor the old 850 m (6.1 px at 8.75) clears it.
      room.add([x - 10, y - 10, x + 10, y + 10]);
    }
    return room;
  };
  const frames = [8.75, 10, 12].map((zoom) => ({ zoom, size, classes, room: blocked(zoom) }));
  const out = placeBaseNames([city], frames);
  assert.equal(out.dropped.length, 0, 'the wide city finds room by a zoom-scaled move');
  assert.equal(out.names.length, 1);
  const placed = out.names[0];
  assert.equal(placed.side, 'center', 'it clears by moving its centre, not a side');
  const text = 'BOULDER';
  const [x, y] = toPx(city.at, 8.75);
  const blocker = [x - 10, y - 10, x + 10, y + 10];
  const box = nameBox(text, placed.at, 8.75, size + 2);
  assert.ok(!(box[0] < blocker[2] && blocker[0] < box[2] && box[1] < blocker[3] && blocker[1] < box[3]), 'clear of the blocker at 8.75');
  const plan = planOf({ ...out, frames, source: {} });
  assert.deepEqual(checkPlan(plan), [], 'no overlap at any drawing');
});
test('a plan is not checked on a partial set of drawings: a missing sheet is reported', () => {
  const sheets = [{ id: 2, zoom: 12 }, { id: 3, zoom: 14 }, { id: 4, zoom: 16 }];
  const { need, missing } = drawingsNeeded(sheets, 12, (s) => s.id !== 3);
  assert.equal(need.length, 3);
  assert.deepEqual(missing.map((s) => s.zoom), [14]);
  assert.deepEqual(drawingsNeeded(sheets, 12, () => true).missing, []);
});

// #235 <-> #331 ground-name adapter contract (inventory row 7800388133):
// expose ground-name candidates and reserved transit ink to the common
// planner, with no placement change. Principles 4 and 5: every label belongs
// to one thing, and the map stays calm rather than crowded.
test('groundNameCandidates: each placed name is a lowest-priority candidate on the drawings that letter it', () => {
  const frames = [
    { zoom: 12, size: 10, classes: ['city', 'town'] },
    { zoom: 14, size: 10.5, classes: ['suburb', 'quarter', 'neighbourhood'] },
  ];
  const town = { id: 'p:town', cls: 'town', text: 'PARKER', rank: 99, at: [-104.76, 39.52], side: 'bottom-left', from: 8, to: 12 };
  const hood = { id: 'p:hood', cls: 'neighbourhood', text: 'BAKER', rank: 1, at: [-104.98, 39.72], side: 'left', from: 14, to: 14 };
  const out = groundNameCandidates({ frames, names: [town, hood] });
  assert.equal(out.length, 2);
  const [t, h] = out;
  assert.equal(t.id, town.id);
  assert.equal(t.priority, GROUND_NAME_PRIORITY);
  assert.deepEqual(t.drawings.map((d) => d.zoom), [12], 'a town is not a candidate on the neighbourhood drawing');
  assert.deepEqual(h.drawings.map((d) => d.zoom), [14], 'a neighbourhood arrives after the wide drawing');
  assert.deepEqual(t.drawings[0].box, sideBox(town.text, town.at, 12, 10, 'bottom-left'), 'the box is the ink basenames reserved');
  assert.deepEqual(h.drawings[0].box, sideBox(hood.text, hood.at, 14, 10.5, 'left'));
  assert.deepEqual(h.at, hood.at, 'the ground point is a copy');
  assert.equal(GROUND_NAME_CONTRACT, 1);
});

test('groundNameObstacles: reserved transit ink only, and roomOfPlan reserves exactly it', () => {
  const at = [-104.98, 39.72];
  const plan = { drawings: [{ zoom: 12 }], labels: [
    { id: 'route-list:here', kind: 'route-list', partOf: null, stops: [{ zoom: 12, at, angle: 30, room: [100, 20] }] },
    { id: 'place-name:elsewhere', kind: 'place-name', partOf: null, stops: [{ zoom: 12, at, angle: 0, room: [80, 20] }] },
    { id: 'station-letter:part', kind: 'station-letter', partOf: 'station-name:owner', stops: [{ zoom: 12, at, angle: 0, room: [10, 10] }] },
    { id: 'line-letter:later', kind: 'line-letter', partOf: null, stops: [{ zoom: 14, at, angle: 0, room: [10, 10] }] },
    // Drawn only for the picked route (main.js loads route-ends.json on the
    // first pick), so it is not steady ink a place name must give way to.
    { id: 'route-end:bus:1:0#1', kind: 'route-end', partOf: null, stops: [{ zoom: 12, at, angle: 0, room: [80, 20] }] },
  ] };
  const obstacles = groundNameObstacles(plan, 12);
  assert.deepEqual(obstacles.map((o) => o.id), ['route-list:here'], 'place names, compound parts, conditional route ends and other drawings are not obstacles');
  assert.equal(obstacles[0].kind, 'route-list');
  assert.equal(obstacles[0].zoom, 12);
  const room = roomOfPlan(plan, 12);
  assert.deepEqual(room.all, obstacles.map((o) => o.box), 'roomOfPlan is the same reservation, not a second rule');
});

test('groundNameAdapter: both sides of the contract, read-only, and no placement change', () => {
  const frames = [
    { zoom: 12, size: 10, classes: ['city', 'town'] },
    { zoom: 14, size: 10.5, classes: ['suburb', 'quarter', 'neighbourhood'] },
  ];
  const names = [{ id: 'p:town', cls: 'town', text: 'PARKER', rank: 99, at: [-104.76, 39.52], side: 'center', from: 12, to: 12 }];
  const plan = { drawings: [{ zoom: 12 }, { zoom: 14 }], labels: [
    { id: 'route-list:here', kind: 'route-list', partOf: null, stops: [{ zoom: 12, at: names[0].at, angle: 0, room: [100, 20] }] },
  ] };
  const before = JSON.stringify([frames, names, plan]);
  const adapted = groundNameAdapter({ frames, names }, plan);
  assert.equal(adapted.contract, GROUND_NAME_CONTRACT);
  assert.equal(adapted.priority, GROUND_NAME_PRIORITY);
  assert.equal(adapted.candidates.length, 1);
  assert.deepEqual(adapted.obstacles.map((o) => o.zoom), [12], 'one obstacle at the drawing that holds the ink');
  assert.equal(JSON.stringify([frames, names, plan]), before, 'the adapter changes neither plan');
  // Placement against the same room is identical whether or not the adapter ran.
  const place = () => placeBaseNames([{ ...names[0], name: names[0].text, at: names[0].at }], [{ zoom: 12, size: 10, classes: ['city', 'town'], room: new Room() }]).names.map((n) => `${n.side}@${n.at.join(',')}`);
  const first = place();
  groundNameAdapter({ frames, names }, plan);
  assert.deepEqual(place(), first);
});

test('a place gives its name to a station only when that station stands at it', () => {
  const at = [-105, 39.75];
  const place = (name) => ({ name, cls: 'town', at });
  // One degree of latitude is about 111 km: a near station is at the place, a
  // far namesake (the Sheridan case, #1147) is another town entirely.
  const stationPoints = new Map([
    ['NEAR', [[-105, 39.76]]],
    ['FAR', [[-105, 39.85]]],
  ]);
  const out = markSharedStations([place('Near'), place('Far'), place('Elsewhere')], stationPoints);
  assert.equal(out[0].sharedStation, true, 'a station 1.1 km away is at the place');
  assert.equal(out[1].sharedStation, undefined, 'a station 11 km away is a namesake, not this place');
  assert.equal(out[2].sharedStation, undefined, 'no station of that name');
  assert.equal(out[1].at, at, 'the name keeps its own point');
});
