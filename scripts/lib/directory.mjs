// What the panels say about each route and station (DESIGN.md, "Highlight,
// don't list" and "Stations lead with trains"), in one small file the page
// loads once the map has drawn: where each route goes, a rail line's stations
// in order, the buses that stop at each station, and its parking.

import { destination } from './labels.mjs';

// A bus stop belongs to a station within this distance: bus bays can be a
// block from the platforms.
const STOP_METERS = 250;
// A Park-n-Ride serves the station within this distance.
const PARKING_METERS = 400;
// A bus whose trips end this close to a rail station goes to that station.
const END_METERS = 400;

/**
 * `routes` and `stations` are the features as drawn, `stops` and `facilities`
 * RTD's stop and facility points, `service` the rail service from
 * stationService, and `busEnds` lineEnds' result for buses. `lineOf(code)`
 * names the map route a stop's route code belongs to, and `urls` holds each
 * route's page on RTD's site. A route can be drawn as several features (rail
 * in pieces of shared track, buses in stretches, each with its own
 * frequency); `levels` holds each route's own properties, its frequency
 * measured for the whole route, which is what its entry describes. Without
 * it, a route takes its first feature's properties, with `route_tier` and
 * `route_wk` over a stretch's. `otherTimes` holds each route's weekday
 * frequency in the morning and afternoon rush hours and the evening
 * (gtfs.mjs, WINDOWS), for the route panel's rows, and `windows` the hours
 * each figure is measured in, which the panel says beside it. Returns
 * { routes, stations, windows }.
 */
export function directory({ routes, stations, stops, facilities, service, busEnds, lineOf, urls, levels = new Map(), otherTimes = new Map(), windows = null }) {
  const byRoute = new Map();
  for (const f of routes) (byRoute.get(f.properties.route) ?? byRoute.set(f.properties.route, []).get(f.properties.route)).push(f);

  // A route's two ends read from the end nearer the network's hub, the
  // station the most lines serve, so most routes read outward from downtown.
  const hub = stations.reduce((a, b) => (count(b.properties.lines) > count(a.properties.lines) ? b : a)).geometry.coordinates;
  const fromHub = (goes) => (goes.length === 2 && goes[1].at && goes[0].at && meters(goes[1].at, hub) < meters(goes[0].at, hub));

  // Buses at each station, from the stops near it.
  const busRoutes = new Set(routes.filter((f) => f.properties.mode === 'bus').map((f) => f.properties.route));
  const buses = stations.map((s) => {
    const found = new Set();
    for (const stop of stops) {
      if (meters(stop.geometry.coordinates, s.geometry.coordinates) > STOP_METERS) continue;
      for (const code of String(stop.properties.routes ?? '').split(/,\s*/)) {
        const route = lineOf(code);
        if (route && busRoutes.has(route)) found.add(route);
      }
    }
    return [...found].sort(byNumber);
  });

  // The words of RTD's own place names, to tell a place from a service's
  // name on a bus sign (see place).
  const placeWords = new Set([...stations, ...facilities].flatMap((f) => wordsOf(`${f.properties.name ?? ''} ${f.properties.label ?? ''}`)));

  const out = [...byRoute].map(([route, features]) => {
    const first = features[0].properties;
    const p = levels.get(route) ?? { ...first, tier: first.route_tier ?? first.tier, wk: first.route_wk ?? first.wk };
    let goes;
    let order = null;
    if (p.mode === 'rail' && service.ends[route]) {
      goes = service.ends[route].map((i, k) => {
        const station = stations[i];
        const headsign = service.headsigns[route]?.[k];
        return { name: headsign ? destination(headsign, route, station.properties.label) : station.properties.label, at: station.geometry.coordinates };
      });
      order = (service.order[route] ?? []).map((i) => stations[i].properties.id);
    } else {
      const ends = (busEnds.get(route) ?? []).filter((e) => e.headsigns.length);
      const brand = serviceName(ends.map((e) => e.headsigns[0]), route, placeWords);
      goes = ends.map((e) => {
        // RTD's headsigns abbreviate; a station's own name doesn't.
        const station = e.at && stations.find((s) => s.properties.served && meters(s.geometry.coordinates, e.at) <= END_METERS);
        const label = station?.properties.label;
        return { name: label ? (/\bstation\b/i.test(label) ? label : `${label} Station`) : place(e.headsigns, route, brand), at: e.at };
      });
      // A loop shows one end.
      if (goes.length === 2 && goes[0].name === goes[1].name) goes = goes.slice(0, 1);
      // The stations it stops at, in the order its first direction passes them.
      const path = busEnds.get(route)?.find((e) => e.path)?.path;
      if (path) {
        const along = (at) => path.reduce((best, p, i) => (meters(p, at) < meters(path[best], at) ? i : best), 0);
        order = stations
          .map((s, i) => ({ s, i, k: buses[i].includes(route) ? along(s.geometry.coordinates) : -1 }))
          .filter(({ s, k }) => k >= 0 && s.properties.served)
          .sort((a, b) => a.k - b.k)
          .map(({ s }) => s.properties.id);
        // Read from the first end in `goes`.
        const first = busEnds.get(route).find((e) => e.path);
        if (goes[0]?.at && first.at && meters(goes[0].at, first.at) < meters(goes[0].at, first.path[0])) order.reverse();
      }
    }
    if (fromHub(goes)) {
      goes.reverse();
      order?.reverse();
    }
    // The other codes RTD publishes for this route: the GTFS names of the routes the build
    // matched to it (228A and 228F for the drawn 228, FF1 to FF5 for FF), carried on its
    // features as `gtfs`. Search reads them as aliases of the grouped route (#696): a rider
    // holding a timetable printed 228A finds the 228. The route's own name and its map code
    // are not repeated; a route with no variants carries no `aliases`.
    const published = [...new Set([p.gtfs, ...features.map((f) => f.properties.gtfs)]
      .flatMap((g) => String(g ?? '').split(/\s+/)).filter(Boolean))];
    const aliases = published.filter((c) => c !== route && c !== p.code);
    return {
      route,
      // RTD's map code for a route shown by its timetable name, for search.
      ...(p.code ? { code: p.code } : {}),
      ...(aliases.length ? { aliases } : {}),
      name: p.name,
      mode: p.mode,
      ...(p.railKind ? { railKind: p.railKind } : {}),
      tier: p.tier,
      color: p.color,
      wk: p.wk,
      sa: p.sa,
      su: p.su,
      wk_trips: p.wk_trips,
      sa_trips: p.sa_trips,
      su_trips: p.su_trips,
      wk_first: p.wk_first,
      wk_last: p.wk_last,
      ...otherRows(otherTimes.get(route)),
      url: urls.get(route) ?? null,
      ...(p.operator ? { operator: p.operator, agency: p.agency ?? null } : {}),
      ...(p.urlText ? { urlText: p.urlText } : {}),
      bbox: bbox(features),
      goes,
      ...(order ? { stations: order } : {}),
    };
  });

  // A route's other weekday rows: `wk_am`, `wk_pm` and `wk_eve` in minutes where it comes twice
  // or more in that window, or `wk_am_trips` (none, or one) where it doesn't; and `wk_one`, the
  // windows in which only one direction comes twice or more.
  function otherRows(times) {
    if (!times) return {};
    const rows = Object.fromEntries(Object.entries(times).map(([name, w]) => (w.headway != null ? [`wk_${name}`, w.headway] : [`wk_${name}_trips`, w.departures])));
    const one = Object.entries(times).filter(([, w]) => w.headway != null && w.oneWay).map(([name]) => name);
    return { ...rows, ...(one.length ? { wk_one: one.join(' ') } : {}) };
  }

  const parkingNear = (at) =>
    facilities
      .filter((f) => f.properties.spaces > 0 && meters(f.geometry.coordinates, at) <= PARKING_METERS)
      .sort((a, b) => meters(a.geometry.coordinates, at) - meters(b.geometry.coordinates, at))[0]?.properties.spaces ?? 0;

  return {
    ...(windows ? { windows } : {}),
    routes: out.sort((a, b) => (b.mode === 'rail') - (a.mode === 'rail') || byNumber(a.route, b.route)),
    stations: stations.map((s, i) => ({
      id: s.properties.id,
      name: s.properties.name,
      label: s.properties.label,
      at: s.geometry.coordinates,
      served: s.properties.served,
      lines: s.properties.lines,
      returns: s.properties.returns,
      buses: buses[i].join(' '),
      parking: parkingNear(s.geometry.coordinates),
    })),
  };
}

// Where a bus goes, from its headsigns, most common first: "Billings via E
// Colfax Ave" -> "Billings", "40th & Colorado Stn" -> "40th & Colorado
// Station". When the two most common share two or more leading words, those
// are the place and the rest says how the bus gets there ("Union Station
// All-Station", "Union Station Express").
function place(headsigns, route, brand = []) {
  const clean = (h) => cleanSign(h, route, brand);
  const [first, second] = headsigns.map(clean);
  if (second && second !== first) {
    const [a, b] = [first.split(' '), second.split(' ')];
    let k = 0;
    while (k < a.length && a[k] === b[k]) k++;
    if (k >= 2) return a.slice(0, k).join(' ');
  }
  return first;
}

// A bus sign that starts with the service's name rather than where the bus
// goes: the words every direction's sign begins with, when none of them is a
// word of an RTD station or facility name. The FreeRide's signs read "Free
// MallRide Civic Center" and "Free MallRide Union Station" (RTD's old name
// for it), so "MallRide" is the service and the places are Civic Center and
// Union Station; route 37's "40th & Airport" and "40th & Colorado" share
// "40th &", which names places, so both stay whole.
function serviceName(signs, route, placeWords) {
  const words = signs.map((h) => cleanSign(h, route).split(' '));
  if (words.length < 2) return [];
  const shared = [];
  for (let k = 0; words.every((w) => w.length > k + 1 && w[k] === words[0][k]); k++) shared.push(words[0][k]);
  return shared.length && shared.every((w) => !placeWords.has(fold(w))) ? shared : [];
}

const fold = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const wordsOf = (s) => s.split(/\s+/).map(fold).filter(Boolean);

// A sign's words without the route's number, "free", "via ..." and the
// service's name (see serviceName), and with RTD's abbreviations spelled out.
function cleanSign(h, route, brand = []) {
  const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const number = new RegExp(`(^|\\s)${escape(route)}(?=\\s|$)`, 'g');
  const lead = brand.length ? new RegExp(`^\\s*${brand.map(escape).join('\\s+')}(?=\\s|$)`) : null;
  return (
    h
      .replace(/\s+via\s+.*$/i, '')
      .replace(number, ' ')
      .replace(/\bfree\b/gi, '')
      .replace(/\bStn\b\.?/g, 'Station')
      .replace(/\b(Cntr|Ctr)\b\.?/g, 'Center')
      .replace(/\b(Dtwn|Dwtn)\b\.?/g, 'Downtown')
      .replace(/\bPnR\b/gi, 'Park-n-Ride')
      .replace(/\bXing\b/g, 'Crossing')
      .replace(/\bAirpt\b/g, 'Airport')
      .replace(/\s+-\s+/g, ' – ')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(lead ?? /$^/, '')
      .trim()
  );
}

const count = (lines) => String(lines ?? '').split(' ').filter(Boolean).length;
const byNumber = (a, b) => a.localeCompare(b, 'en', { numeric: true });

function bbox(features) {
  let [w, s, e, n] = [Infinity, Infinity, -Infinity, -Infinity];
  const visit = (c) => {
    if (typeof c[0] !== 'number') return c.forEach(visit);
    [w, s, e, n] = [Math.min(w, c[0]), Math.min(s, c[1]), Math.max(e, c[0]), Math.max(n, c[1])];
  };
  for (const f of features) visit(f.geometry.coordinates);
  return [w, s, e, n];
}

// Meters between two [lon, lat] points (equirectangular; fine at these distances).
function meters([lon1, lat1], [lon2, lat2]) {
  const rad = Math.PI / 180;
  const x = (lon2 - lon1) * rad * Math.cos(((lat1 + lat2) / 2) * rad);
  const y = (lat2 - lat1) * rad;
  return Math.hypot(x, y) * 6371e3;
}
