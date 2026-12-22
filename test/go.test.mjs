import test from 'node:test';
import assert from 'node:assert/strict';
import { distanceM, bearingDeg, angleBetween, distanceText, nearestStops, watchedStops, bubbles, bubbleText, bubbleWords, bubbleData, sizeMarkers, pillEdge, pillHalf, markerOrder, soonestEach, compass, arrival, goList, MARKER_TEXT, riderStop, restVehicles, stopGrid, nearestStopsIn, tierOrder, alertsNear, goLine, EST_MPS } from '../public/js/go.js';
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

test('positions that are not current replace the count: never a number, a zero, or "nothing heading this way" (#1019)', () => {
  const stale = { state: 'stale', age: 240 };
  assert.equal(goLine({ from: 'rider', heading: 0, alerts: 0, live: stale }), 'Around you · Live positions last updated 4 min ago');
  const counted = goLine({ from: 'rider', heading: 20, alerts: 8, live: stale });
  assert.doesNotMatch(counted, /heading this way|alerts nearby|nothing/);
  assert.match(counted, /4 min ago/);
  assert.equal(goLine({ from: 'map', heading: 0, alerts: 0, live: { state: 'down', age: null } }), 'From here (map centre) · Live positions aren’t loading right now');
  assert.equal(goLine({ from: 'rider', heading: 0, alerts: 0, live: { state: 'waiting', age: null } }), 'Around you · Loading live positions…');
  // Offline is named as Live names it (#1020), never a count.
  assert.equal(goLine({ from: 'rider', heading: 3, alerts: 1, live: { state: 'offline', age: null } }), 'Around you · You’re offline');
  assert.equal(goLine({ from: 'rider', heading: 3, alerts: 1, live: { state: 'offline', age: 90 } }), 'Around you · You’re offline. Showing the last positions');
});

test('the list names no arrivals while positions are not current: frozen buses are not rows (#1019)', () => {
  const order = [bubbles({ vehicles: [veh('v1', '10', north(300), 180)], origin: here, predictions: null, nowS: 5 })[0]];
  const fresh = goList({ order, from: 'rider' });
  assert.equal(fresh.rows.length, 1);
  for (const live of [{ state: 'stale', age: 240 }, { state: 'down', age: null }, { state: 'waiting', age: null }]) {
    const view = goList({ order, from: 'rider', live });
    assert.deepEqual(view.rows, [], `${live.state}: no row from a frozen vehicle`);
    assert.doesNotMatch(view.title, /Nothing is heading this way/, `${live.state}: no positive claim about an empty street`);
  }
  assert.match(goList({ order, from: 'rider', live: { state: 'stale', age: 240 } }).title, /4 min ago/);
});

test('a feed that dropped after a snapshot stops the count at once, with Live’s words (#1142)', () => {
  const dropped = { state: 'trouble', age: 30 };
  const line = goLine({ from: 'rider', heading: 14, alerts: 4, live: dropped });
  assert.equal(line, 'Around you · Live positions aren’t loading. Showing the last positions');
  assert.doesNotMatch(line, /heading this way|alerts nearby/);
  const order = [bubbles({ vehicles: [veh('v1', '10', north(300), 180)], origin: here, predictions: null, nowS: 5 })[0]];
  const view = goList({ order, from: 'rider', alerts: 4, live: dropped });
  assert.deepEqual(view.rows, [], 'frozen buses make no rows');
  assert.match(view.title, /aren’t loading\. Showing the last positions/);
  assert.doesNotMatch(view.title, /heading this way|Nothing is heading/);
});

test('markers carry the not-current flag the map fades them by (#1019)', () => {
  const [b] = bubbles({ vehicles: [veh('v1', '15L', north(600), 180)], origin: here, predictions: null, nowS: 5 });
  assert.equal(bubbleData([b]).features[0].properties.stale, false);
  assert.equal(bubbleData([b], { stale: true }).features[0].properties.stale, true);
  assert.deepEqual(bubbleData([b], { stale: true }).features[0].geometry.coordinates, b.at, 'faded, never moved');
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

const mark = (id, route, bearing) => ({ ...veh(id, route, [0, 0], bearing), at: [Number(id.slice(1)) || 0, 0] });

test('markers: every vehicle is one size (#535)', () => {
  const drawn = sizeMarkers([mark('a', '16', 0), mark('b', '15L', 0), mark('c', '15L', 0)]);
  assert.deepEqual(drawn.map((b) => [b.route, b.size]), [['16', 12], ['15L', 12], ['15L', 12]]);
  assert.equal(MARKER_TEXT.mine, MARKER_TEXT.rest); assert.equal(MARKER_TEXT.rest, MARKER_TEXT.other);
  const data = bubbleData(drawn).features.map((f) => f.properties);
  assert.deepEqual(data.map((p) => p.size), [12, 12, 12], 'the number\'s size goes to the map with each marker');
  assert.ok(data.every((p) => p.tip === data[0].tip), 'every marker has the same pointer size');
  // The layer multiplies the offset by the pointer's size: on screen it must sit just beyond that marker's own edge.
  for (const p of data) assert.ok(Math.abs(-p.tipOff[1] * p.tip - (pillEdge(p.text, 0, p.size) + 3 * p.tip)) < 1e-9);
});

test('every marker is drawn at its vehicle\'s own reported position and heading: nothing moved, spread or left out, even stacked', () => {
  const vs = [veh('a', '15L', north(500), 90), veh('b', '15L', north(500), 270), veh('c', '16', north(500), 0), veh('d', '83D', north(501), 180)];
  const list = bubbles({ vehicles: vs, origin: here, nearIds: [], predictions: null, nowS: 5 });
  const all = [...vs, veh('e', '20', north(500), 45), veh('f', '20', north(500), 45)];
  const others = restVehicles({ vehicles: all, taken: new Set(list.map((x) => x.id)) });
  const features = bubbleData(sizeMarkers([...list, ...others])).features;
  assert.equal(features.length, all.length, 'markers on one spot are all kept');
  for (const v of all) {
    const f = features.find((x) => x.properties.id === v.id);
    assert.ok(f, `${v.id} is drawn`);
    assert.deepEqual(f.geometry.coordinates, v.at, `${v.id} is at its vehicle's reported position`);
    if (list.some((x) => x.id === v.id)) assert.equal(f.properties.bearing, v.bearing, `${v.id} keeps its heading`);
  }
});

test('a marker is drawn with its route number inside and its pointer beyond its edge', () => {
  const [b0] = sizeMarkers(bubbles({ vehicles: [veh('v1', '15L', north(600), 180)], origin: here, predictions: null, nowS: 5 }));
  const f = bubbleData([b0]).features[0];
  assert.equal(f.properties.text, '15L');
  assert.equal(f.properties.tipOff[0], 0);
  assert.ok(f.properties.tipOff[1] < -pillHalf('15L')[1], 'the pointer sits beyond the marker\'s edge on its heading side');
});

test('every other vehicle of the feed gets a same-size marker (full colour) keeping its heading pointer, off screen too: there is no view test and no cap (#524, #535)', () => {
  const vs = [veh('a', '10', north(300), 180), veh('b', '20', north(900), 0), veh('c', '30', north(200), 90), veh('d', '40', north(5000), 0)];
  const out = restVehicles({ vehicles: vs, taken: new Set(['a']) });
  assert.deepEqual(out.map((b) => b.id), ['b', 'c', 'd'], 'every vehicle that has no main marker, the far one too');
  assert.ok(out.every((b) => b.rest && b.bearing != null), 'secondary markers keep their known heading (#524)');
  const [m] = sizeMarkers(out);
  assert.equal(m.size, MARKER_TEXT.other);
  assert.equal(MARKER_TEXT.other, MARKER_TEXT.mine, 'a rest marker is the same size as the first (#535)');
  const f = bubbleData([m]).features[0].properties;
  assert.equal(f.rest, true);
  assert.equal(f.bearing, 0, 'the same-size marker still points the way the vehicle is going');
  assert.ok(!/undefined|NaN/.test(f.label), 'a secondary marker\'s label has no time to print');
});

test('the stop grid finds the same nearest stops as scanning every stop (#469)', () => {
  const stops = [];
  for (let i = 0; i < 400; i++) stops.push({ geometry: { coordinates: [-105.1 + (i % 20) * 0.01, 39.6 + Math.floor(i / 20) * 0.01] }, properties: { id: `s${i}`, name: `n${i}`, heading: 'N' } });
  const grid = stopGrid(stops);
  for (const at of [[-105.0, 39.7], [-105.03, 39.65], [-104.95, 39.72]]) {
    assert.deepEqual(nearestStopsIn(grid, at).map((x) => x.id), nearestStops(stops, at).map((x) => x.id));
  }
  assert.deepEqual(nearestStopsIn(grid, [-100, 30]), [], 'nothing near, nothing found');
});

test('gold ring: only a vehicle predicted at the rider\'s one clear stop (#535)', () => {
  assert.equal(riderStop([{ id: 7, dist: 40 }, { id: 8, dist: 900 }]), '7', 'one stop clearly nearest');
  assert.equal(riderStop([{ id: 7, dist: 40 }]), '7');
  assert.equal(riderStop([{ id: 7, dist: 40 }, { id: 8, dist: 90 }]), null, 'ambiguous between two stops: no gold');
  assert.equal(riderStop([{ id: 7, dist: 500 }]), null, 'no stop close by: no gold');
  assert.equal(riderStop([]), null);
  const list = [
    { id: 'a', route: '52', at: [0, 0], bearing: 0, minutes: 2, est: false, stop: '7' },
    { id: 'b', route: '15', at: [0, 0], bearing: 0, minutes: 3, est: false, stop: '8' },
    { id: 'c', route: '0', at: [0, 0], bearing: 0, minutes: 4, est: true, stop: null },
    { id: 'd', route: '20', at: [0, 0], bearing: null, rest: true, stop: '7' },
  ];
  const drawn = sizeMarkers(list, '7');
  assert.deepEqual(drawn.map((b) => b.gold), [true, false, false, false], 'predicted at the rider stop only; estimate and rest never gold');
  assert.deepEqual(bubbleData(drawn).features.map((f) => f.properties.gold), [true, false, false, false]);
  assert.ok(sizeMarkers(list).every((b) => !b.gold), 'no clear stop (null): no gold anywhere');
});
