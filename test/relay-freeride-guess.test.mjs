// Which end a bus guessed to be a FreeRide is heading for (live/src/derived.mjs, makeFreeRideTracker; DESIGN.md,
// "Live data", column 20). RTD sends some buses with no route; the guessed trip's headsign alone is not enough,
// because a bus that has finished that trip and sits at a terminal can only leave toward the other end.
// Positions are the real FreeRide terminals (the first and last points of RTD's FreeRide shapes); the buses'
// positions in the first two tests are the ones seen live on 2026-12-21.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { serviceDayMidnightMs } from '../live/src/inference.mjs';
import { ALL_COLUMNS, annotateRows, makeInferenceService } from '../live/src/infer-run.mjs';
import { GUESS_TERMINAL_RADIUS_M, makeFreeRideTracker } from '../live/src/derived.mjs';

const COL = Object.fromEntries(ALL_COLUMNS.map((n, i) => [n, i]));
const UNION = { lat: 39.755015, lng: -105.002996 }; // first point of the Civic-bound shapes
const CIVIC = { lat: 39.740953, lng: -104.987043 }; // their last point
const T0 = Date.parse('2026-12-21T19:00:00Z');
const MIN = 60_000;

// The schedule's window for one FreeRide trip: scheduled 16.5 minutes, from one terminal to the other.
const trip = (headsign, startedMinAgo) => {
  const startMs = T0 - startedMinAgo * MIN;
  const [start, end] = headsign.includes('Civic') ? [UNION, CIVIC] : [CIVIC, UNION];
  return { startMs, endMs: startMs + 990_000, start, end };
};
const guess = (headsign, tripId = 'G1', evidence = {}) => ['FREE', headsign, { source: 'gtfs-block', confidence: 'medium', tripId, startsInMin: -19, ...evidence }, null];
const noRoute = (id, p) => [id, null, null, null, p.lng, p.lat, 0, T0 / 1000, 1, '', null, null, '', 'Unknown'];
const ride = (id, p, headsign = '') => [id, 'FREE', 't', null, p.lng, p.lat, 0, T0 / 1000, 1, '', null, null, headsign, 'Eastbound'];
// A point `m` metres from `from` toward `to`.
const toward = (from, to, m) => {
  const dy = (to.lat - from.lat) * 111_320, dx = (to.lng - from.lng) * 111_320 * Math.cos((from.lat * Math.PI) / 180);
  const len = Math.hypot(dx, dy), f = m / len;
  return { lat: from.lat + (to.lat - from.lat) * f, lng: from.lng + (to.lng - from.lng) * f };
};
// Runs one bus through `steps` ([seconds since T0, position]) and returns what the tracker said at each.
const drive = (headsign, startedMinAgo, steps, { id = '1664', trackerGuess = guess(headsign) } = {}) => {
  const tracker = makeFreeRideTracker();
  const window = () => trip(headsign, startedMinAgo);
  return steps.map(([s, p]) => tracker.update([noRoute(id, p)], T0 + s * 1000, { guesses: new Map([[id, trackerGuess]]), window }).get(id) ?? null);
};

test('bus 1664: sitting at the Civic end, guessed to run to Civic Center, 19 minutes into a 16.5-minute trip, can only leave for Union Station', () => {
  const p = { lat: 39.74129, lng: -104.98746 };
  assert.deepEqual(drive('Free MallRide Civic Center', 19, [[0, p], [10, p], [20, p]]), ['union', 'union', 'union']);
});

test('bus 1679: sitting at the Union end, guessed to run to Union Station, 18 minutes in, can only leave for Civic Center', () => {
  const p = { lat: 39.75505, lng: -105.00313 };
  assert.deepEqual(drive('Free MallRide Union Station', 18, [[0, p], [10, p]], { id: '1679' }), ['civic', 'civic']);
});

test('the terminal radius separates the terminal stops from the next stop on the street', () => {
  assert.equal(GUESS_TERMINAL_RADIUS_M, 90);
  // RTD's Civic Center Loop stops sit 51 m from the shape's end (inside); 16th & Cleveland, the next stop, 125 m (outside).
  const loopStop = { lat: 39.741392, lng: -104.987192 }, cleveland = { lat: 39.741796, lng: -104.987998 };
  assert.deepEqual(drive('Free MallRide Civic Center', 19, [[0, loopStop]]), ['union'], 'at the terminal, the trip over: the other end');
  assert.deepEqual(drive('Free MallRide Civic Center', 19, [[0, cleveland]]), [null], 'on the street, the trip over: nothing');
});

test('arriving: the trip is under way and the bus is at its end terminal and still moving, so that end; after a minute at rest, the other', () => {
  const arriving = [[0, toward(CIVIC, UNION, 200)], [10, toward(CIVIC, UNION, 120)], [20, toward(CIVIC, UNION, 60)], [30, CIVIC]];
  const rest = [[60, CIVIC], [90, CIVIC]];
  assert.deepEqual(drive('Free MallRide Civic Center', 14, [...arriving, ...rest, [91, CIVIC]]), ['civic', 'civic', 'civic', 'civic', 'civic', 'union', 'union']);
  assert.deepEqual(drive('Free MallRide Civic Center', 14, [[0, toward(CIVIC, UNION, 30)]]), ['civic'], 'first seen at the end, trip under way: arriving');
});

test('rest means a minute inside GPS jitter, not a minute of identical fixes', () => {
  const jitter = [0, 5, 10, 15, 20, 25].map((s, i) => [s * 4, toward(CIVIC, UNION, 20 + (i % 2) * 6)]);
  assert.deepEqual(drive('Free MallRide Civic Center', 14, jitter).slice(-2), ['union', 'union']);
});

test('mid-street with no movement: the guessed headsign, while the schedule says the trip is under way', () => {
  const mid = { lat: 39.7473, lng: -104.99498 };
  assert.deepEqual(drive('Free MallRide Union Station', 6, [[0, mid], [10, mid]]), ['union', 'union']);
  assert.deepEqual(drive('Free MallRide Union Station', 19, [[0, mid]]), [null], 'the trip should be over');
  assert.deepEqual(drive('Free MallRide Union Station', -3, [[0, mid]]), [null], 'the trip has not started');
});

test('a guess contradicted by movement: moving toward Civic Center beats a guessed trip to Union Station', () => {
  const a = { lat: 39.7473, lng: -104.99498 };
  const b = toward(a, CIVIC, 50);
  assert.deepEqual(drive('Free MallRide Union Station', 6, [[0, a], [10, b]]), ['union', 'civic']);
});

test('a bus reversing at a terminal: arrives at Civic, sits, leaves for Union with the old guess still saying Civic', () => {
  const steps = [
    [0, toward(CIVIC, UNION, 150)], [10, toward(CIVIC, UNION, 90)], [20, toward(CIVIC, UNION, 30)], [30, CIVIC], // arriving
    [100, CIVIC], // at rest for 70 s
    [110, toward(CIVIC, UNION, 40)], [120, toward(CIVIC, UNION, 90)], // leaving
  ];
  // Trip started 8 min before the first step: still under way throughout.
  assert.deepEqual(drive('Free MallRide Civic Center', 8, steps), ['civic', 'civic', 'civic', 'civic', 'union', 'union', 'union']);
});

test('movement counts only while the position is still changing', () => {
  const a = toward(CIVIC, UNION, 300), b = toward(CIVIC, UNION, 200);
  // Moves toward Civic, then reports the same place for two minutes: mid-street again, so the headsign (Union Station).
  assert.deepEqual(drive('Free MallRide Union Station', 5, [[0, a], [10, b], [140, b]]), ['union', 'civic', 'union']);
});

test('no answer without a usable guess', () => {
  const p = toward(UNION, CIVIC, 3000), tracker = makeFreeRideTracker(), window = () => trip('Free MallRide Civic Center', 5);
  const ask = (rows, guesses) => tracker.update(rows, T0, { guesses, window }).size;
  assert.equal(ask([noRoute('1', p)], new Map([['1', guess('Free MallRide Civic Center')]])), 1);
  assert.equal(ask([noRoute('1', p)], new Map([['1', ['15', 'Union Station', {}, null]]])), 0, 'another route');
  assert.equal(ask([noRoute('1', p)], new Map([['1', guess('')]])), 0, 'no headsign');
  assert.equal(ask([noRoute('1', p)], new Map()), 0, 'no guess');
  assert.equal(ask([noRoute('1', p)], null), 0, 'no guesses at all');
  assert.equal(tracker.update([noRoute('1', p)], T0, { guesses: new Map([['1', guess('Free MallRide Civic Center')]]), window: () => null }).size, 0, 'the schedule does not know the trip');
  const stale = guess('Free MallRide Civic Center'); stale[3] = 'T9';
  assert.equal(ask([noRoute('1', p)], new Map([['1', stale]])), 0, 'the bus has since got a trip: the guess is not about this row');
  assert.equal(ask([['1', 'E', 'E1', null, p.lng, p.lat, 0, 0, 1, '', null, null, '', 'North']], new Map([['1', guess('Free MallRide Civic Center')]])), 0, 'RTD names a route: nothing to guess');
});

test('rows with RTD\'s own FREE route come out exactly as before, whatever guesses are passed', () => {
  const plain = makeFreeRideTracker(), withGuesses = makeFreeRideTracker();
  const guesses = new Map([['2', guess('Free MallRide Union Station')], ['3', guess('Free MallRide Civic Center')]]), window = () => trip('Free MallRide Union Station', 5);
  const steps = [[0, { lat: 39.7450, lng: -104.9950 }], [10, { lat: 39.7480, lng: -104.9970 }], [20, { lat: 39.7480, lng: -104.9970 }]];
  for (const [s, p] of steps) {
    const rows = [ride('1', p, 'Free MallRide Civic Center'), ride('2', p), noRoute('3', p)];
    const a = plain.update(rows.slice(0, 2), T0 + s * 1000);
    const b = withGuesses.update(rows, T0 + s * 1000, { guesses, window });
    assert.equal(b.get('1'), a.get('1'));
    assert.equal(b.get('2'), a.get('2'));
  }
  assert.equal(plain.update([ride('2', steps[1][1])], T0 + 30_000).get('2'), 'union');
});

test('the target reaches column 20 of a guessed row; a known or RTD-routed row is unchanged', () => {
  const p = { lat: 39.74129, lng: -104.98746 };
  const tracker = makeFreeRideTracker();
  const guesses = Object.assign(new Map([['1664', guess('Free MallRide Civic Center')]]), { known: new Map() });
  const rows = [noRoute('1664', p), ride('1657', { lat: 39.7473, lng: -104.99498 }, 'Free MallRide Civic Center')];
  const targets = tracker.update(rows, T0, { guesses, window: () => trip('Free MallRide Civic Center', 19) });
  const out = annotateRows({ vehicles: { list: rows } }, { inferred: guesses, known: guesses.known, freeRide: targets }).vehicles.list;
  const [guessed, real] = out;
  assert.deepEqual([guessed[COL.route], guessed[COL.inferredRouteId], guessed[COL.freeRideTarget]], [null, 'FREE', 'union']);
  assert.deepEqual([real[COL.route], real[COL.inferredRouteId], real[COL.freeRideTarget]], ['FREE', null, 'civic']);
});

test('the schedule window comes from the index: when the trip runs and where its shape begins and ends', async () => {
  const LAT0 = 39.8, LON0 = -105.0, KX = 111_320 * Math.cos((LAT0 * Math.PI) / 180);
  const at = (x) => ({ lat: LAT0, lng: LON0 + x / KX });
  const shape = [], profile = [];
  for (let d = 0; d <= 10_000; d += 1000) { shape.push(Math.round(LAT0 * 1e5), Math.round(at(d).lng * 1e5), d); profile.push(d, d / 10); }
  const midnight = serviceDayMidnightMs(new Date(T0));
  const raw = {
    version: 1, feedEnd: '20271231', routes: ['FREE'], gtfsRoutes: [['FREE', 'FreeRide', '16th Street FreeRide', 3]],
    calendar: [{ service_id: 'WK', monday: '1', tuesday: '1', wednesday: '1', thursday: '1', friday: '1', saturday: '1', sunday: '1', start_date: '20260101', end_date: '20271231' }], calendarDates: [],
    shapes: { S1: shape }, profiles: [profile], trips: { F1: ['S1', 0, Math.round((T0 - midnight) / 1000 - 600), 'WK', 'FREE', 'Free MallRide Union Station', '0', ''] },
  };
  const svc = makeInferenceService({ loadIndex: async () => raw, fetchTripUpdates: async () => ({ header: { timestamp: T0 / 1000 }, entities: [] }), now: () => T0 });
  assert.equal(svc.tripWindow('F1'), null, 'the index is not loaded yet');
  await svc.run([noRoute('x', at(5000))]);
  const w = svc.tripWindow('F1');
  assert.equal(w.startMs, T0 - 600_000);
  assert.equal(w.endMs, T0 - 600_000 + 1_000_000);
  assert.ok(Math.abs(w.start.lng - at(0).lng) < 2e-5 && Math.abs(w.end.lng - at(10_000).lng) < 2e-5);
  assert.equal(svc.tripWindow('NOPE'), null);
  // The tracker with the service's window: the trip to the east end is under way and the bus is at that end.
  const tracker = makeFreeRideTracker();
  const g = new Map([['9', ['FREE', 'Free MallRide Union Station', { tripId: 'F1' }, null]]]);
  const row = noRoute('9', at(9_950));
  assert.equal(tracker.update([row], T0, { guesses: g, window: (t) => svc.tripWindow(t) }).get('9'), 'union', 'arriving');
  assert.equal(tracker.update([row], T0 + 70_000, { guesses: g, window: (t) => svc.tripWindow(t) }).get('9'), 'civic', 'has sat there');
});

// Not an assertion of speed: prints what the tracker costs per cycle, with and without guessed FreeRides (run by hand, see the PR).
test('cost of the FreeRide tracker over a 700-row cycle with eight guessed FreeRides', { skip: !process.env.BENCH }, () => {
  const rows = Array.from({ length: 700 }, (_, i) => (i % 10 ? ['b' + i, 'E', 'T' + i, null, -105 + i * 1e-4, 39.7, 0, 0, 1, '', null, null, '', 'North'] : noRoute('b' + i, { lat: 39.5 + i * 1e-4, lng: -104.9 })));
  const guesses = new Map(Array.from({ length: 8 }, (_, i) => [`b${i * 10}`, guess('Free MallRide Civic Center')]));
  for (const [label, options] of [['no guesses', {}], ['8 guessed FreeRides', { guesses, window: () => trip('Free MallRide Civic Center', 5) }]]) {
    const tracker = makeFreeRideTracker();
    const t0 = process.hrtime.bigint();
    for (let i = 0; i < 2000; i += 1) tracker.update(rows, T0 + i * 10_000, options);
    console.log(`FreeRide tracker, ${label}: ${(Number(process.hrtime.bigint() - t0) / 1e6 / 2000).toFixed(4)} ms per cycle`);
  }
});
