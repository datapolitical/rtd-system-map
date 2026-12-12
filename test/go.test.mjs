import test from 'node:test';
import assert from 'node:assert/strict';
import { distanceM, bearingDeg, angleBetween, distanceText, nearestStops, watchedStops, bubbles, bubbleText, bubbleWords, bubbleData, declutter, pillEdge, pillHalf, markerOrder, soonestEach, compass, arrival, goList, MARKER_TEXT, otherVehicles, tierOrder, alertsNear, goLine, EST_MPS } from '../public/js/go.js';
import { readView, writeView, withMode } from '../public/js/sheets/address.js';

const here = [-104.9903, 39.7392];
const north = (m) => [here[0], here[1] + m / 111195]; // m metres north of `here`
const stop = (id, name, at, heading = 'Westbound') => ({ geometry: { coordinates: at }, properties: { id, name, heading, routes: 'A' } });

test('distance and bearing agree with the map', () => {
  assert.ok(Math.abs(distanceM(here, north(500)) - 500) < 2);
  assert.equal(Math.round(bearingDeg(here, north(500))), 0);
  assert.equal(Math.round(bearingDeg(north(500), here)), 180);
  assert.equal(angleBetween(350, 10), 20);
});

test('distances read in a rider’s units', () => {
  assert.equal(distanceText(87), '90 m');
  assert.equal(distanceText(966), '0.6 mi');
  assert.equal(distanceText(20000), '12 mi');
});

test('nearest stops: nearest first, one per name and heading, none beyond the radius', () => {
  const list = [stop('3', 'Far', north(2000)), stop('2', 'B', north(300)), stop('1', 'A', north(100)), stop('4', 'A', north(110)), stop('5', 'C', north(900), 'Eastbound')];
  assert.deepEqual(nearestStops(list, here).map((s) => s.id), ['1', '2', '5']);
  assert.deepEqual(nearestStops(list, here, { count: 2 }).map((s) => s.id), ['1', '2']);
});

test('the stops the relay is asked about come from the rounded map centre, never the rider’s own point', () => {
  const list = Array.from({ length: 60 }, (_, i) => stop(String(i), `S${i}`, north(i * 100)));
  const a = watchedStops(list, [here[0] + 0.0003, here[1] + 0.0002], 5);
  const b = watchedStops(list, [here[0] - 0.0002, here[1] - 0.0003], 5);
  assert.deepEqual(a, b, 'two centres inside one rounding cell ask for the same stops');
  assert.equal(a.length, 5);
});

const veh = (id, route, at, bearing, trip = null) => ({ id, route, mode: 'bus', at, bearing, trip });

test('a vehicle with RTD’s prediction at a near stop shows that prediction, not an estimate', () => {
  const nowS = 1_000_000;
  const out = bubbles({ vehicles: [veh('v1', '10', north(900), 180, 'T1')], origin: here, nearIds: ['s1'], nowS,
    predictions: { s1: { times: [['T1', nowS + 190, '10']] } } });
  assert.equal(out.length, 1);
  assert.equal(out[0].est, false);
  assert.equal(out[0].minutes, 3);
  assert.match(bubbleText(out[0]), /^10 · 3 min · 0\.[5-6] mi$/);
});

test('without a prediction a close vehicle heading toward the rider is shown, marked est.', () => {
  const out = bubbles({ vehicles: [veh('v1', '15L', north(600), 180)], origin: here, nearIds: ['s1'], predictions: { s1: { times: [] } }, nowS: 5 });
  assert.equal(out[0].est, true);
  assert.equal(out[0].minutes, Math.round(out[0].dist / EST_MPS / 60));
  assert.match(bubbleText(out[0]), /est\./);
});

test('vehicles heading away, with no heading, or far off are not "heading your way"', () => {
  const out = bubbles({ vehicles: [veh('away', '1', north(600), 0), veh('nohead', '2', north(600), null), veh('far', '3', north(5000), 180)], origin: here, nearIds: [], predictions: null, nowS: 5 });
  assert.deepEqual(out, []);
});

test('a predicted vehicle that has left (its time long gone) is dropped; the same trip estimated would not be invented', () => {
  const nowS = 1_000_000;
  const out = bubbles({ vehicles: [veh('v1', '10', north(900), 180, 'T1')], origin: here, nearIds: ['s1'], nowS,
    predictions: { s1: { times: [['T1', nowS - 600, '10']] } } });
  assert.equal(out.length, 1, 'with no live time left it falls back to heading, labelled est.');
  assert.equal(out[0].est, true);
});

test('soonest first, and no cap: every vehicle heading this way is kept, even three of one route', () => {
  const vs = Array.from({ length: 9 }, (_, i) => veh(`v${i}`, i < 3 ? '10' : `R${i}`, north(300 + i * 100), 180));
  const out = bubbles({ vehicles: vs, origin: here, nearIds: [], predictions: null, nowS: 5 });
  assert.equal(out.length, 9, 'nine heading this way, nine kept');
  assert.equal(out.filter((b) => b.route === '10').length, 3);
  assert.deepEqual(out.map((b) => b.minutes), [...out.map((b) => b.minutes)].sort((a, b) => a - b));
});

test('bubble data carries the words and marks the first', () => {
  const [b] = bubbles({ vehicles: [veh('v1', '15L', north(600), 180)], origin: here, predictions: null, nowS: 5 });
  const data = bubbleData([b]);
  assert.equal(data.features[0].properties.label, bubbleWords(b));
  assert.match(data.features[0].properties.label, /^\d+ min est\. · /, 'the route number is in the pill, not the words');
  assert.equal(data.features[0].properties.bearing, 180);
  assert.equal(data.features[0].properties.first, true);
});

test('alerts nearby: only point marks within reach, nearest first', () => {
  const f = (at) => ({ geometry: { type: 'Point', coordinates: at }, properties: {} });
  const line = { geometry: { type: 'LineString', coordinates: [here, north(10)] }, properties: {} };
  assert.equal(alertsNear([f(north(400)), f(north(50)), f(north(3000)), line], here).length, 2);
  assert.deepEqual(alertsNear([f(north(400)), f(north(50))], here).map((x) => x.geometry.coordinates), [north(50), north(400)]);
});

test('the top line says where it is working from', () => {
  assert.match(goLine({ from: 'map', heading: 0, alerts: 0 }), /From here \(map centre\)/);
  assert.match(goLine({ from: 'rider', heading: 2, alerts: 1 }), /^Around you · 2 heading this way · 1 alert nearby$/);
});

test('the share link carries the mode and nothing of the rider', () => {
  const v = { zoom: 14.5, center: [-104.99, 39.74] };
  assert.equal(writeView(v), '#14.5/39.74000/-104.99000');
  assert.equal(writeView({ ...v, mode: 'live' }), '#14.5/39.74000/-104.99000?mode=live');
  assert.equal(readView(writeView({ ...v, mode: 'go' })).mode, 'go');
  assert.equal(readView('#14/39.7/-105?mode=bogus').mode, 'network');
  assert.equal(readView('#14/39.7/-105/bus/15L?mode=go').pick.route, '15L');
  assert.equal(withMode('#14/39.7/-105?mode=live', 'go'), '#14/39.7/-105?mode=go');
  assert.equal(withMode('#14/39.7/-105?mode=go', 'network'), '#14/39.7/-105');
});

test('bus tiers take their colour slot from the data: busiest first, ties by name', () => {
  const routes = [{ mode: 'bus', tier: 'hourly', wk: 60 }, { mode: 'bus', tier: 'frequent', wk: 10 }, { mode: 'bus', tier: 'frequent', wk: 8 }, { mode: 'bus', tier: 'peak', wk: null }, { mode: 'rail', tier: 'frequent', wk: 5 }];
  assert.deepEqual(tierOrder(routes), ['frequent', 'hourly', 'peak']);
});

const mark = (id, route, bearing) => ({ ...veh(id, route, [0, 0], bearing), at: id });

test('markers: the first of the list is the large one, the rest small, and a route may have two', () => {
  const at = { a: [100, 100], b: [300, 100], c: [300, 300] };
  const drawn = declutter([mark('a', '16', 0), mark('b', '15L', 0), mark('c', '15L', 0)], (id) => at[id], {}, null);
  assert.deepEqual(drawn.map((b) => [b.route, b.size]), [['16', MARKER_TEXT.mine], ['15L', MARKER_TEXT.rest], ['15L', MARKER_TEXT.rest]]);
  assert.ok(MARKER_TEXT.mine > MARKER_TEXT.rest);
  const data = bubbleData(drawn).features.map((f) => f.properties);
  assert.deepEqual(data.map((p) => p.size), [13, 11, 11], 'the number\'s size goes to the map with each marker');
  assert.ok(data[1].tip < data[0].tip, 'a small marker has a small pointer');
  // The layer multiplies the offset by the pointer's size: on screen it must sit just beyond that marker's own edge.
  for (const p of data) assert.ok(Math.abs(-p.tipOff[1] * p.tip - (pillEdge(p.text, 0, p.size) + 3 * p.tip)) < 1e-9);
});

test('markers never sit on each other, on a neighbour\'s heading pointer or on the rider; outside the clear band they are not drawn', () => {
  // b sits just right of a, where a (heading east) has its pointer, but clear of a's pill.
  const at = { a: [100, 100], b: [133, 100] };
  const pair = [mark('a', '16', 90), mark('b', '83D', 0)];
  assert.ok(133 - pillHalf('83D', MARKER_TEXT.rest)[0] > 100 + pillHalf('16')[0], 'the two pills themselves do not touch');
  assert.deepEqual(declutter(pair, (id) => at[id], {}, null).map((x) => x.route), ['16'], 'b would hide a\'s pointer, so with no room to move it is not drawn');
  const moved = declutter(pair, (id) => at[id], {}, (id, dx, dy) => `${id}${dy >= 0 ? '+' : ''}${dy}`);
  assert.deepEqual(moved.map((x) => x.drawAt), [undefined, 'b+24'], 'the first keeps its place; the second moves one step clear');
  const stack = declutter([mark('a', '204', 0), mark('b', 'FF', 0)], () => [100, 100], {}, null);
  assert.deepEqual(stack.map((x) => x.route), ['204'], 'a marker on an earlier one is not drawn there');
  const rider = declutter([mark('r', '83D', 0)], () => [100, 100], { avoid: [100, 102] }, null);
  assert.equal(rider.length, 0, 'a marker on the rider\'s dot is not drawn there');
  const rims = declutter([mark('a', '15L', 180), mark('b', '15L', 180)], (id) => ({ a: [100, 100], b: [100 + pillHalf('15L')[0] + pillHalf('15L', MARKER_TEXT.rest)[0] - 3, 100] }[id]), {}, null);
  assert.equal(rims.length, 1, 'two markers whose rims would overlap by a few px are not both drawn there');
  const dips = declutter([mark('d', '16', 0)], () => [100, 595], { band: [100, 600] }, null);
  assert.equal(dips.length, 0, 'a marker whose edge would dip under the list is not drawn there, even with its centre clear');
  const beside = declutter([mark('a', '204', 0), mark('b', 'FF', 0)], () => [100, 110], { band: [80, 125] }, (id, dx, dy) => `${id}:${dx},${dy}`);
  assert.deepEqual(beside.map((x) => x.drawAt), [undefined, 'b:32,0'], 'with no room above or below, a marker is drawn beside');
  const banded = declutter([mark('t', 'RX', 0), mark('u', '16', 0)], (id) => ({ t: [100, 30], u: [100, 200] }[id]), { band: [100, 600] }, null);
  assert.deepEqual(banded.map((b) => b.route), ['16'], 'a marker under the mode switch or the list is not drawn');
  const grid = Array.from({ length: 9 }, (_, i) => mark(`g${i}`, `R${i}`, 0));
  const many = declutter(grid, (id) => [100 + 120 * (Number(id.slice(1)) % 3), 100 + 120 * Math.floor(Number(id.slice(1)) / 3)], {}, null);
  assert.equal(many.length, 9, 'nine well-spaced markers are all drawn: there is no cap');
  const crowd = declutter(Array.from({ length: 9 }, (_, i) => mark(`c${i}`, `R${i}`, 0)), () => [100, 300], {}, null);
  assert.equal(crowd.length, 1, 'markers on one spot are not drawn on top of each other');
});

test('a moved marker is drawn at its moved place, with its route number inside', () => {
  const [b0] = bubbles({ vehicles: [veh('v1', '15L', north(600), 180)], origin: here, predictions: null, nowS: 5 });
  const f = bubbleData([{ ...b0, drawAt: [1, 2] }]).features[0];
  assert.equal(f.properties.text, '15L');
  assert.deepEqual(f.geometry.coordinates, [1, 2]);
  assert.equal(f.properties.tipOff[0], 0);
  assert.ok(f.properties.tipOff[1] < -pillHalf('15L')[1], 'the pointer sits beyond the marker\'s edge on its heading side');
});

test('pillEdge: a pointer meets the marker\'s edge, further out for a wide one going sideways than for one going up; a small marker is smaller', () => {
  assert.ok(pillEdge('16', 90) > pillEdge('16', 0));
  assert.ok(pillEdge('FreeRide', 90) > pillEdge('16', 90));
  assert.equal(pillEdge('16', 0), 0.6 * 13 + 3);
  assert.ok(pillEdge('16', 0, MARKER_TEXT.rest) < pillEdge('16', 0));
  const [hw, hh] = pillHalf('FreeRide');
  assert.equal(pillEdge('FreeRide', 90), hw);
  assert.ok(pillEdge('FreeRide', 80) < hw / Math.sin(80 * Math.PI / 180) - 0.05 && pillEdge('FreeRide', 80) > hh, 'off a corner the pointer meets the round end, not a square corner');
  assert.ok(pillHalf('16')[0] < 15 && pillHalf('16')[1] < 11, 'compact: the large two-digit marker is under 30 x 22 px (Chris, 2026-12-11)');
  assert.ok(pillHalf('0', MARKER_TEXT.rest)[0] <= pillHalf('0', MARKER_TEXT.rest)[1] + 0.5, 'a one-digit route is nearly a circle, as on the reference map');
});

test('the order of markers and rows: each route\'s soonest before any route\'s second, the picked route first', () => {
  const b = (id, route) => ({ id, route });
  const list = [b(1, '15'), b(2, '15L'), b(3, '15'), b(4, '16'), b(5, '15L'), b(6, '0')];
  assert.deepEqual(soonestEach(list).map((x) => x.id), [1, 2, 4, 6]);
  assert.deepEqual(markerOrder(list).map((x) => x.id), [1, 2, 4, 6, 3, 5]);
  assert.deepEqual(markerOrder(list, '16').map((x) => x.id), [4, 1, 2, 6, 3, 5], 'the bus being caught comes first');
  assert.deepEqual(markerOrder(list, 'gone').map((x) => x.id), [1, 2, 4, 6, 3, 5], 'a pick that is no longer coming changes nothing');
});

test('a list row says which way the vehicle is going, when and how far', () => {
  assert.deepEqual([0, 44, 46, 90, 135, 180, 269, 315, 359, -90].map(compass),
    ['Northbound', 'Northbound', 'Eastbound', 'Eastbound', 'Southbound', 'Southbound', 'Westbound', 'Northbound', 'Northbound', 'Westbound']);
  assert.equal(compass(null), '');
  assert.equal(compass(undefined), '');
  assert.deepEqual(arrival({ route: 15, bearing: 90, minutes: 3, est: true, dist: 800 }), { route: '15', way: 'Eastbound', when: '3 min', est: true, far: distanceText(800) });
  assert.equal(arrival({ route: '16', bearing: 270, minutes: 0, est: false, dist: 90 }).when, 'Now');
});

test('Go\'s list: one row a route, four at most, and a foot that says what else there is', () => {
  const b = (id, route, minutes) => ({ id, route, minutes, bearing: 0, est: false, dist: 400 });
  const six = [b(1, '15', 1), b(2, '15L', 2), b(3, '15', 4), b(4, '16', 5), b(5, '0', 6), b(6, '83D', 7)];
  const view = goList({ order: markerOrder(six, '16'), from: 'rider', alerts: 2 });
  assert.equal(view.title, 'Coming toward you');
  assert.deepEqual(view.rows.map((r) => r.route), ['16', '15', '15L', '0'], 'the picked route is the first row; no route twice');
  assert.equal(view.foot, '+2 more heading this way · 2 alerts nearby');
  const one = goList({ order: [b(1, '15', 1)], from: 'map', why: 'Location is off, so this is from the map centre', stop: { name: 'Colfax & Broadway', dist: 120 } });
  assert.equal(one.title, 'Coming toward the map centre');
  assert.equal(one.foot, `Nearest stop: Colfax & Broadway · ${distanceText(120)} · Location is off, so this is from the map centre`);
  const none = goList({ order: [], from: 'rider', alerts: 1 });
  assert.deepEqual([none.title, none.rows.length, none.foot], ['Nothing is heading this way right now', 0, '1 alert nearby']);
});

test('every other vehicle in view gets a smaller, fainter marker with no pointer, nearest the rider first', () => {
  const vs = [veh('a', '10', north(300), 180), veh('b', '20', north(900), 0), veh('c', '30', north(200), 90), veh('d', '40', north(5000), 0)];
  const out = otherVehicles({ vehicles: vs, origin: here, taken: new Set(['a']), inView: (at) => at[1] < north(1000)[1] });
  assert.deepEqual(out.map((b) => b.id), ['c', 'b'], 'not the one that has a main marker, not the one off screen, nearest first');
  assert.ok(out.every((b) => b.rest && b.bearing == null));
  const [m] = declutter(out, () => [100, 300], {}, null);
  assert.equal(m.size, MARKER_TEXT.other);
  assert.ok(MARKER_TEXT.other < MARKER_TEXT.rest);
  const f = bubbleData([m]).features[0].properties;
  assert.equal(f.rest, true);
  assert.ok(!/undefined|NaN/.test(f.label), 'a secondary marker\'s label has no time to print');
  assert.equal(f.first, false);
  assert.ok(!('bearing' in f), 'a secondary marker has no heading pointer');
});

test('a secondary marker never takes a main marker\'s place', () => {
  const main = { ...mark('m', '15L', 180) }, other = { ...mark('o', '16', 0), rest: true, bearing: null };
  const out = declutter([main, other], () => [100, 300], {}, (id, dx, dy) => [dx, dy]);
  assert.equal(out[0].id, 'm');
  assert.ok(out.length === 1 || out[1].drawAt, 'the secondary one is moved aside or left out, not drawn over the main one');
});
