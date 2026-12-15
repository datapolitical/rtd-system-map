// Journey answer-key tests (#333 steps 1-2). Synthetic mini-GTFS and
// hand-encoded GTFS-realtime only: fixture names/ids are invented, never
// RTD facts. Hand-computed expectations (e.g. the 10:15 departure) anchor
// the answer key independently of the generator; wrong answers must fail.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { zipSync, strToU8 } from 'fflate';
import {
  alertsForRoute, buildFeed, coherentRoutePrefixes, decodeRtFeed, facilitiesNear, gradeAnswer,
  lastDeparture, nextDepartures, normalizeFacilities, parseCsv, predictedDeparture,
  railLinesAtStation, readGtfsZip, routesAtStop, servicesOn, stationServed,
  stopsWithin, tierOfHeadway, windowHeadway, nextDateOfKind,
} from '../qa/journeys/answer-key.mjs';
import { generateTasks, gradeJourney, START_SMALL_IDS } from '../qa/journeys/tasks.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const AT = new Date('2026-01-05T17:07:00Z'); // Mon 2026-01-05 10:07 in the fixture timezone
const MON = '20260105';

// --- synthetic GTFS ----------------------------------------------------------

const fmt = (sec) => `${String(Math.floor(sec / 3600)).padStart(2, '0')}:${String(Math.floor((sec % 3600) / 60)).padStart(2, '0')}:00`;

function fixtureTexts() {
  const stops = [
    ['CEN', '', 'Central Station', '-104.9900', '39.7500', ''],
    ['CEN1', '', 'Central Station', '-104.9900', '39.7501', 'CEN'],
    ['CEN2', '', 'Central Station', '-104.9900', '39.7499', 'CEN'],
    ['APT', '', 'Airport Station', '-104.6700', '39.8600', ''],
    ['APT1', '', 'Airport Station', '-104.6700', '39.8601', 'APT'],
    ['NOR1', '', 'North Station', '-104.9900', '39.8500', 'NOR'],
    ['NOR', '', 'North Station', '-104.9900', '39.8500', ''],
    ['SOU', '', 'South Station', '-104.9900', '39.6500', ''],
    ['SOU1', '', 'South Station', '-104.9900', '39.6499', 'SOU'],
    ['CLS', '', 'Closed Station', '-105.1000', '39.9000', ''],
    ['CLS1', '', 'Closed Station', '-105.1000', '39.9001', 'CLS'],
    ['BUS1', '1001', 'Main Street & 1st', '-104.9890', '39.7510', ''],
    ['BUS2', '1002', 'Main Street & 10th', '-104.9900', '39.7600', ''],
    ['BUS3', '1003', 'Faraway Road', '-105.0500', '39.7500', ''],
  ];
  const trips = [];
  const stopTimes = [];
  let n = 0;
  const addTrip = (routeId, service, dir, headsign, shape, calls) => {
    const tripId = `T${++n}`;
    trips.push([tripId, service, routeId, headsign, dir, shape]);
    calls.forEach(([stopId, sec], i) => stopTimes.push([tripId, fmt(sec), fmt(sec), stopId, String((i + 1) * 10)]));
    return tripId;
  };
  const every = (fromMin, toMin, stepMin) => { const out = []; for (let m = fromMin; m <= toMin; m += stepMin) out.push(m * 60); return out; };
  // L1: Central <-> Airport, hourly on weekdays
  for (const s of every(6 * 60 + 30, 21 * 60 + 30, 60)) addTrip('RL1', 'WD', '0', 'Airport Station', 'SHL1', [['CEN1', s], ['APT1', s + 30 * 60]]);
  for (const s of every(7 * 60, 22 * 60, 60)) addTrip('RL1', 'WD', '1', 'Central Station', 'SHL1', [['APT1', s], ['CEN1', s + 30 * 60]]);
  // L2: Central -> North, and Central -> South, hourly on weekdays
  for (const s of every(6 * 60 + 15, 21 * 60 + 15, 60)) addTrip('RL2', 'WD', '0', 'North Station', 'SHL2', [['CEN2', s], ['NOR1', s + 20 * 60]]);
  for (const s of every(6 * 60 + 45, 21 * 60 + 45, 60)) addTrip('RL2', 'WD', '0', 'South Station', 'SHL2', [['CEN2', s], ['SOU1', s + 20 * 60]]);
  for (const s of every(7 * 60, 22 * 60, 60)) addTrip('RL2', 'WD', '1', 'Central Station', 'SHL2', [['NOR1', s], ['CEN2', s + 20 * 60]]);
  // Bus 10: every 15 min weekdays, every 30 Sundays
  for (const s of every(6 * 60, 21 * 60, 15)) { addTrip('R10', 'WD', '0', 'Faraway Road', 'SH10', [['BUS1', s], ['BUS2', s + 300], ['BUS3', s + 600]]); addTrip('R10', 'WD', '1', 'Main Street & 1st', 'SH10', [['BUS3', s + 420], ['BUS2', s + 720], ['BUS1', s + 1020]]); }
  for (const s of every(8 * 60, 20 * 60, 30)) { addTrip('R10', 'SU', '0', 'Faraway Road', 'SH10', [['BUS1', s], ['BUS2', s + 300], ['BUS3', s + 600]]); addTrip('R10', 'SU', '1', 'Main Street & 1st', 'SH10', [['BUS3', s + 420], ['BUS2', s + 720], ['BUS1', s + 1020]]); }
  // Bus 42: hourly
  for (const s of every(6 * 60, 21 * 60, 60)) { addTrip('R42', 'WD', '0', 'Main Street & 1st', 'SH42', [['BUS3', s], ['BUS2', s + 300], ['BUS1', s + 600]]); addTrip('R42', 'WD', '1', 'Faraway Road', 'SH42', [['BUS1', s + 1800], ['BUS2', s + 2100], ['BUS3', s + 2400]]); }
  for (const s of every(8 * 60, 20 * 60, 60)) addTrip('R42', 'SU', '0', 'Main Street & 1st', 'SH42', [['BUS3', s], ['BUS2', s + 300], ['BUS1', s + 600]]);

  const csv = (header, rows) => [header, ...rows.map((r) => r.join(','))].join('\n') + '\n';
  return {
    'agency.txt': csv('agency_id,agency_name,agency_url,agency_timezone', [['A', 'Fixture Transit', 'https://example.invalid', 'America/Denver']]),
    'feed_info.txt': csv('feed_publisher_name,feed_lang,default_lang,feed_start_date,feed_end_date,feed_version', [['Fixture', 'en', 'en', '20260101', '20261231', 'fixture-1']]),
    'calendar.txt': csv('service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date', [
      ['WD', '1', '1', '1', '1', '1', '0', '0', '20260101', '20261231'],
      ['SA', '0', '0', '0', '0', '0', '1', '0', '20260101', '20261231'],
      ['SU', '0', '0', '0', '0', '0', '0', '1', '20260101', '20261231'],
    ]),
    'calendar_dates.txt': csv('agency_id,service_id,date,exception_type', [['A', 'WD', '20260106', '2']]),
    'routes.txt': csv('route_id,route_short_name,route_long_name,route_type', [
      ['RL1', 'L1', 'Airport Line', '2'],
      ['RL2', 'L2', 'North Line', '2'],
      ['R10', '10', 'Tenth Street', '3'],
      ['R42', '42', 'Forty-second Street', '3'],
    ]),
    'stops.txt': csv('stop_id,stop_code,stop_name,stop_lon,stop_lat,parent_station', stops),
    'trips.txt': csv('trip_id,service_id,route_id,trip_headsign,direction_id,shape_id', trips),
    'stop_times.txt': csv('trip_id,departure_time,arrival_time,stop_id,stop_sequence,pickup_type', stopTimes.map((r) => [...r, ''])),
    'shapes.txt': csv('shape_id,shape_pt_sequence,shape_pt_lon,shape_pt_lat', [
      ['SHL1', '1', '-104.9900', '39.7500'], ['SHL1', '2', '-104.6700', '39.8600'],
      ['SH10', '1', '-104.9890', '39.7510'], ['SH10', '2', '-105.0500', '39.7500'],
    ]),
  };
}

const texts = fixtureTexts();
const feed = buildFeed(texts, { sha256: 'fixture' });

// --- hand-encoded GTFS-realtime ----------------------------------------------

function varint(value) {
  let v = BigInt.asUintN(64, BigInt(value));
  const out = [];
  do { let b = Number(v & 0x7fn); v >>= 7n; if (v) b |= 0x80; out.push(b); } while (v);
  return out;
}
const tag = (field, wire) => varint((field << 3) | wire);
const vField = (field, value) => [...tag(field, 0), ...varint(value)];
const msgField = (field, bytes) => [...tag(field, 2), ...varint(bytes.length), ...bytes];
const sField = (field, s) => msgField(field, [...new TextEncoder().encode(s)]);
const translated = (text) => msgField(1, sField(1, text));

function rtBytes({ alertRoute = null, delayTrip = null, delaySec = 0, delayStop = null } = {}) {
  const entities = [];
  if (alertRoute) {
    const alert = [
      ...msgField(1, [...vField(1, 1767225600), ...vField(2, 1893456000)]), // period
      ...msgField(5, sField(2, alertRoute)), // selector: route_id
      ...vField(6, 1), ...vField(7, 2),
      ...msgField(10, translated('Delays on the 10')),
      ...msgField(11, translated('Expect delays of about five minutes.')),
    ];
    entities.push(msgField(2, [...sField(1, 'alert-1'), ...msgField(5, alert)]));
  }
  if (delayTrip) {
    const update = [
      ...msgField(1, [...sField(1, delayTrip), ...sField(5, alertRoute ?? '')]),
      ...msgField(2, [...sField(4, delayStop), ...msgField(3, vField(1, delaySec))]),
    ];
    entities.push(msgField(2, [...sField(1, 'tu-1'), ...msgField(3, update)]));
  }
  const header = msgField(1, [...sField(1, '2.0'), ...vField(3, 1767638820)]);
  return new Uint8Array([...header, ...entities.flat()]);
}

// --- tests ---------------------------------------------------------------------

test('independence: the answer key imports no build code and hardcodes no network', () => {
  for (const name of ['answer-key.mjs', 'tasks.mjs']) {
    const src = readFileSync(path.join(ROOT, 'qa/journeys', name), 'utf8');
    assert.doesNotMatch(src, /from\s+['"][^'"]*\b(scripts|public|live)\//, `${name} must not import build code`);
    assert.doesNotMatch(src, /meta\.json|public\/data/, `${name} must not read build output`);
    assert.doesNotMatch(src, /Union Station|\bDEN\b/, `${name} must not hardcode a station`);
    assert.doesNotMatch(src, /from\s+['"](?!node:|fflate|\.\/)[^'"]+['"]/, `${name} imports only node:, fflate, and itself`);
  }
});

test('CSV parser handles quoted commas', () => {
  assert.deepEqual(parseCsv('a,b\n"x,y",z\n'), [{ a: 'x,y', b: 'z' }]);
});

test('GTFS zip round-trip: readGtfsZip + buildFeed', () => {
  const zip = zipSync(Object.fromEntries(Object.entries(texts).map(([k, v]) => [k, strToU8(v)])));
  const { texts: out, sha256 } = readGtfsZip(zip);
  assert.match(sha256, /^[0-9a-f]{64}$/);
  const f2 = buildFeed(out);
  assert.equal(f2.routes.get('R10').name, '10');
  assert.equal(f2.stops.get('CEN1').parent, 'CEN');
});

test('servicesOn honours weekday flags and calendar exceptions', () => {
  assert.ok(servicesOn(feed, MON).has('WD'));
  assert.ok(!servicesOn(feed, '20260106').has('WD'), '2026-01-06 is removed by exception');
  assert.ok(servicesOn(feed, '20260111').has('SU'), '2026-01-11 is a Sunday');
});

test('next departure: hand-computed 10:15, and a wrong clock fails', () => {
  const next = nextDepartures(feed, 'BUS1', { at: AT, route: 'R10', limit: 1 })[0];
  assert.equal(next.clock, '10:15');
  const task = { id: 'C1', check: { kind: 'next-departure' }, expected: { seconds: next.seconds } };
  assert.equal(gradeAnswer(task, '10:15').verdict, 'right');
  const wrong = gradeAnswer(task, '11:15');
  assert.equal(wrong.verdict, 'wrong');
  assert.equal(wrong.severity, 'false information');
  assert.equal(gradeAnswer(task, null).verdict, 'unanswered');
});

test('next departure after midnight comes from the previous service date', () => {
  const late = new Date('2026-01-06T07:30:00Z'); // Mon 00:30 Denver, after last WD bus
  const next = nextDepartures(feed, 'BUS1', { at: late, route: 'R10', limit: 1 })[0];
  assert.equal(next.clock, '06:00'); // Tuesday's first bus (2026-01-06 exception off? no: exception removes WD that day)
  // 20260106 WD is removed, so the next WD service date is Wednesday 2026-01-07.
  assert.equal(next.serviceDate, '20260107');
});

test('last departure and headways match the fixture by hand', () => {
  const last = lastDeparture(feed, 'BUS1', { dateYmd: MON, route: 'R10' });
  // 21:00 is BUS1's last boardable R10 trip: direction 1 later returns to BUS1 at 21:17,
  // but that is its trip's last stop, where nobody boards (the map's card omits it too).
  assert.equal(last.clock, '21:00');
  assert.equal(last.direction, '0');
  const midday10 = windowHeadway(feed, 'R10', { dateYmd: MON });
  assert.equal(midday10.headwayMinutes, 15);
  assert.equal(tierOfHeadway(15), '15-min-or-better');
  const sunday = nextDateOfKind(feed, MON, 'sunday');
  assert.equal(windowHeadway(feed, 'R10', { dateYmd: sunday }).headwayMinutes, 30);
  assert.equal(windowHeadway(feed, 'R42', { dateYmd: sunday }).headwayMinutes, 60);
});

test('an after-midnight departure grades by clock across midnight; two ordinary times do not wrap', () => {
  // A card says "12:10am" for GTFS's 24:10.
  const late = { id: 'C3', check: { kind: 'last-departure' }, expected: { seconds: 24 * 3600 + 10 * 60 } };
  assert.equal(gradeAnswer(late, '00:10').verdict, 'right');
  assert.equal(gradeAnswer(late, '00:45').verdict, 'wrong', '35 minutes late is still wrong');
  // Two ordinary times a day apart must not pass: 23:59 vs 00:01 is 23h58m, not 2 minutes.
  const eve = { id: 'C1', check: { kind: 'next-departure' }, expected: { seconds: 23 * 3600 + 59 * 60 } };
  assert.equal(gradeAnswer(eve, '00:01').verdict, 'wrong');
});

test('windowHeadway measures the busiest stop per direction, not the sparsest stop on the route (Run 3)', () => {
  // Real-feed catch (route 10, Sunday): the route runs every 30 min at
  // its busy stops in both directions, but a short-turn stop sees only
  // some trips. Taking the maximum headway over every stop reported 61
  // min where the panel (and the timetable) say 30.
  const csv = (header, rows) => [header, ...rows.map((r) => r.join(','))].join('\n') + '\n';
  const trips = [];
  const stopTimes = [];
  let n = 0;
  const addTrip = (dir, from, to, sec) => {
    n += 1;
    const id = `T${n}`;
    trips.push([id, 'WD', 'R1', to, String(dir), 'SH']);
    const fmt = (s) => `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:00`;
    stopTimes.push([id, fmt(sec), fmt(sec), from, '1', '']);
    stopTimes.push([id, fmt(sec + 600), fmt(sec + 600), to, '2', '']);
  };
  for (let s = 9 * 3600; s < 12 * 3600; s += 1800) addTrip(0, 'A', 'B', s);
  for (let s = 9 * 3600; s < 12 * 3600; s += 1800) addTrip(1, 'B', 'A', s);
  addTrip(0, 'C', 'B', 9 * 3600);
  addTrip(0, 'C', 'B', 11 * 3600 + 60);
  const f = buildFeed({
    'agency.txt': csv('agency_id,agency_name,agency_url,agency_timezone', [['A', 'Fixture', 'https://example.invalid', 'America/Denver']]),
    'feed_info.txt': csv('feed_publisher_name,feed_lang,default_lang,feed_start_date,feed_end_date,feed_version', [['F', 'en', 'en', '20260101', '20261231', 'f1']]),
    'calendar.txt': csv('service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date', [['WD', '1', '1', '1', '1', '1', '1', '1', '20260101', '20261231']]),
    'calendar_dates.txt': csv('agency_id,service_id,date,exception_type', []),
    'routes.txt': csv('route_id,route_short_name,route_long_name,route_type', [['R1', '1', 'One', '3']]),
    'stops.txt': csv('stop_id,stop_code,stop_name,stop_lon,stop_lat,parent_station', [['A', '', 'A', '-104.99', '39.75', ''], ['B', '', 'B', '-104.98', '39.75', ''], ['C', '', 'C', '-104.985', '39.75', '']]),
    'trips.txt': csv('trip_id,service_id,route_id,trip_headsign,direction_id,shape_id', trips),
    'stop_times.txt': csv('trip_id,departure_time,arrival_time,stop_id,stop_sequence,pickup_type', stopTimes),
    'shapes.txt': csv('shape_id,shape_pt_sequence,shape_pt_lon,shape_pt_lat', [['SH', '1', '-104.99', '39.75']]),
  });
  assert.equal(windowHeadway(f, 'R1', { dateYmd: '20260105', window: [9 * 3600, 12 * 3600] }).headwayMinutes, 30,
    'the sparse short-turn stop must not set the route headway');
});

test('line-ends: a via-headsign alias does not make a terminal ambiguous (Run 3)', () => {
  // Route 21 on the real feed: one terminal's headsign reads
  // "… via Evans", so token-subset matching made the rider's "Evans"
  // end ambiguous between Evans Station and the via terminal.
  const task = {
    id: 'P4', check: { kind: 'line-ends' },
    expected: {
      terminals: [
        { id: 'AUR', name: 'Aurora Metro Center Station', names: ['Aurora Metro Center Station', 'Aurora Metro Cntr via Evans'] },
        { id: 'EVA', name: 'Evans Station', names: ['Evans Station', 'Evans Station Gate C'] },
      ],
    },
  };
  assert.equal(gradeAnswer(task, ['Evans', 'Aurora Metro Center']).verdict, 'right');
});

test('grading a headway tier: wrong tier fails, right tier passes', () => {
  const task = { id: 'X', check: { kind: 'headway-tier' }, expected: { headwayMinutes: 15 } };
  assert.equal(gradeAnswer(task, '15-min-or-better').verdict, 'right');
  assert.equal(gradeAnswer(task, 15).verdict, 'right');
  assert.equal(gradeAnswer(task, 'hourly').verdict, 'wrong');
});

test('rail lines at Central, station service, and nearby stops', () => {
  const lines = railLinesAtStation(feed, 'CEN', { dateYmd: MON });
  assert.deepEqual(lines.map((l) => l.routeName), ['L1', 'L2']);
  assert.ok(lines[0].directions.some((d) => d.terminalStation === 'APT'));
  assert.equal(stationServed(feed, 'CEN', { fromYmd: MON }).served, true);
  assert.equal(stationServed(feed, 'CLS', { fromYmd: MON }).served, false);
  const servedTask = { id: 'R4', check: { kind: 'station-served' }, expected: { served: false } };
  assert.equal(gradeAnswer(servedTask, 'no').verdict, 'right');
  assert.equal(gradeAnswer(servedTask, 'yes').verdict, 'wrong');
  const near = stopsWithin(feed, -104.99, 39.75, 250).map((x) => x.stop.stopId);
  assert.ok(near.includes('BUS1') && !near.includes('BUS2'));
  assert.deepEqual(routesAtStop(feed, 'BUS1', { dateYmd: MON }).map((r) => r.routeName), ['10', '42']);
});

test('GTFS-RT alerts: decoder finds the alert, saying "none" fails', () => {
  const rt = decodeRtFeed(rtBytes({ alertRoute: 'R10' }));
  const alerts = alertsForRoute(rt, feed, { route: 'R10', at: AT });
  assert.equal(alerts.length, 1);
  assert.match(alerts[0].header, /Delays on the 10/);
  assert.equal(alertsForRoute(rt, feed, { route: 'R42', at: AT }).length, 0);
  const task = { id: 'C2', check: { kind: 'alerts' }, expected: { alerts } };
  assert.equal(gradeAnswer(task, ['Delays on the 10']).verdict, 'right');
  assert.equal(gradeAnswer(task, []).verdict, 'wrong', 'claiming no alert when one is active must fail');
  const noneTask = { id: 'C2', check: { kind: 'alerts' }, expected: { alerts: [] } };
  assert.equal(gradeAnswer(noneTask, []).verdict, 'right');
  assert.equal(gradeAnswer(noneTask, ['Delays on the 10']).verdict, 'wrong', 'inventing an alert must fail');
});

test('GTFS-RT trip updates: a +300s delay is applied to that trip at that stop', () => {
  const trip10 = [...feed.trips.values()].find((t) => t.routeId === 'R10' && t.direction === '0');
  const atBus1 = feed.byTrip.get(trip10.tripId).find((e) => e.stopId === 'BUS1');
  const scheduledDeparture = new Date('2026-01-05T13:00:00Z'); // fixture trip leaves BUS1 06:00 local = 13:00Z
  assert.equal(atBus1.seconds, 6 * 3600);
  const rt = decodeRtFeed(rtBytes({ alertRoute: 'R10', delayTrip: trip10.tripId, delaySec: 300, delayStop: 'BUS1' }));
  const predicted = predictedDeparture(rt, feed, { tripId: trip10.tripId, stopId: 'BUS1', scheduledDeparture });
  assert.equal(predicted.getTime() - scheduledDeparture.getTime(), 300000);
  const noDelay = predictedDeparture(rt, feed, { tripId: 'OTHER', stopId: 'BUS1', scheduledDeparture });
  assert.equal(noDelay, null);
});

test('rail-path grading: "no direct train" passes only when there is none', () => {
  const noneTask = { id: 'P2', check: { kind: 'rail-path' }, expected: { direct: false, line: null } };
  assert.equal(gradeAnswer(noneTask, { direct: false }).verdict, 'right');
  assert.equal(gradeAnswer(noneTask, 'no direct train').verdict, 'right');
  assert.equal(gradeAnswer(noneTask, { line: 'L1' }).verdict, 'wrong');
  const directTask = { id: 'V1', check: { kind: 'rail-path' }, expected: { direct: true, line: 'L1' } };
  assert.equal(gradeAnswer(directTask, { line: 'L1' }).verdict, 'right');
  assert.equal(gradeAnswer(directTask, { direct: false }).verdict, 'wrong');
});

test('ArcGIS facilities: normalization and nearest, wrong facility fails', () => {
  const facilities = normalizeFacilities([
    { attributes: { NAME: 'Near Lot', AUTOS: 120 }, geometry: { x: -104.988, y: 39.751 } },
    { attributes: { NAME: 'Far Lot', AUTOS: 900 }, geometry: { x: -105.05, y: 39.75 } },
  ]);
  const nearest = facilitiesNear(facilities, -104.99, 39.75)[0];
  assert.equal(nearest.name, 'Near Lot');
  const task = { id: 'V4', check: { kind: 'facilities' }, expected: { name: 'Near Lot', spaces: 120 } };
  assert.equal(gradeAnswer(task, { name: 'Near Lot', spaces: 120 }).verdict, 'right');
  assert.equal(gradeAnswer(task, { name: 'Far Lot', spaces: 900 }).verdict, 'wrong');
  assert.equal(gradeAnswer(task, { name: 'Near Lot', spaces: 999 }).verdict, 'wrong');
  // Run 3: the map drops generic suffixes on cards ("41st / Fox" for the
  // facility the feed calls "41st / Fox Station"); distinctive tokens must
  // match, invented or generic-only names must still fail.
  const fox = { id: 'V4', check: { kind: 'facilities' }, expected: { name: '41st / Fox Station', spaces: 500 } };
  assert.equal(gradeAnswer(fox, { name: '41st / Fox', spaces: 500 }).verdict, 'right');
  assert.equal(gradeAnswer(fox, { name: 'Fox Station', spaces: 500 }).verdict, 'wrong', 'a dropped distinctive token is a different lot');
  assert.equal(gradeAnswer(fox, { name: 'Station', spaces: 500 }).verdict, 'wrong', 'generic words alone name no facility');
  assert.equal(gradeAnswer(fox, { name: '41st / Fox', spaces: 450 }).verdict, 'wrong');
});

// --- generator -----------------------------------------------------------------

const rtAlerts = decodeRtFeed(rtBytes({ alertRoute: 'R10' }));
const facilities = normalizeFacilities([
  { attributes: { NAME: 'Near Lot', AUTOS: 120 }, geometry: { x: -104.988, y: 39.751 } },
  { attributes: { NAME: 'Far Lot', AUTOS: 900 }, geometry: { x: -105.05, y: 39.75 } },
]);
const gen = (opts = {}) => generateTasks(feed, { seed: 7, at: AT, rtAlerts, facilities, ...opts });

test('generator is deterministic for a seed and independent of feed row order', () => {
  const a = gen();
  const b = gen();
  assert.deepEqual(a.tasks, b.tasks);
  // Reverse stops.txt rows: sorted pools must give the same draw.
  const lines = texts['stops.txt'].trim().split('\n');
  const shuffled = { ...texts, 'stops.txt': [lines[0], ...lines.slice(1).reverse()].join('\n') + '\n' };
  const c = generateTasks(buildFeed(shuffled, { sha256: 'fixture' }), { seed: 7, at: AT, rtAlerts, facilities });
  assert.deepEqual(c.tasks.map((t) => [t.id, t.prompt, t.expected]), a.tasks.map((t) => [t.id, t.prompt, t.expected]));
});

test('generator V4 asks for the nearest Park-n-Ride, not a nearer facility with no parking (Run 3)', () => {
  // On the real feed the facility nearest Union Station is a transit
  // center with 0 spaces: the prompt asks for a Park-n-Ride, so the
  // expected answer must skip zero-space facilities.
  const facs = normalizeFacilities([
    { attributes: { NAME: 'Center With No Parking', AUTOS: 0 }, geometry: { x: -104.9905, y: 39.7505 } },
    { attributes: { NAME: 'Real Lot', AUTOS: 300 }, geometry: { x: -104.988, y: 39.751 } },
  ]);
  const v4 = gen({ facilities: facs, tasks: ['V4'] }).tasks.find((t) => t.id === 'V4');
  assert.equal(v4.expected.name, 'Real Lot');
  assert.equal(v4.expected.spaces, 300);
});

test('a different seed draws different tasks', () => {
  const a = gen({ seed: 7 });
  let differs = false;
  for (const seed of [8, 9, 10, 11, 12]) {
    const other = gen({ seed });
    if (JSON.stringify(other.tasks.map((t) => t.expected)) !== JSON.stringify(a.tasks.map((t) => t.expected))) differs = true;
  }
  assert.ok(differs, 'some other seed must draw a different task set');
});

test('all 20 plan tasks are emitted or honestly skipped', () => {
  const { tasks, skipped } = gen();
  const ids = [...tasks.map((t) => t.id), ...skipped.map((s) => s.id)].sort();
  assert.deepEqual(ids, ['A1', 'A2', 'A3', 'C1', 'C2', 'C3', 'C4', 'P1', 'P2', 'P3', 'P4', 'P5', 'R1', 'R2', 'R3', 'R4', 'V1', 'V2', 'V3', 'V4']);
  assert.deepEqual(skipped.map((s) => s.id), ['P5']);
  for (const t of tasks) {
    assert.ok(t.prompt && t.finishLine && t.personaLabel, `${t.id} needs prompt, finish line, persona`);
    if (t.gradedBy === 'answer-key') assert.ok(t.expected !== null && t.expected !== undefined, `${t.id} needs an expected answer`);
  }
  const byId = Object.fromEntries(tasks.map((t) => [t.id, t]));
  assert.deepEqual(byId.R1.expected.routes, ['10']);
  assert.deepEqual(byId.V3.expected.routes, ['10', '42']);
  assert.equal(byId.R2.check.radiusM, 250, 'R2 is anchored on the station, not a 2 km circle');
  assert.deepEqual(byId.R2.expected.routes, ['10'], 'only the 15-minute bus is frequent at the hub');
  assert.equal(byId.V1.expected.boardingStation, 'APT', 'V1 boards at the airport terminus station');
  assert.equal(byId.V1.expected.line, 'L1');
});

test('a family name is the same service as its variant subname, and no other', () => {
  const routes = [
    { name: 'FF1', longName: 'Flatiron Flyer' }, { name: 'FF2', longName: 'Flatiron Flyer' },
    { name: 'FF3', longName: 'Flatiron Flyer' }, { name: 'FF4', longName: 'Flatiron Flyer' },
    { name: 'FF5', longName: 'Flatiron Flyer' },
    { name: '0', longName: 'Broadway' }, { name: '0B', longName: 'South Broadway' }, { name: '0L', longName: 'South Broadway Limited' },
    { name: '15', longName: 'East Colfax Avenue' }, { name: '15L', longName: 'East Colfax Limited' },
  ];
  const familyPrefixes = coherentRoutePrefixes(routes);
  assert.ok(familyPrefixes.includes('ff'), 'FF names the FF1-FF5 family');
  assert.ok(!familyPrefixes.includes('0'), '0 is not a family over 0B/0L (different services)');
  assert.ok(!familyPrefixes.includes('15'), '15 is not a family over 15L (different services)');
  const task = (routes) => ({ id: 'R1', check: { kind: 'route-list' }, expected: { routes, familyPrefixes } });
  assert.equal(gradeAnswer(task(['FF1']), ['FF']).verdict, 'right', 'the rider sees the family chip FF');
  assert.equal(gradeAnswer(task(['FF']), ['FF1']).verdict, 'right', 'a variant names the same family service');
  assert.equal(gradeAnswer(task(['FF1', 'FF2']), ['FF']).verdict, 'right', 'one family chip covers every variant in the key');
  assert.equal(gradeAnswer(task(['0B']), ['0']).verdict, 'wrong', '0 must not stand for 0B');
  assert.equal(gradeAnswer(task(['15L']), ['15']).verdict, 'wrong', '15 must not stand for 15L');
  assert.equal(gradeAnswer(task(['FF1']), ['FF2']).verdict, 'wrong', 'a different variant is not the expected one');
});

function correctAnswer(task) {
  const e = task.expected;
  switch (task.check.kind) {
    case 'next-departure': return e.clock;
    case 'last-departure': return e.clock;
    case 'alerts': return e.alerts.map((a) => a.header);
    case 'rail-path': return { line: e.line };
    case 'composite': {
      const out = {};
      for (const part of task.check.parts) {
        const exp = e[part.from];
        if (part.kind === 'route-list') out[part.from] = Array.isArray(exp) ? exp : exp.routes;
        else if (part.kind === 'line-ends') out[part.from] = e.terminals ? e.terminals.map((t) => t.name) : (Array.isArray(exp) ? exp : exp.ends);
        else if (part.kind === 'next-departure') out[part.from] = exp.clock;
        else if (part.kind === 'headway-minutes') out[part.from] = exp;
        else out[part.from] = exp;
      }
      return out;
    }
    default: throw new Error(`no correct-answer builder for ${task.id} (${task.check.kind})`);
  }
}

test('start-small slice (C1 C2 C4 V1 V2): correct answers pass, planted wrong answers fail', () => {
  const { tasks, skipped } = generateTasks(feed, { seed: 7, at: AT, rtAlerts, tasks: START_SMALL_IDS });
  assert.deepEqual(tasks.map((t) => t.id).sort(), [...START_SMALL_IDS].sort());
  assert.deepEqual(skipped, []);
  for (const task of tasks) {
    assert.equal(gradeJourney(task, correctAnswer(task)).verdict, 'right', `${task.id} correct answer must pass: ${JSON.stringify(gradeJourney(task, correctAnswer(task)))}`);
  }
  const byId = Object.fromEntries(tasks.map((t) => [t.id, t]));
  assert.equal(gradeJourney(byId.C1, '23:59').verdict, 'wrong');
  assert.equal(gradeJourney(byId.C2, correctAnswer(byId.C2).length ? [] : ['Invented delay']).verdict, 'wrong');
  // A clearly wrong tier pair for C4: both tiers the opposite of expected.
  const c4 = byId.C4.expected;
  const wrongTier = (t) => (t === '15-min-or-better' ? 'hourly' : '15-min-or-better');
  assert.equal(gradeJourney(byId.C4, { tier: wrongTier(c4.tier), middayTier: wrongTier(c4.middayTier) }).verdict, 'wrong');
  assert.equal(gradeJourney(byId.V1, { line: 'No Such Line' }).verdict, 'wrong');
  const v2wrong = correctAnswer(byId.V2);
  v2wrong.lines = v2wrong.lines.slice(1);
  assert.equal(gradeJourney(byId.V2, v2wrong).verdict, 'wrong', 'dropping a line at the hub must fail');
  const v2wrongEnds = correctAnswer(byId.V2);
  v2wrongEnds.ends = [...v2wrongEnds.ends, 'Imaginary Terminal'];
  assert.equal(gradeJourney(byId.V2, v2wrongEnds).verdict, 'wrong', 'an invented line end must fail');
});

test('line-ends by terminal identity: shortened and dashed names pass, wrong terminals fail', () => {
  // Run-1 shape (#333): the card names a terminal in shortened form
  // ("Jeffco", "Mineral", en-dash) where GTFS names the station in full.
  // Grading must be by terminal-station identity, not raw headsign strings.
  const task = {
    id: 'V2', check: { kind: 'line-ends' },
    expected: {
      terminals: [
        { id: 'JEFF', name: 'Jeffco Government Center Station', names: ['Jeffco Government Center Station', 'W-Line Jeffco'] },
        { id: 'EAST', name: '124th - Eastlake Station', names: ['124th - Eastlake Station', 'Eastlake - 124th Station Track 2', '124th - Eastlake'] },
        { id: 'MIN', name: 'Littleton / Mineral Ave Station', names: ['Littleton / Mineral Ave Station', 'C-Line to Mineral'] },
      ],
    },
  };
  assert.equal(gradeAnswer(task, ['Jeffco', '124th – Eastlake', 'Mineral']).verdict, 'right', 'shortened card names (incl. en-dash) name the same terminals');
  assert.equal(gradeAnswer(task, ['Jeffco Government Center Station', 'Eastlake - 124th', 'Littleton / Mineral Ave Station']).verdict, 'right', 'full station names also name the same terminals');
  assert.equal(gradeAnswer(task, ['Jeffco', '124th – Eastlake', 'Imaginary Terminal']).verdict, 'wrong', 'an invented terminal must fail');
  assert.equal(gradeAnswer(task, ['Jeffco', '124th – Eastlake']).verdict, 'wrong', 'dropping a terminal must fail');
  assert.equal(gradeAnswer(task, ['Jeffco', 'Jeffco Government Center Station', 'Mineral']).verdict, 'wrong', 'naming one terminal twice while dropping another must fail');
  assert.equal(gradeAnswer(task, ['Station', '124th – Eastlake', 'Mineral']).verdict, 'wrong', 'a generic word alone names no terminal');
  const ambiguous = {
    id: 'V2', check: { kind: 'line-ends' },
    expected: {
      terminals: [
        { id: 'APT', name: 'Airport Station', names: ['Airport Station'] },
        { id: 'APTW', name: 'Airport West Station', names: ['Airport West Station'] },
      ],
    },
  };
  assert.equal(gradeAnswer(ambiguous, ['Airport', 'Airport West']).verdict, 'wrong', 'a name matching two terminals is ambiguous, not a pass');
});

test('generator V2 expected ends are outbound terminal stations, not raw headsigns', () => {
  const { tasks } = generateTasks(feed, { seed: 7, at: AT, rtAlerts, tasks: ['V2'] });
  const v2 = tasks.find((t) => t.id === 'V2');
  assert.ok(v2, 'V2 generated');
  // One outbound terminal per line-direction (dominant final station):
  // L1 -> APT; L2 direction 0 splits NOR/SOU evenly in the fixture, tie
  // breaks to NOR by station id. Inbound (hub-ending) trips excluded.
  assert.deepEqual(v2.expected.terminals.map((t) => t.id).sort(), ['APT', 'NOR'],
    'outbound terminal per line-direction from the hub (inbound headsigns excluded)');
  const shortened = { lines: v2.expected.lines, ends: ['Airport', 'North'] };
  assert.equal(gradeJourney(v2, shortened).verdict, 'right', 'card-style shortened terminal names pass');
  const wrongEnd = { lines: v2.expected.lines, ends: ['Airport', 'Central'] };
  assert.equal(gradeJourney(v2, wrongEnd).verdict, 'wrong', 'the hub itself is not an outbound end');
  const shortTurn = { lines: v2.expected.lines, ends: ['Airport', 'North', 'South'] };
  assert.equal(gradeJourney(v2, shortTurn).verdict, 'wrong', 'a non-dominant pattern terminus is not a further line end');
});

test('harness-graded tasks are not silently passed by the answer key', () => {
  const { tasks } = gen();
  const a1 = tasks.find((t) => t.id === 'A1');
  assert.equal(a1.gradedBy, 'harness');
  assert.equal(gradeJourney(a1, 'anything').verdict, 'not-gradable');
});
