// A line RTD's map draws once can be timetable routes riders know as lines of their own (#306):
// RTD's map has one 83, its timetable an 83L and an 83D that part for several kilometres, each
// running all day. Where two or more members of a family each leave the others' way and each
// run all day, each is drawn as its own line: its own frequency, lists, pick and card. Any
// other member (a short turn, a few extra trips, a rush-hour way) doesn't part a family by
// itself. Everything is read from GTFS and RTD's map: no route is named here.
import { csvRows, readCsv, shapePoints } from './gtfs.mjs';

// Meters.
export const SPLIT_FAR = 500; // a member leaves the others' way where it is this far from all of theirs
// All day: on the typical weekday, in each direction it runs, never longer than this between
// departures through these hours.
export const DAY = [9 * 3600, 18 * 3600];
export const DAY_GAP = 3 * 3600;
const NEAR = 50; // RTD's line is on a member's way within this
const SLACK = 15; // or, where RTD's line is off every member's way, about as near as the nearest
const STEP = 20;
const BLIP = 150; // a shorter run on a member's way is only a crossing of it
const GAP = 100; // and a shorter break in a run doesn't end it
const CELL = 120;

const KY = 110540;
const nameOf = (r) => r.route_short_name || r.route_id;

// Distances in meters on a flat patch: only differences of a few hundred meters matter, so the
// patch's scale is taken from the data itself.
function projection([, lat]) {
  const kx = 111320 * Math.cos((lat * Math.PI) / 180);
  return { to: ([lon, la]) => [lon * kx, la * KY], from: ([x, y]) => [Math.round((x / kx) * 1e6) / 1e6, Math.round((y / KY) * 1e6) / 1e6] };
}

function index(paths, reach = CELL) {
  const grid = new Map();
  for (const pts of paths) {
    for (let i = 1; i < pts.length; i++) {
      const [a, b] = [pts[i - 1], pts[i]];
      for (let x = Math.floor((Math.min(a[0], b[0]) - reach) / reach); x <= Math.floor((Math.max(a[0], b[0]) + reach) / reach); x++)
        for (let y = Math.floor((Math.min(a[1], b[1]) - reach) / reach); y <= Math.floor((Math.max(a[1], b[1]) + reach) / reach); y++) {
          const k = `${x},${y}`;
          (grid.get(k) ?? grid.set(k, []).get(k)).push([a, b]);
        }
    }
  }
  // Distance to the paths, or Infinity past `reach`.
  return (p) => {
    let best = Infinity;
    for (const [a, b] of grid.get(`${Math.floor(p[0] / reach)},${Math.floor(p[1] / reach)}`) ?? []) {
      const [ux, uy] = [b[0] - a[0], b[1] - a[1]];
      const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * ux + (p[1] - a[1]) * uy) / (ux * ux + uy * uy || 1)));
      best = Math.min(best, Math.hypot(p[0] - a[0] - t * ux, p[1] - a[1] - t * uy));
    }
    return best <= reach ? best : Infinity;
  };
}

// A path's points with more between them, no two farther apart than STEP; `own` marks the
// path's own points.
function dense(pts) {
  const out = pts.length ? [{ at: pts[0], own: true }] : [];
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1], pts[i]];
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / STEP));
    for (let k = 1; k <= n; k++) out.push({ at: [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n], own: k === n });
  }
  return out;
}

// Each wanted trip's first departure, in seconds after the service day's midnight.
function firstDepartures(text, wanted) {
  const first = new Map(); // trip_id -> [stop_sequence, seconds]
  const rows = csvRows(text['stop_times.txt'] ?? '');
  const header = rows.next().value ?? [];
  const [trip, departure, sequence] = ['trip_id', 'departure_time', 'stop_sequence'].map((n) => header.indexOf(n));
  for (const row of rows) {
    if (!wanted.has(row[trip]) || !row[departure]) continue;
    const at = Number(row[sequence]);
    if (first.has(row[trip]) && first.get(row[trip])[0] <= at) continue;
    const [h, m, s] = row[departure].split(':').map(Number);
    first.set(row[trip], [at, h * 3600 + m * 60 + (s || 0)]);
  }
  return new Map([...first].map(([id, [, time]]) => [id, time]));
}

/** Whether trips starting at these times, by direction, run all day (DAY, DAY_GAP). */
export function allDay(directions) {
  const lists = [...directions];
  return lists.length > 0 && lists.every((starts) => {
    const day = [DAY[0], ...starts.filter((t) => t > DAY[0] && t < DAY[1]).sort((a, b) => a - b), DAY[1]];
    return day.every((t, i) => !i || t - day[i - 1] <= DAY_GAP);
  });
}

/**
 * The families to draw as separate lines. `matches` is map code -> its GTFS routes (matchGtfs),
 * `dates` the typical days (representativeDates): their trips' shapes are the members' ways, and
 * the weekday's departures say which run all day. Returns `{ forks, projected }`: map code ->
 * the lines to draw, each `{ name, routes: [GTFS route], paths }`, and the projection the paths
 * are in. A bus family is in `forks` where two or more members each go more than SPLIT_FAR from
 * every other's way and run all day; each of those is a line, and any others stay together as
 * one more, by the member's name or, if several, the map's code.
 */
export function forkedFamilies(text, dates, matches) {
  const running = new Set(Object.values(dates).flatMap((d) => d.services));
  const weekday = new Set(dates.weekday?.services ?? []);
  const family = new Map(); // GTFS route_id -> [code, member name]
  const members = new Map(); // code -> name -> { name, routes, shapes, trips }
  for (const [code, found] of matches) {
    if (found.length < 2 || !found.every((r) => String(r.route_type) === '3')) continue;
    const byName = new Map();
    for (const r of found) {
      const name = nameOf(r);
      (byName.get(name) ?? byName.set(name, { name, routes: [], shapes: new Set(), trips: [] }).get(name)).routes.push(r);
      family.set(r.route_id, [code, name]);
    }
    if (byName.size > 1) members.set(code, byName);
  }
  const weekdayTrips = new Set();
  for (const t of readCsv(text['trips.txt'])) {
    const [code, name] = family.get(t.route_id) ?? [];
    const member = members.get(code)?.get(name);
    if (!member || !running.has(t.service_id)) continue;
    if (t.shape_id) member.shapes.add(t.shape_id);
    if (weekday.has(t.service_id)) {
      member.trips.push(t);
      weekdayTrips.add(t.trip_id);
    }
  }
  const starts = members.size ? firstDepartures(text, weekdayTrips) : new Map();
  const shapes = shapePoints(text);
  const projected = projection(shapes.values().next().value?.[0] ?? [0, 0]);
  const forks = new Map();
  for (const [code, byName] of [...members].sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true }))) {
    const list = [...byName.values()].sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }))
      .map((m) => ({ ...m, paths: [...m.shapes].sort().filter((id) => shapes.has(id)).map((id) => shapes.get(id).map(projected.to)) }));
    const near = list.map((m) => index(m.paths, SPLIT_FAR));
    const own = list.filter((m, i) => {
      const directions = new Map();
      for (const t of m.trips) if (starts.has(t.trip_id)) (directions.get(t.direction_id) ?? directions.set(t.direction_id, []).get(t.direction_id)).push(starts.get(t.trip_id));
      return allDay(directions.values()) && m.paths.some((path) => dense(path).some(({ at }) => near.every((d, j) => j === i || d(at) === Infinity)));
    });
    if (own.length < 2) continue;
    const rest = list.filter((m) => !own.includes(m));
    const lines = [...own.map((m) => [m]), ...(rest.length ? [rest] : [])].map((group) => ({
      name: group.length === 1 || own.some((m) => m.name === code) ? group[0].name : code,
      routes: group.flatMap((m) => m.routes),
      paths: group.flatMap((m) => m.paths),
    }));
    forks.set(code, lines);
  }
  return { forks, projected };
}

/** The runs of RTD's line `parts` (lon/lat) that are on member `i`'s way. */
function clip(parts, near, i, projected) {
  const out = [];
  for (const part of parts) {
    const pts = dense(part.map(projected.to));
    const on = pts.map(({ at }) => {
      const d = near.map((f) => f(at));
      return d[i] <= Math.max(NEAR, Math.min(...d) + SLACK) && d[i] < Infinity;
    });
    const along = [0];
    for (let k = 1; k < pts.length; k++) along.push(along[k - 1] + Math.hypot(pts[k].at[0] - pts[k - 1].at[0], pts[k].at[1] - pts[k - 1].at[1]));
    let runs = [];
    for (let k = 0; k < pts.length; k++) {
      if (!on[k]) continue;
      const last = runs.at(-1);
      if (last && along[k] - along[last[1]] <= GAP) last[1] = k;
      else runs.push([k, k]);
    }
    runs = runs.filter(([a, b]) => along[b] - along[a] >= Math.min(BLIP, along.at(-1)));
    for (const [a, b] of runs) {
      const line = pts.slice(a, b + 1).filter((p, k, all) => p.own || k === 0 || k === all.length - 1).map((p) => projected.from(p.at));
      if (line.length > 1) out.push(line);
    }
  }
  return out;
}

/**
 * RTD's route features with each forked family's line made one feature per member, drawn along
 * the parts of RTD's line that member runs; each keeps the map's code. `matches` is changed to
 * match: the family's entry gives way to one per member.
 */
export function splitForks(features, matches, { forks, projected }) {
  const out = [];
  for (const f of features) {
    const code = f.properties.route;
    const list = forks.get(code);
    if (!list) {
      out.push(f);
      continue;
    }
    const near = list.map((m) => index(m.paths));
    const g = f.geometry;
    const parts = g.type === 'MultiLineString' ? g.coordinates : g.type === 'LineString' ? [g.coordinates] : [];
    list.forEach((m, i) => {
      const lines = clip(parts, near, i, projected);
      if (!lines.length) return;
      const properties = { ...f.properties, route: m.name, ...(m.name === code ? {} : { code }) };
      out.push({ ...f, properties, geometry: lines.length === 1 ? { type: 'LineString', coordinates: lines[0] } : { type: 'MultiLineString', coordinates: lines } });
    });
  }
  for (const [code, list] of forks) {
    matches.delete(code);
    for (const m of list) matches.set(m.name, m.routes);
  }
  return out;
}

/**
 * RTD's stops list a forked family by its map code: each stop's ROUTES (`routes`) is given the
 * members whose trips call there instead. `calls` is stop id -> the member names calling; a stop
 * none calls at keeps every member, as RTD lists the line there.
 */
export function forkedStops(stops, forks, calls) {
  for (const { properties: p } of stops) {
    const listed = String(p.routes ?? '').split(/[,\s]+/).filter(Boolean);
    if (!listed.some((c) => forks.has(c))) continue;
    p.routes = [...new Set(listed.flatMap((c) => {
      const list = forks.get(c);
      if (!list) return [c];
      const here = list.filter((m) => calls.get(String(p.id))?.has(m.name));
      return (here.length ? here : list).map((m) => m.name);
    }))].join(', ');
  }
}
