// Seeded rider-journey task generator (#333, plan step 2).
//
// Turns the answer key (answer-key.mjs) into the 20 tasks from the
// 2026-12-06 plan comment: five personas, each task with a finish line and
// an expected answer worked out from RTD's GTFS / GTFS-RT / ArcGIS at
// generation time. Places, routes and times are chosen from the feed by a
// seed — never hardcoded — so the same seed on the same feed gives the same
// tasks, and candidate pools are sorted before picking, so input order
// cannot change the draw.
//
// Tasks needing a browser or a feature that does not exist yet are emitted
// with `gradedBy: 'harness'` (or skipped, for P5) rather than faked: the
// answer key grades data answers only. See README.md for the per-task table.
import {
  alertsForRoute, coherentRoutePrefixes, facilitiesNear, gradeAnswer,
  lastDeparture, localParts, nextDateOfKind, nextDepartures, railLinesAtStation,
  railPathBetween, routeEnds, routesAtStop, routesWithinWalk, servicesOn,
  stationOfStop, stationServed, stationStops, stopsWithin, tierOfHeadway, windowHeadway,
} from './answer-key.mjs';

export { gradeAnswer };

/** The 2-persona × 5-task start-small slice (plan step 4). */
export const START_SMALL_IDS = ['C1', 'C2', 'C4', 'V1', 'V2'];

const PERSONAS = {
  commuter: 'Daily commuter',
  visitor: 'Visitor arriving at a hub or the airport',
  planner: 'Occasional trip planner',
  screenReader: 'Screen-reader / low-vision user',
  researcher: 'Service researcher / advocate',
};

/** Deterministic PRNG (mulberry32) seeded from a number or string. */
export function seededRng(seed = 1) {
  let h = 2166136261;
  const text = String(seed);
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  let state = (h >>> 0) || 1;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const byId = (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true });
const pickSeeded = (rng, pool) => pool.length ? pool[Math.floor(rng() * pool.length)] : null;

/**
 * Outbound terminal station of each rail line-direction calling at a
 * station: the final-call station most of that line-direction's trips
 * through the hub end at. Trips are grouped by line and direction, so a
 * line passing through the hub contributes both ends, and a hub terminus
 * contributes its one outbound end; short-turn patterns ending short of
 * the line's end do not become separate "ends" (Run 2 on the real feed:
 * counting every pattern's last stop added a short-turn terminus no
 * rider is shown as a line's end). Ties break by station id, sorted.
 * Aliases are the terminal station's GTFS names plus the headsigns of
 * trips ending there, so the grader can match the names a card actually
 * shows (see answer-key.mjs `matchTerminalEnds`, Run 1 finding).
 */
function outboundRailTerminals(feed, hubStationId, dateYmd) {
  const services = servicesOn(feed, dateYmd);
  const hubStops = new Set(stationStops(feed, hubStationId).map((s) => s.stopId));
  const groups = new Map(); // line|direction -> { votes: Map(station -> n), aliases: Map(station -> Set) }
  for (const trip of feed.trips.values()) {
    if (!trip.isRail || !services.has(trip.serviceId)) continue;
    const calls = feed.byTrip.get(trip.tripId) ?? [];
    const idx = calls.findIndex((e) => hubStops.has(e.stopId));
    if (idx < 0 || idx === calls.length - 1) continue;
    const last = calls.at(-1);
    const terminalStation = stationOfStop(feed, last.stopId);
    const key = `${trip.routeName}|${trip.direction}`;
    const g = groups.get(key) ?? groups.set(key, { votes: new Map(), aliases: new Map() }).get(key);
    g.votes.set(terminalStation, (g.votes.get(terminalStation) ?? 0) + 1);
    const names = g.aliases.get(terminalStation) ?? g.aliases.set(terminalStation, new Set()).get(terminalStation);
    const stationName = feed.stops.get(terminalStation)?.name;
    const lastName = feed.stops.get(last.stopId)?.name;
    if (stationName) names.add(stationName);
    if (lastName) names.add(lastName);
    if (trip.headsign) names.add(trip.headsign);
  }
  const byTerminal = new Map();
  for (const g of groups.values()) {
    const winner = [...g.votes.entries()].sort((a, b) => b[1] - a[1] || byId(a[0], b[0]))[0]?.[0];
    if (!winner) continue;
    const entry = byTerminal.get(winner) ?? byTerminal.set(winner, {
      id: winner,
      name: feed.stops.get(winner)?.name ?? winner,
      names: new Set(),
    }).get(winner);
    for (const n of g.aliases.get(winner) ?? []) entry.names.add(n);
    entry.names.add(entry.name);
  }
  return [...byTerminal.values()]
    .sort((a, b) => byId(a.id, b.id))
    .map((t) => ({ id: t.id, name: t.name, names: [...t.names].sort(byId) }));
}

/** A route's terminal stations grouped by station, with GTFS name aliases. */
function routeTerminals(feed, routeId, dateYmd) {
  const byTerminal = new Map();
  for (const d of routeEnds(feed, routeId, { dateYmd })) {
    const id = d.terminalStation ?? d.terminalStopId;
    if (!id) continue;
    const entry = byTerminal.get(id) ?? byTerminal.set(id, {
      id,
      name: feed.stops.get(id)?.name ?? d.terminalName ?? id,
      names: new Set(),
    }).get(id);
    if (d.terminalName) entry.names.add(d.terminalName);
    entry.names.add(entry.name);
    for (const h of d.headsigns ?? []) entry.names.add(h);
  }
  return [...byTerminal.values()]
    .sort((a, b) => byId(a.id, b.id))
    .map((t) => ({ id: t.id, name: t.name, names: [...t.names].sort(byId) }));
}

/**
 * Headways for every route on one date inside a window, computed in one pass
 * (per route+direction, busiest stop wins, worse direction sets the route).
 * Returns Map(routeId -> minutes|null).
 */
function allHeadways(feed, dateYmd, window) {
  const services = servicesOn(feed, dateYmd);
  const perRoute = new Map(); // routeId|direction|stop -> [seconds]
  for (const trip of feed.trips.values()) {
    if (!services.has(trip.serviceId)) continue;
    for (const e of feed.byTrip.get(trip.tripId) ?? []) {
      if (e.seconds < window[0] || e.seconds >= window[1]) continue;
      const key = `${trip.routeId}|${trip.direction}|${e.stopId}`;
      (perRoute.get(key) ?? perRoute.set(key, []).get(key)).push(e.seconds);
    }
  }
  const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2; };
  // The same measure as the map's headwayIn (scripts/lib/gtfs.mjs): the median
  // gap, or the average where the gaps are bunched or unevenly spaced (#333).
  const headway = (times) => {
    const sorted = [...times].sort((a, b) => a - b);
    const gaps = sorted.slice(1).map((t, i) => t - sorted[i]);
    if (!gaps.length) return null;
    const typical = median(gaps);
    const average = (sorted.at(-1) - sorted[0]) / gaps.length;
    const ordered = [...gaps].sort((a, b) => a - b);
    const q = (p) => { const i = (ordered.length - 1) * p; const lo = Math.floor(i); const hi = Math.ceil(i); return ordered[lo] + (ordered[hi] - ordered[lo]) * (i - lo); };
    const uneven = gaps.length >= 4 && typical > 0 && q(0.75) - q(0.25) > typical * 0.25;
    return Math.round((average > 1.5 * typical || uneven ? average : typical) / 60);
  };
  const perRouteDir = new Map(); // route|direction -> { departures, hw } at the busiest stop
  for (const [key, times] of perRoute) {
    const [routeId, direction] = key.split('|');
    const hw = headway(times);
    const candidate = { departures: times.length, hw };
    const mapKey = `${routeId}|${direction}`;
    const cur = perRouteDir.get(mapKey);
    // The busiest stop wins, as in the answer key's windowHeadway: a short-turn
    // stop that only some trips call at must not set the direction (Run 3).
    if (!cur || candidate.departures > cur.departures ||
        (candidate.departures === cur.departures && (candidate.hw ?? Infinity) < (cur.hw ?? Infinity))) perRouteDir.set(mapKey, candidate);
  }
  const out = new Map();
  for (const [key, { hw }] of perRouteDir) {
    const routeId = key.slice(0, key.lastIndexOf('|'));
    const cur = out.get(routeId);
    if (cur === undefined || (hw ?? Infinity) > (cur ?? Infinity)) out.set(routeId, hw);
  }
  return out;
}

/** Station ids in the feed (parents, plus unparented stops), sorted. */
function stationIds(feed) {
  const ids = new Set();
  for (const s of feed.stops.values()) ids.add(s.parent || s.stopId);
  return [...ids].sort(byId);
}

/**
 * Generate journey tasks from a feed built by the answer key.
 *   feed        buildFeed()/loadGtfs() result
 *   seed        number|string; same seed + same feed => same tasks
 *   at          Date the tasks are set at (departures/alerts relative to it)
 *   tasks       restrict to these ids (default: all 20)
 *   rtAlerts    decoded Alerts.pb feed for C2 (null => C2 is skipped as needing the live feed)
 *   rtTripUpdates decoded TripUpdate.pb feed for C1's live cross-check note
 *   facilities  normalized ArcGIS facilities for V4 (null => V4 skipped)
 * Returns { seed, at, feedFingerprint, tasks, skipped: [{ id, reason }] }.
 */
export function generateTasks(feed, { seed = 1, at = new Date(), tasks: onlyIds = null, rtAlerts = null, rtTripUpdates = null, facilities = null } = {}) {
  const rng = seededRng(seed);
  const atMs = at instanceof Date ? at.getTime() : at;
  const local = localParts(feed, atMs);
  const todayYmd = local.ymd;
  const weekdayYmd = nextDateOfKind(feed, todayYmd, 'weekday') ?? todayYmd;
  const sundayYmd = nextDateOfKind(feed, todayYmd, 'sunday');
  const want = (id) => !onlyIds || onlyIds.includes(id);
  const tasks = [];
  const skipped = [];
  const skip = (id, reason) => skipped.push({ id, persona: personaOf(id), reason });

  // Pools, sorted before any seeded pick so feed row order cannot matter.
  const stopList = [...feed.stops.values()].sort((a, b) => byId(a.stopId, b.stopId));
  const routeList = [...feed.routes.values()].sort((a, b) => byId(a.routeId, b.routeId));
  const servicesToday = servicesOn(feed, todayYmd);
  const stopsWithTodayService = stopList.filter((s) =>
    (feed.byStop.get(s.stopId) ?? []).some((e) => servicesToday.has(feed.trips.get(e.tripId)?.serviceId)));
  const middayCache = new Map();
  const middayHeadway = (routeId) => {
    const key = `${routeId}@${weekdayYmd}`;
    if (!middayCache.has(key)) middayCache.set(key, windowHeadway(feed, routeId, { dateYmd: weekdayYmd, window: [9 * 3600, 15 * 3600] }));
    return middayCache.get(key);
  };
  const busRoutesToday = routeList.filter((r) => !r.isRail && middayHeadway(r.routeId).departures > 0);
  const weekdayServices = servicesOn(feed, weekdayYmd);
  const railRoutesToday = routeList.filter((r) => r.isRail &&
    [...feed.trips.values()].some((t) => t.routeId === r.routeId && weekdayServices.has(t.serviceId)));
  // The busiest rail hub: the station most rail lines serve (data-derived).
  const hubStationId = (() => {
    let best = null;
    for (const id of stationIds(feed)) {
      const lines = railLinesAtStation(feed, id, { dateYmd: weekdayYmd });
      if (lines.length && (!best || lines.length > best.lines.length)) best = { id, lines };
    }
    return best;
  })();
  const airportStationId = (() => {
    // Airport stations in the feed, preferring ones a line actually ends at
    // (the station a landed rider boards at), over en-route airport-area stops.
    const all = stationIds(feed)
      .filter((id) => /airport/i.test(feed.stops.get(id)?.name ?? '') && railLinesAtStation(feed, id, { dateYmd: weekdayYmd }).length)
      .sort(byId);
    const termini = all.filter((id) => railLinesAtStation(feed, id, { dateYmd: weekdayYmd })
      .some((l) => l.directions.some((d) => d.terminalStation === id)));
    return pickSeeded(rng, termini.length ? termini : all);
  })();

  const add = (task) => tasks.push(task);

  // ---- Daily commuter ------------------------------------------------------
  if (want('C1')) {
    const pool = stopsWithTodayService.filter((s) => nextDepartures(feed, s.stopId, { at: new Date(atMs), limit: 1 }).length);
    const stop = pickSeeded(rng, pool);
    if (!stop) skip('C1', 'no stop has a departure after the run time in the feed window');
    else {
      const next = nextDepartures(feed, stop.stopId, { at: new Date(atMs), limit: 1 })[0];
      add(mk('C1', 'commuter',
        `At ${stop.name}${stop.code ? ` (stop ${stop.code})` : ''}, read the next departure — which route, and at what time?`,
        'Name the next departure\'s time for its route and direction.',
        { kind: 'next-departure', stopId: stop.stopId, routeId: next.routeId },
        { tripId: next.tripId, routeId: next.routeId, routeName: next.routeName, direction: next.direction, headsign: next.headsign, seconds: next.seconds, clock: next.clock, serviceDate: next.serviceDate },
        { stopId: stop.stopId, stopName: stop.name, stopCode: stop.code || null, liveTripUpdateFeed: rtTripUpdates ? 'TripUpdate.pb supplied' : 'not supplied' }));
    }
  }

  if (want('C2')) {
    if (!rtAlerts) skip('C2', 'needs the live Alerts.pb feed (pass rtAlerts from loadRtFeed) — an alert answer cannot be graded from the timetable alone');
    else {
      const pool = routeList.filter((r) => railRoutesToday.some((x) => x.routeId === r.routeId) || busRoutesToday.some((x) => x.routeId === r.routeId));
      const route = pickSeeded(rng, pool.length ? pool : routeList);
      if (!route) skip('C2', 'no routes in the feed');
      else {
        const alerts = alertsForRoute(rtAlerts, feed, { route: route.routeId, at: new Date(atMs) });
        add(mk('C2', 'commuter',
          `Is anything wrong on route ${route.name} right now? Name the alert, or say there is none.`,
          'Name the active alert for the route, or correctly say none is active.',
          { kind: 'alerts', routeId: route.routeId, routeName: route.name },
          { alerts: alerts.map((a) => ({ header: a.header, description: a.description, effect: a.effect })) },
          { routeId: route.routeId }));
      }
    }
  }

  if (want('C3')) {
    // A plain stop, not a rail platform: a platform opens its station's card, which has no
    // single stop's last-trip line. The last trip counts only boardable calls (lastDeparture).
    const pool = stopsWithTodayService.filter((s) => !s.parent && lastDeparture(feed, s.stopId, { dateYmd: todayYmd }));
    const stop = pickSeeded(rng, pool);
    if (!stop) skip('C3', 'no stop has a last trip on the run date');
    else {
      const last = lastDeparture(feed, stop.stopId, { dateYmd: todayYmd });
      // Restrict the finish to the route of that last trip's direction group is
      // ambiguous, so grade the last departure from the stop for any route,
      // with the expected route recorded for the reviewer.
      add(mk('C3', 'commuter',
        `What time is the last trip tonight from ${stop.name}?`,
        'Read the last departure time from this stop tonight.',
        { kind: 'last-departure', stopId: stop.stopId },
        { clock: last.clock, seconds: last.seconds, routeName: last.routeName, direction: last.direction, headsign: last.headsign, serviceDate: last.serviceDate },
        { stopId: stop.stopId, stopName: stop.name }));
    }
  }

  if (want('C4')) {
    const midday = [9 * 3600, 15 * 3600];
    const pool = routeList.map((r) => ({ route: r, hw: middayHeadway(r.routeId) }))
      .filter((x) => x.hw.headwayMinutes != null);
    const chosen = pickSeeded(rng, pool.sort((a, b) => byId(a.route.routeId, b.route.routeId)));
    if (!chosen) skip('C4', 'no route has a midday headway on a weekday in the feed');
    else {
      const nowWindow = [local.seconds, local.seconds + 90 * 60];
      const nowHw = windowHeadway(feed, chosen.route.routeId, { dateYmd: todayYmd, window: nowWindow });
      const tierNow = tierOfHeadway(nowHw.headwayMinutes);
      const tierMid = tierOfHeadway(chosen.hw.headwayMinutes);
      add(mk('C4', 'commuter',
        `On route ${chosen.route.name}: is it running more or less often in the next 90 minutes than at midday? Say the current frequency tier (none / 15-min-or-better / 30-min-or-better / hourly / infrequent) and the midday one.`,
        'Say the line\'s current (next-90-minutes) tier versus its midday tier.',
        { kind: 'composite', parts: [{ kind: 'headway-tier', from: 'tier' }, { kind: 'headway-tier', from: 'middayTier' }] },
        { tier: tierNow, headwayMinutes: nowHw.headwayMinutes, middayTier: tierMid, middayHeadwayMinutes: chosen.hw.headwayMinutes },
        { routeId: chosen.route.routeId, windowSeconds: nowWindow }));
    }
  }

  // ---- Visitor -------------------------------------------------------------
  if (want('V1')) {
    if (!airportStationId) skip('V1', 'no airport-named rail station serves trains in this feed');
    else {
      const lines = railLinesAtStation(feed, airportStationId, { dateYmd: weekdayYmd });
      const line = pickSeeded(rng, [...lines].sort((a, b) => byId(a.routeName, b.routeName)));
      const destStation = line.directions.map((d) => d.terminalStation).filter((id) => id && id !== airportStationId).sort(byId)[0];
      const airportName = feed.stops.get(airportStationId)?.name ?? airportStationId;
      const destName = destStation ? feed.stops.get(destStation)?.name : null;
      add(mk('V1', 'visitor',
        `You just landed at the airport. Can you get ${destName ? `to ${destName} ` : 'downtown '}by train, on which line, and where do you board?`,
        'Name the airport line and its boarding station.',
        { kind: 'rail-path', fromStation: airportStationId, toStation: destStation },
        { direct: true, line: line.routeName, boardingStation: airportStationId, boardingStationName: airportName, destinationStation: destStation },
        { airportStationId }));
    }
  }

  if (want('V2') && hubStationId) {
    const lines = railLinesAtStation(feed, hubStationId.id, { dateYmd: weekdayYmd });
    const stationName = feed.stops.get(hubStationId.id)?.name ?? hubStationId.id;
    const ends = lines.flatMap((l) => l.directions.flatMap((d) => [d.terminalName, ...d.headsigns])).filter(Boolean);
    add(mk('V2', 'visitor',
      `Which rail lines leave ${stationName}, and where does each go? List every line and its ends.`,
      'List every rail line serving the station, with each line\'s ends.',
      { kind: 'composite', parts: [{ kind: 'route-list', from: 'lines' }, { kind: 'line-ends', from: 'ends' }] },
      { lines: lines.map((l) => l.routeName), ends: [...new Set(ends)].sort(byId),
        // Graded by terminal-station identity (Run 1): `ends` above is kept
        // as the raw GTFS headsign audit trail; `terminals` is the answer.
        terminals: outboundRailTerminals(feed, hubStationId.id, weekdayYmd),
        perLine: lines.map((l) => ({ line: l.routeName, ends: [...new Set(l.directions.flatMap((d) => [d.terminalName, ...d.headsigns]).filter(Boolean))] })) },
      { stationId: hubStationId.id, stationStopIds: stationStops(feed, hubStationId.id).map((s) => s.stopId) }));
  } else if (want('V2')) skip('V2', 'no rail station is served by any rail line in this feed');

  if (want('V3') && hubStationId) {
    const station = stationStops(feed, hubStationId.id).find((s) => s.lon != null) ?? stationStops(feed, hubStationId.id)[0];
    const near = stopsWithin(feed, station.lon, station.lat, 250);
    const buses = new Map();
    for (const { stop } of near) for (const r of routesAtStop(feed, stop.stopId, { dateYmd: weekdayYmd })) {
      if (!r.isRail) buses.set(r.routeName, r);
    }
    const stationName = feed.stops.get(hubStationId.id)?.name ?? hubStationId.id;
    add(mk('V3', 'visitor',
      `Which buses also stop at (or within about 250 m of) ${stationName}? List every bus route.`,
      'List the bus routes serving stops within 250 m of the station.',
      { kind: 'route-list', stationId: hubStationId.id, radiusM: 250 },
      { routes: [...buses.keys()].sort(byId) },
      { stationId: hubStationId.id }));
  } else if (want('V3')) skip('V3', 'no rail hub station to anchor the task');

  if (want('V4')) {
    if (!facilities?.length || !hubStationId) skip('V4', 'needs ArcGIS facilities (pass facilities from fetchFacilities) anchored at a rail station');
    else {
      const station = stationStops(feed, hubStationId.id).find((s) => s.lon != null) ?? stationStops(feed, hubStationId.id)[0];
      // The prompt asks for a Park-n-Ride: the nearest facility overall
      // can be a transit center with no parking (Run 3: the hub's own
      // transit center, 0 spaces, tens of metres away), not the answer.
      const parkNRides = facilities.filter((f) => (f.spaces ?? 0) > 0);
      const nearest = facilitiesNear(parkNRides.length ? parkNRides : facilities, station.lon, station.lat)[0];
      const stationName = feed.stops.get(hubStationId.id)?.name ?? hubStationId.id;
      add(mk('V4', 'visitor',
        `What is the nearest Park-n-Ride to ${stationName}, and how many spaces does it have?`,
        'Name the nearest facility and its parking spaces.',
        { kind: 'facilities' },
        { name: nearest.name, spaces: nearest.spaces, metres: nearest.metres },
        { stationId: hubStationId.id }));
    }
  }

  // ---- Trip planner ----------------------------------------------------------
  if (want('P1')) {
    const pool = stopList.filter((s) => s.lon != null && routesAtStop(feed, s.stopId, { dateYmd: weekdayYmd }).some((r) => !r.isRail));
    const stop = pickSeeded(rng, pool);
    if (!stop) skip('P1', 'no bus stop with coordinates in the feed');
    else {
      const routes = routesWithinWalk(feed, stop.lon, stop.lat, { dateYmd: weekdayYmd, window: [9 * 3600, 15 * 3600], at: new Date(atMs), radiusM: 400 })
        .filter((r) => !r.isRail);
      const best = routes[0];
      add(mk('P1', 'planner',
        `I'm near ${stop.name} (about a 5-minute walk around it). What is the most frequent bus route here at midday, and when is its next departure from the nearest stop serving it?`,
        'Name the most frequent bus route within a 5-minute walk, and its next departure.',
        { kind: 'composite', parts: [{ kind: 'route-list', from: 'route' }, { kind: 'next-departure', from: 'clock' }] },
        { route: best ? [best.routeName] : [], clock: best?.nextDeparture ? { clock: best.nextDeparture.clock, seconds: best.nextDeparture.seconds } : null, headwayMinutes: best?.headwayMinutes ?? null },
        { stopId: stop.stopId, lon: stop.lon, lat: stop.lat },
        { featureStatus: 'ready-from-place', note: 'The address itself needs the map\'s address search (not built); the place is seeded from a real stop\'s location.' }));
    }
  }

  if (want('P2') && airportStationId) {
    const candidates = stationIds(feed).filter((id) => id !== airportStationId &&
      railLinesAtStation(feed, id, { dateYmd: weekdayYmd }).length);
    const originId = pickSeeded(rng, candidates);
    const originName = feed.stops.get(originId)?.name ?? originId;
    const airportName = feed.stops.get(airportStationId)?.name ?? airportStationId;
    const path = railPathBetween(feed, originId, airportStationId, { dateYmd: weekdayYmd });
    add(mk('P2', 'planner',
      `Can I get from ${originName} to ${airportName} by train, and where do I board?`,
      'Say whether a direct train exists, its line, and the boarding station.',
      { kind: 'rail-path', fromStation: originId, toStation: airportStationId },
      { direct: path.direct, line: path.line, boardingStation: originId, boardingStationName: originName },
      { fromStation: originId, toStation: airportStationId }));
  } else if (want('P2')) skip('P2', 'no airport-named rail station in this feed');

  if (want('P3')) {
    const pool = stopList.filter((s) => routesAtStop(feed, s.stopId, { dateYmd: weekdayYmd }).length);
    const stop = pickSeeded(rng, pool);
    if (!stop) skip('P3', 'no served stop in the feed');
    else {
      const meets = (window) => routesAtStop(feed, stop.stopId, { dateYmd: weekdayYmd })
        .some((r) => (windowHeadway(feed, r.routeId, { dateYmd: weekdayYmd, window, stopId: stop.stopId }).headwayMinutes ?? Infinity) <= 15);
      add(mk('P3', 'planner',
        `Near ${stop.name}: is there a bus or train every 15 minutes or better at weekday noon? At 9 pm? Answer yes or no for each.`,
        'Yes/no for 15-min-or-better service at noon and at 9 pm.',
        { kind: 'composite', parts: [{ kind: 'yes-no', from: 'noon' }, { kind: 'yes-no', from: 'evening' }] },
        { noon: meets([12 * 3600, 13 * 3600]), evening: meets([21 * 3600, 22 * 3600]) },
        { stopId: stop.stopId, dateYmd: weekdayYmd }));
    }
  }

  if (want('P4')) {
    const pool = busRoutesToday.slice().sort((a, b) => byId(a.routeId, b.routeId));
    const route = pickSeeded(rng, pool);
    if (!route || !sundayYmd) skip('P4', sundayYmd ? 'no bus route runs at weekday midday in this feed' : 'no Sunday service date in the feed window');
    else {
      const ends = routeEnds(feed, route.routeId, { dateYmd: weekdayYmd });
      const sunday = windowHeadway(feed, route.routeId, { dateYmd: sundayYmd, window: [9 * 3600, 15 * 3600] });
      add(mk('P4', 'planner',
        `Where does route ${route.name} go (its ends), and how often does it run on Sunday at midday?`,
        'Name the route\'s ends and its Sunday midday headway in minutes.',
        { kind: 'composite', parts: [{ kind: 'line-ends', from: 'ends' }, { kind: 'headway-minutes', from: 'sundayHeadwayMinutes' }] },
        { ends: [...new Set(ends.flatMap((e) => [e.terminalName, ...e.headsigns]).filter(Boolean))].sort(byId),
          terminals: routeTerminals(feed, route.routeId, weekdayYmd),
          sundayHeadwayMinutes: sunday.headwayMinutes, sundayDate: sundayYmd },
        { routeId: route.routeId }));
    }
  }

  if (want('P5')) skip('P5', 'not gradable as written (#333): (1) no street geometry independent of the build is available to the answer key — GTFS shapes do not name streets, and the only named street geometry in the repo is the build\'s own (scripts/lib/streets.mjs), so expected routes would repeat the build\'s bugs; (2) no rider surface answers the whole-street question — tapping a drawn street gives the routes on that stretch only ("Routes on this street", public/js/sheets/pick.js), so a whole-street expected list (e.g. all of Colfax) cannot be graded against the segment answer a rider can actually read. Needs: an independent named-street source in the answer key (e.g. OpenStreetMap fetched directly, as facilities are fetched from ArcGIS) AND the task re-anchored to one named stretch, before a driver can be built (see README)');

  // ---- Screen-reader / low-vision (harness-graded) ---------------------------
  if (want('A1')) {
    add(mk('A1', 'screenReader',
      'Using only the keyboard, open the Key. What does a thick line mean, compared with a dashed line?',
      'Open the Key by keyboard and read the thick-vs-dashed distinction.',
      { kind: 'harness-a11y' }, null, {}, { gradedBy: 'harness', featureStatus: 'ready' }));
  }
  if (want('A2')) {
    const route = pickSeeded(rng, busRoutesToday.slice().sort((a, b) => byId(a.routeId, b.routeId))) ?? pickSeeded(rng, routeList);
    add(mk('A2', 'screenReader',
      `Using only the keyboard, open the route panel for route ${route?.name}.`,
      'Reach and open the route panel by keyboard.',
      { kind: 'harness-a11y' }, { routeName: route?.name ?? null, routeId: route?.routeId ?? null }, {}, { gradedBy: 'harness', featureStatus: 'ready' }));
  }
  if (want('A3') && hubStationId) {
    const stationName = feed.stops.get(hubStationId.id)?.name ?? hubStationId.id;
    const nextTrains = stationStops(feed, hubStationId.id)
      .flatMap((s) => nextDepartures(feed, s.stopId, { at: new Date(atMs), limit: 5 }))
      .filter((d) => feed.trips.get(d.tripId)?.isRail)
      .sort((a, b) => a.departure - b.departure).slice(0, 3)
      .map((d) => ({ routeName: d.routeName, clock: d.clock, headsign: d.headsign }));
    add(mk('A3', 'screenReader',
      `Without seeing the screen, find ${stationName} and read its name and next trains.`,
      'Read the station name and next departures non-visually (accessible name/order; VoiceOver on a real device is a follow-up).',
      { kind: 'harness-a11y' }, { stationName, nextTrains }, {}, { gradedBy: 'harness', featureStatus: 'ready' }));
  } else if (want('A3')) skip('A3', 'no rail station in this feed');

  // ---- Researcher --------------------------------------------------------------
  if (want('R1')) {
    if (!sundayYmd) skip('R1', 'no Sunday service date in the feed window');
    else {
      const heads = allHeadways(feed, sundayYmd, [9 * 3600, 15 * 3600]);
      const lines = [...heads.entries()]
        .filter(([, m]) => m != null && m <= 30)
        .map(([routeId, m]) => ({ routeId, routeName: feed.routes.get(routeId)?.name ?? routeId, headwayMinutes: m }))
        .sort((a, b) => byId(a.routeName, b.routeName));
      add(mk('R1', 'researcher',
        'Show the Sunday network: which lines run every 30 minutes or better at midday on Sunday? List them.',
        'List every route with a Sunday midday headway of 30 minutes or better.',
        { kind: 'route-list' },
        { routes: lines.map((l) => l.routeName), detail: lines, familyPrefixes: coherentRoutePrefixes(feed.routes.values()) },
        { dateYmd: sundayYmd }));
    }
  }

  if (want('R2') && hubStationId) {
    // Station-anchored (#333, the R2 redefinition): the old 2 km circle
    // cannot be seen on a 390 px phone at zoom 13 (the view is 2865 m wide,
    // half 1432 m), and a rectangular view can never be the circle anyway.
    // The hub station card states every line at the station, so the area is
    // the station's own 250 m stop cluster -- the same independent ground
    // truth V3 uses for its bus list.
    const station = stationStops(feed, hubStationId.id).find((s) => s.lon != null) ?? stationStops(feed, hubStationId.id)[0];
    // The station's own stops (however far apart its platforms are) plus the
    // stops a rider would call "at" it within 250 m.
    const near = new Map(stopsWithin(feed, station.lon, station.lat, 250).map(({ stop }) => [stop.stopId, stop]));
    for (const stop of stationStops(feed, hubStationId.id)) near.set(stop.stopId, stop);
    const heads = allHeadways(feed, weekdayYmd, [9 * 3600, 15 * 3600]);
    const nearRouteIds = new Set();
    for (const stop of near.values()) {
      for (const r of routesAtStop(feed, stop.stopId, { dateYmd: weekdayYmd })) nearRouteIds.add(r.routeId);
    }
    const lines = [...nearRouteIds]
      .map((routeId) => ({ routeId, routeName: feed.routes.get(routeId)?.name ?? routeId, headwayMinutes: heads.get(routeId) ?? null }))
      .filter((l) => l.headwayMinutes != null && l.headwayMinutes <= 15)
      .sort((a, b) => byId(a.routeName, b.routeName));
    const stationName = feed.stops.get(hubStationId.id)?.name ?? hubStationId.id;
    add(mk('R2', 'researcher',
      `Which lines at ${stationName} run every 15 minutes or better at weekday noon? List them.`,
      'List routes with a weekday midday headway of 15 minutes or better at the hub station.',
      { kind: 'route-list', stationId: hubStationId.id, radiusM: 250 },
      { routes: lines.map((l) => l.routeName), detail: lines, familyPrefixes: coherentRoutePrefixes(feed.routes.values()) },
      { dateYmd: weekdayYmd, hubStationId: hubStationId.id, radiusM: 250 }));
  } else if (want('R2')) skip('R2', 'no rail hub station to anchor the task');

  if (want('R3') && hubStationId) {
    const hubStop = stationStops(feed, hubStationId.id).find((s) => s.lon != null);
    add(mk('R3', 'researcher',
      `Share this view (centred on ${feed.stops.get(hubStationId.id)?.name}) so someone else sees the same map. Produce a link.`,
      'Produce a shareable link; reopening it reproduces camera, time and theme.',
      { kind: 'url-roundtrip' },
      { view: { centre: [hubStop.lon, hubStop.lat], zoom: 14 } },
      {}));
  } else if (want('R3')) skip('R3', 'no rail hub station to anchor the shared view');

  if (want('R4')) {
    const pool = stationIds(feed);
    const stationId = pickSeeded(rng, pool);
    const served = stationServed(feed, stationId, { fromYmd: todayYmd, days: 7 });
    const stationName = feed.stops.get(stationId)?.name ?? stationId;
    add(mk('R4', 'researcher',
      `Is ${stationName} currently served (trains or buses calling this week), or is it unserved?`,
      'Say served or not, checked against the next 7 days of GTFS service.',
      { kind: 'station-served' },
      { served: served.served, firstDate: served.firstDate },
      { stationId, fromYmd: todayYmd }));
  }

  return { seed, at: new Date(atMs).toISOString(), feedFingerprint: feed.sha256 ?? null, tasks, skipped };
}

function personaOf(id) {
  const prefix = id[0];
  return { C: 'commuter', V: 'visitor', P: 'planner', A: 'screenReader', R: 'researcher' }[prefix] ?? prefix;
}

function mk(id, personaKey, prompt, finishLine, check, expected, context, extra = {}) {
  return {
    id, persona: personaKey, personaLabel: PERSONAS[personaKey] ?? personaKey,
    prompt, finishLine, check, expected, context,
    gradedBy: extra.gradedBy ?? 'answer-key',
    featureStatus: extra.featureStatus ?? 'ready',
    ...(extra.note ? { note: extra.note } : {}),
  };
}

/**
 * Grade a rider's answer for a generated task (composite tasks included).
 * Thin wrapper over the answer key's grader, exported for the harness.
 */
export function gradeJourney(task, answer) {
  return gradeAnswer(task, answer);
}
