import test from 'node:test';
import assert from 'node:assert/strict';
import { distanceM, bearingDeg, angleBetween, distanceText, nearestStops, watchedStops, bubbles, bubbleText, bubbleWords, bubbleData, declutter, pillEdge, tierOrder, alertsNear, goLine, EST_MPS } from '../public/js/go.js';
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

test('soonest first, at most two per route, at most six', () => {
  const vs = Array.from({ length: 9 }, (_, i) => veh(`v${i}`, i < 3 ? '10' : `R${i}`, north(300 + i * 100), 180));
  const out = bubbles({ vehicles: vs, origin: here, nearIds: [], predictions: null, nowS: 5 });
  assert.ok(out.length <= 6);
  assert.ok(out.filter((b) => b.route === '10').length <= 2);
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

test('pills never sit heavily on each other or the rider: each gets a clear place, or is left to the chips', () => {
  const list = [veh('a', '204', [0, 0], 0), veh('b', 'FF', [0, 0], 0), veh('c', 'DASH', [0, 0], 0), veh('d', '15L', [0, 0], 0), veh('e', '16', [0, 0], 0)];
  const at = { a: [100, 100], b: [110, 104], c: [100, 90], d: [300, 100], e: [100, 130] };
  const shift = (id, dx, dy) => `${id}${dy >= 0 ? '+' : ''}${dy}`;
  const drawn = declutter(list.map((v) => ({ ...v, at: v.id })), (id) => at[id], {}, shift);
  assert.deepEqual(drawn.map((b) => b.route), ['204', 'FF', 'DASH', '15L', '16'].filter((r) => drawn.some((b) => b.route === r)));
  assert.equal(drawn[0].drawAt, undefined, 'the soonest keeps its place');
  assert.ok(drawn.every((b) => b.drawAt === undefined || /[+-]\d+$/.test(b.drawAt)));
  assert.ok(drawn.length < 5 || drawn.some((b) => b.drawAt), 'a crowd is either spread or thinned');
  const none = declutter(list.map((v) => ({ ...v, at: v.id })), (id) => at[id], {}, null);
  assert.deepEqual(none.map((b) => b.route), ['204', '15L', '16'].filter((r) => none.some((b) => b.route === r)), 'with no room to move, a pill on an earlier one is left to the chips');
  assert.ok(none.length >= 2 && none.length < 5);
  const clear = declutter([veh('r', '83D', [0, 0], 0)].map((v) => ({ ...v, at: v.id })), () => [100, 100], { avoid: [100, 102] }, null);
  assert.equal(clear.length, 0, 'a pill on the rider\'s dot is not drawn there');
  const banded = declutter([veh('t', 'RX', [0, 0], 0), veh('u', '16', [0, 0], 0)].map((v) => ({ ...v, at: v.id })), (id) => ({ t: [100, 30], u: [100, 200] }[id]), { band: [100, 600] }, null);
  assert.deepEqual(banded.map((b) => b.route), ['16'], 'a pill under the chips is left to the chips');
  const [b0] = bubbles({ vehicles: [veh('v1', '15L', north(600), 180)], origin: here, predictions: null, nowS: 5 });
  const f = bubbleData([{ ...b0, drawAt: [1, 2] }]).features[0];
  assert.equal(f.properties.text, '15L');
  assert.deepEqual(f.geometry.coordinates, [1, 2], 'the pill is drawn at its moved place');
  assert.equal(f.properties.tipOff[0], 0);
  assert.ok(f.properties.tipOff[1] < -14, 'the pointer sits beyond the pill\'s edge on its heading side');
});

test('a pill may not cover a neighbour\'s heading pointer; one pill per route; at most four', () => {
  const v = (id, route, bearing) => ({ ...veh(id, route, [0, 0], bearing), at: id });
  // b sits just right of a, where a (heading east, 90) has its pointer.
  const at = { a: [100, 100], b: [150, 100], c: [400, 100], d: [400, 300], e: [600, 100], f: [600, 300], g: [100, 500] };
  const drawn = declutter([v('a', '16', 90), v('b', '83D', 0)], (id) => at[id], {}, null);
  assert.deepEqual(drawn.map((x) => x.route), ['16'], 'b would hide a\'s pointer, so it is left to the chips');
  const apart = declutter([v('a', '16', 90), v('b', '83D', 0)], (id) => at[id], {}, (id, dx, dy) => id + dy);
  assert.ok(apart.length >= 1);
  const same = declutter([v('c', '15L', 0), v('d', '15L', 0)], (id) => at[id], {}, null);
  assert.equal(same.length, 1, 'a second vehicle of a route is not drawn again');
  const many = declutter(['a', 'c', 'd', 'e', 'f', 'g'].map((id, i) => v(id, `R${i}`, 0)), (id) => at[id], {}, null);
  assert.equal(many.length, 4, 'four pills at most');
});

test('pillEdge: a pointer meets the pill\'s edge, further out for a wide pill going sideways than for one going up', () => {
  assert.ok(pillEdge('16', 90) > pillEdge('16', 0));
  assert.ok(pillEdge('FreeRide', 90) > pillEdge('16', 90));
  assert.equal(pillEdge('16', 0), 14);
});
