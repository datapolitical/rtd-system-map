// Other times (#11, DESIGN.md "Other times of the week", decided #233): the reader picks
// weekday evening, Saturday or Sunday in the Key; the map redraws for that time and the
// choice is part of the share link. Street classes at those times are measured by the build
// the same way weekday midday is (combined departures in the window), never guessed on the
// page from a route's busiest stop.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readView, writeView, withMode, withTime } from '../public/js/sheets/address.js';
import { MAP_TIMES, isMapTime, timeLabel } from '../public/js/sheets/times.js';
import { buildStreets, busStreets } from '../scripts/lib/streets.mjs';
import { busStretches } from '../scripts/lib/stretches.mjs';
import { sheetStyle, STATE } from '../public/js/sheets/style.js';
import { keySections } from '../public/js/sheets/key.js';
import { railLines } from '../scripts/lib/sheets.mjs';

const WIN = { midday: ['09:00', '15:00'], eve: ['19:00', '22:00'] };

test('the time choices are the four the Key offers, and only those', () => {
  assert.deepEqual(MAP_TIMES, ['weekday', 'evening', 'saturday', 'sunday']);
  assert.ok(isMapTime('sunday'));
  assert.ok(!isMapTime('night'));
  assert.ok(!isMapTime(''));
  assert.equal(timeLabel('weekday', WIN), 'Weekdays, 9am to 3pm');
  assert.equal(timeLabel('evening', WIN), 'Weekday evenings, 7 to 10pm');
  assert.equal(timeLabel('saturday', WIN), 'Saturday, 9am to 3pm');
  assert.equal(timeLabel('sunday', WIN), 'Sunday, 9am to 3pm');
  assert.equal(timeLabel('sunday', {}), 'Sunday', 'no measured windows: the day, never invented hours');
  assert.equal(timeLabel('whenever', WIN), 'Weekdays, 9am to 3pm', 'an unknown time is the usual one, still labelled');
});

test('the chosen time is in the share link, and a link without one is weekday daytime', () => {
  const view = { zoom: 12, center: [-104.98765, 39.74321], time: 'sunday' };
  assert.equal(writeView(view), '#12/39.74321/-104.98765?time=sunday');
  assert.deepEqual(readView(writeView(view)), { zoom: 12, center: [-104.98765, 39.74321], pick: null, station: null, mode: 'network', time: 'sunday' });
  assert.equal(readView('#12/39.7/-105').time, 'weekday', 'an old link names no time: the default');
  assert.equal(readView('#12/39.7/-105?time=night').time, 'weekday', 'an unknown time is not a time');
  assert.equal(writeView({ zoom: 12, center: [-104.98765, 39.74321] }), '#12/39.74321/-104.98765', 'the default time writes no query');
  assert.equal(writeView({ ...view, mode: 'live' }), '#12/39.74321/-104.98765?mode=live&time=sunday', 'Live carries the chosen time home');
  assert.equal(readView('#12/39.7/-105?mode=live&time=saturday').time, 'saturday');
  assert.equal(readView('#12/39.7/-105?mode=live&time=saturday').mode, 'live');
});

test('changing mode or time in the address leaves the other as it was', () => {
  assert.equal(withMode('#12/39.7/-105?time=sunday', 'live'), '#12/39.7/-105?mode=live&time=sunday');
  assert.equal(withMode('#12/39.7/-105?mode=live&time=sunday', 'network'), '#12/39.7/-105?time=sunday');
  assert.equal(withTime('#12/39.7/-105?mode=live', 'sunday'), '#12/39.7/-105?mode=live&time=sunday');
  assert.equal(withTime('#12/39.7/-105?mode=live&time=sunday', 'weekday'), '#12/39.7/-105?mode=live');
  assert.equal(withTime('#12/39.7/-105', 'evening'), '#12/39.7/-105?time=evening');
  assert.equal(withTime('#12/39.7/-105', 'whenever'), '#12/39.7/-105', 'an unknown time changes nothing');
});

// Streets by combined departures, now also at evening, Saturday and Sunday (streets.mjs):
// made-up routes near (0, 0) with no measured cells, so each time falls back to that
// route's own measured headway at that time, both ways.
const KM = 1 / 111.32;
const at = ([x, y]) => [x * KM, y * KM];
const routeT = (name, path, props) => ({
  type: 'Feature',
  geometry: { type: 'LineString', coordinates: path.map(at) },
  properties: { route: name, mode: 'bus', tier: 'frequent', wk: 15, ...props },
});

test('a street carries each time its own class, measured the same way as weekday', () => {
  const out = busStreets([routeT('1', [[0, 0], [5, 0]], { wk_eve: 30, eve_tier: 'every30', sa: 60, sa_tier: 'hourly', sa_trips: 20, su: null, su_tier: 'none', su_trips: 0 })], new Map(), { precision: 6 });
  assert.equal(out.length, 1);
  const p = out[0].properties;
  assert.equal(p.cls, 'c15', 'weekday every 15');
  assert.equal(p.ce, 'c30', 'weekday evening every 30');
  assert.equal(p.cs, 'c60', 'Saturday hourly');
  assert.equal(p.nu, true, 'no Sunday service at all');
  assert.equal(p.cu, undefined, 'a not-running street has no Sunday class');
  assert.equal(p.he, 30);
  assert.equal(p.hs, 60);
});

test('a street whose buses run that day but not in the window is part-time at that time', () => {
  // Saturday trips exist (sa_trips) but none in the 9am-3pm window (no Saturday headway);
  // every other time behaves normally.
  const out = busStreets([routeT('1', [[0, 0], [5, 0]], { wk_eve: 15, eve_tier: 'frequent', sa: null, sa_tier: 'limited', sa_trips: 4, su: 15, su_tier: 'frequent', su_trips: 40 })], new Map(), { precision: 6 });
  const p = out[0].properties;
  assert.equal(p.ts, 'limited');
  assert.equal(p.cs, undefined);
  assert.equal(p.ns, undefined, 'it runs Saturdays, just not then');
  assert.equal(p.cu, 'c15');
  assert.equal(p.ce, 'c15');
});

test('measured cells at another time class the street there, whatever weekday says', () => {
  const every15 = Array.from({ length: 24 }, (_, i) => 9 * 3600 + i * 900);
  // Weekday and evening windows empty at the measured cell; Saturday midday full.
  const cell = { at: at([2.5, 0]), dir: [1, 0], tier: 'frequent', with: [], against: [], eveWith: [], eveAgainst: [], saWith: every15, saAgainst: every15, suWith: [], suAgainst: [] };
  const loads = new Map([['1', [cell]]]);
  const out = buildStreets([routeT('1', [[0, 0], [5, 0]], { sa_trips: 40, su_trips: 0 })], loads, { precision: 6 }).streets;
  assert.equal(out.length, 1, JSON.stringify(out.map((f) => f.properties)));
  const p = out[0].properties;
  assert.equal(p.cs, 'c15', 'Saturday measured every 15 in the window');
  assert.equal(p.ne, true, 'no measured evening departure and no evening headway');
  assert.equal(p.nu, true);
});

// Stretches (stretches.mjs): departures past a cell in each window, so the street graph
// can combine them at each time. A tiny feed: weekday every 15 min 6:00-20:00, Saturday
// hourly 9:00-15:00, no Sunday service.
const dates = { weekday: { services: ['WK'] }, saturday: { services: ['SA'] }, sunday: { services: ['SU'] } };
const csv = (rows) => rows.map((r) => r.join(',')).join('\n');
const clock = (s) => `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:00`;
function along2(path) {
  const out = [path[0]];
  for (let i = 1; i < path.length; i++) {
    const [a, b] = [path[i - 1], path[i]];
    const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.1));
    for (let k = 1; k <= n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  }
  return out;
}
function feedTimes() {
  const path = [[0, 0], [5, 0]];
  const shapes = [['shape_id', 'shape_pt_sequence', 'shape_pt_lon', 'shape_pt_lat']];
  const stops = [['stop_id', 'stop_lon', 'stop_lat']];
  const trips = [['route_id', 'service_id', 'trip_id', 'direction_id', 'shape_id']];
  const times = [['trip_id', 'arrival_time', 'departure_time', 'stop_id', 'stop_sequence']];
  const marks = Array.from({ length: 13 }, (_, k) => k * 0.4);
  const stopId = new Map();
  const idAt = (pt) => {
    const key = pt.map((v) => v.toFixed(3)).join(',');
    if (!stopId.has(key)) { stopId.set(key, `s${stopId.size}`); stops.push([stopId.get(key), pt[0] * KM, pt[1] * KM]); }
    return stopId.get(key);
  };
  const services = [
    ['WK', 6 * 3600, 20 * 3600, 15 * 60],
    ['SA', 9 * 3600, 15 * 3600, 60 * 60],
  ];
  for (const dir of [0, 1]) {
    const pts = along2(dir ? [...path].reverse() : path);
    const shape = `S${dir}`;
    pts.forEach((pt, i) => shapes.push([shape, i, pt[0] * KM, pt[1] * KM]));
    const total = (pts.length - 1) * 0.1;
    const ids = marks.map((d) => idAt(pts[Math.round((dir ? total - d : d) / 0.1)]));
    for (const [service, from, to, every] of services) {
      for (let t = from, k = 0; t < to; t += every, k++) {
        const trip = `${service}${dir}k${k}`;
        trips.push(['R', service, trip, dir, shape]);
        ids.forEach((id, i) => times.push([trip, clock(t + i * 60), clock(t + i * 60), id, i + 1]));
      }
    }
  }
  return { 'shapes.txt': csv(shapes), 'stops.txt': csv(stops), 'trips.txt': csv(trips), 'stop_times.txt': csv(times) };
}

test('a stretch knows its evening and Saturday headways, and its cells carry those windows', () => {
  const feature = {
    type: 'Feature',
    geometry: { type: 'MultiLineString', coordinates: [along2([[0, 0], [5, 0]]).map((pt) => [pt[0] * KM, pt[1] * KM])] },
    properties: { route: 'R', mode: 'bus', tier: 'frequent', wk: 15, sa: 60, su: null, wk_trips: 100, sa_trips: 12, su_trips: 0, wk_first: null, wk_last: null },
  };
  const { features, loads } = busStretches([feature], feedTimes(), dates);
  assert.equal(features.length, 1, features.map((f) => f.properties.tier).join(','));
  const p = features[0].properties;
  assert.equal(p.wk, 15);
  assert.equal(p.wk_eve, 15, 'weekday trips to 20:00 run every 15 in the 7-10pm window too');
  assert.equal(p.eve_tier, 'frequent');
  assert.equal(p.sa, 60);
  assert.equal(p.sa_tier, 'hourly');
  assert.equal(p.su, null);
  assert.equal(p.su_tier, 'none');
  const cells = loads.get('R');
  assert.ok(cells?.length, 'measured cells');
  const mid = cells[Math.floor(cells.length / 2)];
  assert.ok(mid.with.length >= 20, `weekday midday departures past the middle cell: ${mid.with.length}`);
  assert.ok(mid.eveWith.length >= 2, `evening departures past the middle cell: ${mid.eveWith.length}`);
  assert.ok(mid.saWith.length >= 4, `Saturday departures past the middle cell: ${mid.saWith.length}`);
  assert.equal(mid.suWith.length, 0, 'no Sunday service');
});

test('the style switches street classes by the chosen time, and rail by its running times', () => {
  assert.deepEqual(STATE.time, { default: 'weekday' });
  const style = sheetStyle('dark', [], ['#57C1E9'], { continuous: true });
  const bus = style.layers.find((l) => l.id === 'bus-2');
  assert.ok(bus, 'bus layer at drawing 2');
  const width = JSON.stringify(bus.paint['line-width']);
  assert.ok(width.includes('"time"'), 'bus width follows the time global state');
  assert.ok(width.includes('"ce"') && width.includes('"cs"') && width.includes('"cu"'), 'bus width reads the per-time classes');
  const opacity = JSON.stringify(bus.paint['line-opacity'] ?? null);
  assert.ok(opacity.includes('"ne"'), 'a street not running at the chosen time fades to a hairline');
  const rail = style.layers.find((l) => l.id === 'rail-2');
  assert.ok(JSON.stringify(rail.paint['line-opacity'] ?? null).includes('"rs"'), 'a rail line not running Saturday fades');
  const letter = style.layers.find((l) => l.id === 'letter-2');
  assert.ok(JSON.stringify(letter.filter).includes('"rs"'), 'its letter is not drawn on a line not running Saturday');
});

test('a rail line with no weekday service fades on the weekday view, letter and all (#437)', () => {
  // The January 2027 rehearsal (#437): RTD's feed ends the T Line on
  // 2027-01-02, but its map layer still listed T when the rehearsal build
  // ran, and the drawing carried T at full strength on the default weekday
  // view. A line's weekday running is its own fact, like its Saturday,
  // Sunday and evening running: the build measures it (`runs_wk`), the
  // sheets carry it (`rw`), and the style fades the line and drops its
  // letter where it is false. Absent on an older build: the line runs.
  const routes = {
    type: 'FeatureCollection',
    features: [{
      type: 'Feature',
      geometry: { type: 'LineString', coordinates: [[-104.99, 39.7], [-104.98, 39.71], [-104.97, 39.72]] },
      properties: { route: 'T', mode: 'rail', color: '#B71318', runs_wk: false, runs_eve: false, runs_sat: true, runs_sun: true, slot: 0 },
    }],
  };
  const [line] = railLines(routes, { id: 1, zoom: 10 });
  assert.equal(line.rw, false, 'the sheet drawing carries the weekday running flag');
  assert.equal(line.rs, true);

  const style = sheetStyle('dark', [], ['#57C1E9'], { continuous: true });
  const rail = style.layers.find((l) => l.id === 'rail-2');
  assert.ok(JSON.stringify(rail.paint['line-opacity'] ?? null).includes('"rw"'), 'a rail line not running on a weekday fades there too');
  const letter = style.layers.find((l) => l.id === 'letter-2');
  assert.ok(JSON.stringify(letter.filter).includes('"rw"'), 'its letter is not drawn on the weekday view either');
});

test('the Key at another time shows no rush-hour dash that time never draws', () => {
  const rail = [{ route: 'A', color: '#57C1E9', railKind: 'commuter' }];
  const sunday = keySections({ theme: 'dark', drawingId: 1, colors: ['#57C1E9'], rail, groupLetters: [], time: 'sunday' });
  const ids = sunday.flatMap((s) => s.rows).map((r) => r.id);
  assert.ok(!ids.includes('part-time-peak'), 'no rush-hours-only dash on a Sunday');
  assert.ok(ids.includes('part-time-limited'), 'a few trips at this time still draws dotted, far out');
  const limited = sunday.flatMap((s) => s.rows).find((r) => r.id === 'part-time-limited');
  assert.match(limited.label, /this time/i);
  const weekday = keySections({ theme: 'dark', drawingId: 1, colors: ['#57C1E9'], rail, groupLetters: [] });
  const wids = weekday.flatMap((s) => s.rows).map((r) => r.id);
  assert.ok(wids.includes('part-time-peak') && wids.includes('part-time-limited'), 'weekday keeps both rows');
});
