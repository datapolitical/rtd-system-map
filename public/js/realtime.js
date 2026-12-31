// The Live protocol: what the relay (live/src/worker.mjs, a Durable Object)
// sends the page, and the pure functions both sides share. No DOM and no
// Worker APIs here, so the same file runs in the Worker, in the browser and in
// Node's tests.

// Bumped when a message's shape changes. A page that gets a version it
// doesn't know says Live isn't loading rather than drawing nonsense.
export const SCHEMA = 2;

// How often the relay asks RTD while anyone is watching. RTD regenerates its
// feeds about every 30 seconds, so this catches a change within about 8
// seconds on average without asking twice for the same data very often.
export const POLL_MS = 15_000;
// How often vehicle positions are asked for while anyone has Live on. RTD's
// GraphQL positions update every 10-15 seconds, and polling every 10 catches
// each one (measured 2026-12-09). The page's own tests of "quiet" still use
// POLL_MS, which is longer, so they are unaffected.
export const VEHICLE_POLL_MS = 10_000;
// Alerts change a few times a day; they're asked for once a minute.
export const ALERTS_EVERY_MS = 60_000;
// A vehicle whose own report is older than this is not drawn as current.
export const STALE_S = 120;

// One vehicle is an array in this order (compact: a few hundred of them go
// out every poll). Times are seconds since 1970, as in RTD's feed.
export const VEHICLE_COLUMNS = ['id', 'route', 'trip', 'direction', 'lon', 'lat', 'bearing', 'at', 'occupancy', 'stop', 'status', 'stop_sequence'];

// A row's id (column 0) is the fleet number a rider sees, with one exception. RTD's trains share numbers across lines (A, B and
// N all run 1, 2, 3; G and R run 21 to 25) and name each one with a vehicle id that is the label behind a service date and
// route, like 20261230_113G_113G_21. A train's row id is its number, a "~", and five characters taken from that vehicle id:
// 21~0k3ax. The same string in every source (GraphQL, rtdnerd.com, the public feed, all of which carry that vehicle id and the
// label), so a train keeps its id when the source changes, when another train with the same number comes or goes, and
// between trips. Anything else (every bus) is not a train: its id is what it always was. A page shows `plainNumber(id)`.
const fnv = (s) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h; };
export function trainRowId(vehicleId, label) {
  const raw = String(vehicleId ?? '').trim(), number = String(label ?? '').trim();
  if (!number || !raw || raw === number || !raw.endsWith(`_${number}`)) return null;
  return `${number}~${fnv(raw).toString(36).padStart(7, '0').slice(-5)}`;
}
/** The number a rider sees for a row id: the part before the "~" of a train's id, else the id itself. */
export const plainNumber = (id) => String(id ?? '').split('~')[0];

export const emptyState = () => ({ seq: 0, at: 0, vehicles: null, alerts: null, alertsAt: 0, problem: null });

const round = (n, places) => Math.round(n * 10 ** places) / 10 ** places;

/**
 * The vehicles worth drawing, from a decoded VehiclePosition feed: those on a
 * trip with a route and a real position. A bus between runs reports no trip,
 * and a vehicle reporting (0, 0) has no fix.
 */
export function vehiclesFrom(feed) {
  const at = feed.header?.timestamp ?? 0;
  const list = [];
  for (const e of feed.entities) {
    const v = e.vehicle;
    const p = v?.position;
    if (!p || !v.trip?.route || !(Math.abs(p.lat) > 0.001 && Math.abs(p.lon) > 0.001)) continue;
    list.push([
      trainRowId(v.vehicle?.id || e.id || '', v.vehicle?.label) ?? (v.vehicle?.id || e.id || ''),
      v.trip.route,
      v.trip.trip ?? '',
      v.trip.direction ?? null,
      round(p.lon, 5),
      round(p.lat, 5),
      p.bearing == null ? null : Math.round(p.bearing),
      v.timestamp ?? at,
      v.occupancy ?? null,
      v.stop ?? '',
      v.status ?? null,
      v.stop_sequence ?? null,
    ]);
  }
  return { at, list };
}

/** A vehicle row back into an object, for the page. */
export const vehicle = (row) => {
  // Avoid eleven temporary tuples per report (~6,400 per feed update in #485's
  // fixture). The protocol's column table remains the single source of truth.
  const decoded = {};
  for (let i = 0; i < VEHICLE_COLUMNS.length; i++) decoded[VEHICLE_COLUMNS[i]] = row[i];
  return decoded;
};

/**
 * The alerts in effect at `nowS` (seconds), from a decoded Alerts feed, with
 * what each applies to. An alert with no active period is always in effect.
 */
export function alertsFrom(feed, nowS) {
  const at = feed.header?.timestamp ?? 0;
  const list = [];
  for (const e of feed.entities) {
    const a = e.alert;
    if (!a) continue;
    const periods = a.periods ?? [];
    const active = !periods.length || periods.some((p) => (p.start ?? 0) <= nowS && (p.end ?? Infinity) >= nowS);
    if (!active) continue;
    const uniq = (xs) => [...new Set(xs.filter(Boolean))];
    list.push({
      id: e.id ?? '',
      routes: uniq(a.entities.map((s) => s.route)),
      stops: uniq(a.entities.map((s) => s.stop)),
      trips: uniq(a.entities.map((s) => s.trip)),
      // Routes named by a selector that is only the route (no trip, stop or direction): the
      // only ones a NO_SERVICE effect can honestly say have stopped entirely.
      routeOnly: uniq(a.entities.filter((s) => s.route && !s.trip && !s.stop && s.direction == null && s.direction_id == null).map((s) => s.route)),
      cause: a.cause ?? null,
      effect: a.effect ?? null,
      header: a.header ?? '',
      description: a.description ?? '',
      url: a.url ?? '',
      from: periods.length ? Math.min(...periods.map((p) => p.start ?? 0)) : null,
      to: periods.length && periods.every((p) => p.end != null) ? Math.max(...periods.map((p) => p.end)) : null,
    });
  }
  return { at, list };
}

/**
 * One poll of RTD: the next state from the current one. `fetchBytes(name)`
 * returns a feed's bytes; `decode` turns them into `{ header, entities }`.
 * Alerts are fetched only when theirs are due. A feed that fails leaves its
 * last good data in place and is named in `problem`, with when the trouble
 * started. `fetchVehicles`, when given, supplies the vehicles instead of the public
 * feed. `seq` moves only when something a viewer sees has changed, so the
 * relay knows whether to send the state or just a tick.
 */
export async function refresh(state, { fetchBytes, decode, now = Date.now(), fetchVehicles = null }) {
  const next = { ...state, at: now };
  const wantAlerts = now - (state.alertsAt ?? 0) >= ALERTS_EVERY_MS;
  const [veh, al] = await Promise.allSettled([
    // `fetchVehicles` (the relay's GraphQL-then-public choice) resolves to `{ at, list }`.
    fetchVehicles ? fetchVehicles() : fetchBytes('VehiclePosition.pb').then((b) => vehiclesFrom(decode(b))),
    wantAlerts ? fetchBytes('Alerts.pb').then((b) => alertsFrom(decode(b), Math.floor(now / 1000))) : null,
  ]);
  const failed = [];
  if (veh.status === 'fulfilled') next.vehicles = veh.value;
  else failed.push('vehicles');
  if (al.status === 'fulfilled') {
    if (al.value) {
      next.alerts = al.value;
      next.alertsAt = now;
    }
  } else failed.push('alerts');
  next.problem = failed.length ? { feeds: failed, since: state.problem?.since ?? now } : null;
  const changed =
    next.vehicles?.at !== state.vehicles?.at ||
    JSON.stringify(next.alerts?.list ?? null) !== JSON.stringify(state.alerts?.list ?? null) ||
    JSON.stringify(next.problem?.feeds ?? null) !== JSON.stringify(state.problem?.feeds ?? null);
  if (changed) next.seq = (state.seq ?? 0) + 1;
  return next;
}

// --- Predictions for the stops a card shows (TripUpdate) ----------------------------------
// A page with a stop's or a station's card open says which stops it wants (`watch`), and gets
// only those stops' predictions back, each poll, while the card is open. The relay asks RTD for
// the trip updates only while some page is watching a stop.

// How many stops one page may watch (a station's platforms, with room), and how long a stop id may be.
export const WATCH_MOST = 40;
const STOP_ID = /^[\w .:-]{1,24}$/;
// Predictions this old are not shown as live: RTD regenerates the feed about every 30 seconds.
export const PREDICTIONS_STALE_S = 120;

/** The stops a page asks to watch, from the text it sent: `{"watch": ["12563", …]}`. Null when it isn't that. */
export function watchList(text) {
  let asked;
  try { asked = JSON.parse(text)?.watch; } catch { return null; }
  if (!Array.isArray(asked)) return null;
  return [...new Set(asked.filter((id) => typeof id === 'string' && STOP_ID.test(id)))].slice(0, WATCH_MOST);
}

/** Whether a card's page also asked for alerts (`{"watch": [...], "alerts": true}`, #13): a route card has no stops to watch. */
export function wantsAlerts(text) {
  try { return JSON.parse(text)?.alerts === true; } catch { return false; }
}

// Panel alerts are sent only while the relay fetched the Alerts feed lately (twice the
// minute cadence): a card-only relay that stops fetching must not keep showing old alerts.
export const ALERTS_FRESH_MS = ALERTS_EVERY_MS * 2;

/**
 * Every stop's predictions, from a decoded TripUpdate feed: `{ at, byStop }`, `at` the feed's
 * own time (seconds) and `byStop` a Map of stop id -> `{ times: [[trip, time, route]], skipped: [trip] }`.
 * A call's time is its departure, or its arrival where RTD gives no departure. A call RTD marks
 * skipped has no time: the trip does not stop there, so its scheduled time must not be shown.
 */
export function predictionsByStop(feed) {
  const byStop = new Map();
  const of = (stop) => byStop.get(stop) ?? byStop.set(stop, { times: [], skipped: [] }).get(stop);
  for (const e of feed.entities) {
    const u = e.trip_update;
    const trip = u?.trip?.trip;
    if (!trip) continue;
    // 3 is CANCELED: none of the trip's calls run.
    const canceled = u.trip.relationship === 3;
    for (const call of u.stops ?? []) {
      if (!call.stop) continue;
      const time = call.departure?.time ?? call.arrival?.time;
      if (canceled || call.relationship === 1) of(call.stop).skipped.push(trip);
      else if (time) of(call.stop).times.push([trip, time, u.trip.route ?? '']);
    }
  }
  for (const s of byStop.values()) s.times.sort((a, b) => a[1] - b[1]);
  return { at: feed.header?.timestamp ?? 0, byStop };
}

/**
 * What a watching page is sent: its own stops' predictions and nothing else. `index` is
 * predictionsByStop's result, or null when the feed could not be read, which the page is told
 * (`problem`) so it shows the timetable. `alertsState` (`{ list, alertsAt }`, the relay's stored
 * alerts and when it fetched them), when given and fresh, rides along for the panels (#13):
 * alerts are never sent stale, and a page that asked for no stops (a route card) gets no
 * `problem` for a feed it never wanted.
 */
export function stopsMessage(index, stops, now, alertsState = null) {
  const alerts = alertsState && Array.isArray(alertsState.list) && now - (alertsState.alertsAt ?? 0) <= ALERTS_FRESH_MS
    ? { alerts: alertsState.list, alertsAt: alertsState.alertsAt } : {};
  if (!index) {
    if (!stops?.length) return { v: SCHEMA, kind: 'stops', at: now, stops: {}, ...alerts };
    return { v: SCHEMA, kind: 'stops', at: now, problem: true, ...alerts };
  }
  const out = {};
  for (const id of stops) {
    const s = index.byStop.get(id);
    if (s && (s.times.length || s.skipped.length)) out[id] = { times: s.times, ...(s.skipped.length ? { skipped: s.skipped } : {}) };
  }
  return { v: SCHEMA, kind: 'stops', at: now, feed: index.at, stops: out, ...alerts };
}

/** The full state, sent on connect and periodically (#544). */
export const message = (state, kind) => ({
  v: SCHEMA,
  kind,
  seq: state.seq,
  at: state.at,
  vehicles: state.vehicles,
  alerts: state.alerts,
  problem: state.problem,
});

/**
 * The delta from `prev` to `next` (#544): only vehicles whose row changed,
 * plus ids that left; alerts only when their feed timestamp moved; problem
 * only when it changed. Same positions/headings/alerts as the full state —
 * the page merges by vehicle id (applyMessage). A gap in seq makes the page
 * drop this and reconnect for a snapshot, so a missed message self-heals.
 */
// route/trip/stop ride only when they changed (null = same as the page's last row) (#544)
// A route or trip that became null (a bus ending its trip, in a page that asked for no-trip
// vehicles) is sent as '' since null means "same as before".
const keep = (v, old, i) => (old && v === old[i] ? null : v ?? (old ? '' : null));
const unkeep = (e, o) => (e === '' ? null : e ?? o ?? null);
// Columns beyond VEHICLE_COLUMNS (headsign, direction name) ride on the end of a row only for a
// page that asked for them (`extras`); the map's own page is sent exactly the twelve it reads.
const encodeDeltaRow = (row, old, feedAt, extras = false) => [
  row[0], keep(row[1], old, 1), keep(row[2], old, 2), row[3],
  Math.round((row[4] - (old?.[4] ?? 0)) * 1e5), Math.round((row[5] - (old?.[5] ?? 0)) * 1e5),
  row[6], row[7] - feedAt, row[8], old && row[9] === old[9] ? null : row[9], row[10], row[11],
  ...(extras ? row.slice(12) : []),
];
const decodeDeltaRow = (enc, old, feedAt) => [
  enc[0], unkeep(enc[1], old?.[1]), unkeep(enc[2], old?.[2]), enc[3],
  Math.round(((old?.[4] ?? 0) * 1e5 + enc[4])) / 1e5, Math.round(((old?.[5] ?? 0) * 1e5 + enc[5])) / 1e5,
  enc[6], feedAt + enc[7], enc[8], enc[9] ?? old?.[9] ?? '', enc[10], enc[11],
  ...enc.slice(12),
];

/**
 * `state` with extra vehicle rows (the relay's no-trip vehicles) appended to its list, for the
 * pages that asked for them (`?all=1`). The stored state never holds them, so every other page
 * is sent exactly what it always was.
 */
export const withVehicles = (state, extra) => (extra?.length ? { ...state, vehicles: { ...state.vehicles, list: [...(state.vehicles?.list ?? []), ...extra] } } : state);

export function deltaMessage(prev, next, { extras = false } = {}) {
  const prevById = new Map((prev.vehicles?.list ?? []).map((r) => [r[0], r]));
  const changed = [];
  const seenOnly = []; // [id, at]: only the report time moved — the rider sees the same vehicle (#544)
  const seen = new Set();
  for (const row of next.vehicles?.list ?? []) {
    seen.add(row[0]);
    const old = prevById.get(row[0]);
    if (!old || JSON.stringify(old) !== JSON.stringify(row)) {
      const timeOnly = old && old.length === row.length && old.every((v, i) => i === 7 || v === row[i]);
      if (timeOnly) seenOnly.push([row[0], row[7]]);
      // Compact delta row (#544): position as micro-degree offsets from this
      // vehicle's last row (absolute when new), report time as an offset from
      // the feed time. applyMessage decodes back to the exact snapshot row.
      else changed.push(encodeDeltaRow(row, old, next.vehicles?.at ?? row[7], extras));
    }
  }
  const gone = [...prevById.keys()].filter((id) => !seen.has(id));
  const m = {
    v: SCHEMA, kind: 'update', seq: next.seq, at: next.at,
    vehiclesAt: next.vehicles?.at ?? 0, changed, ...(seenOnly.length ? { seen: seenOnly } : {}),
    ...(gone.length ? { gone } : {}),
  };
  if (JSON.stringify(next.alerts?.list ?? null) !== JSON.stringify(prev.alerts?.list ?? null)) m.alerts = next.alerts;
  if (JSON.stringify(next.problem ?? null) !== JSON.stringify(prev.problem ?? null)) m.problem = next.problem;
  return m;
}

/**
 * Fold a relay message into the page's state. Returns the new state, or null
 * when an update can't be applied (no snapshot yet, or a seq gap) — the
 * caller then reconnects and the relay's snapshot resyncs it (#544).
 */
export function applyMessage(current, m) {
  if (m.kind === 'snapshot') return { seq: m.seq, at: m.at, vehicles: m.vehicles, alerts: m.alerts, problem: m.problem };
  if (m.kind !== 'update') return current;
  if (!current || m.seq !== current.seq + 1) return null;
  const byId = new Map((current.vehicles?.list ?? []).map((r) => [r[0], r]));
  for (const id of m.gone ?? []) byId.delete(id);
  for (const enc of m.changed ?? []) byId.set(enc[0], decodeDeltaRow(enc, byId.get(enc[0]), m.vehiclesAt));
  for (const [id, at] of m.seen ?? []) { const r = byId.get(id); if (r) byId.set(id, r.map((v, i) => (i === 7 ? at : v))); }
  return {
    seq: m.seq, at: m.at,
    vehicles: { at: m.vehiclesAt, list: [...byId.values()] },
    alerts: 'alerts' in m ? m.alerts : current.alerts,
    problem: 'problem' in m ? m.problem : current.problem,
  };
}

/** Nothing changed since the last message; the relay is alive. */
export const tick = (state) => ({ v: SCHEMA, kind: 'tick', seq: state.seq, at: state.at });

/**
 * Which map route a realtime route id belongs to. RTD's realtime feeds name
 * some routes differently from its GTFS (its trains as 101E or 103W, not E
 * or W); `aliases` is the table the build learned from the trips both feeds
 * name (scripts/lib/realtime.mjs). `known(id)` says whether a route is on
 * the map. An id the build never saw is tried with its leading number
 * removed, the pattern the learned table shows, and only accepted if that
 * names a route on the map. Returns null for a route the map doesn't draw.
 */
export function routeOf(id, aliases, known) {
  if (!id) return null;
  if (aliases[id] && known(aliases[id])) return aliases[id];
  if (known(id)) return id;
  const bare = id.replace(/^\d+(?=\D)/, '');
  return bare !== id && known(bare) ? bare : null;
}
