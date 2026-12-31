// The names RTD's app feed (GraphQL) gives routes, directions and trips, kept for the cycles the public feed has to serve.
//
// The public feed names a rail line by RTD's internal id (101E where GraphQL says E), gives a direction as GTFS's 0 or 1
// where GraphQL says Northbound, and has no headsign. Served as it comes, every train changes its name and every vehicle
// loses its direction until GraphQL is back. Each cycle GraphQL serves also reads the public feed (enrichStopsFromPublic),
// so the two can be compared trip by trip, and what one calls the other's words is learned, never listed by hand.
// Pure functions, so tests need no network. See DESIGN.md, "Live data".

// Row columns, as VEHICLE_COLUMNS (public/js/realtime.js) and the two beyond it (vehiclesFromTiles, graphql.mjs).
const ROUTE = 1, TRIP = 2, DIRECTION = 3, HEADSIGN = 12, DIRECTION_NAME = 13;
const WIDTH = DIRECTION_NAME + 1;

/** `routes`: public route id -> GraphQL's name. `directions`: "public route id|GTFS direction" -> GraphQL's direction name. */
export const emptyNames = () => ({ routes: new Map(), directions: new Map() });

/** Whether a stored value reads as names this module made. */
export const isNames = (v) => v?.routes instanceof Map && v?.directions instanceof Map;

// GraphQL's own word for "not known" is not a direction.
const directionOf = (row) => (row[DIRECTION_NAME] && row[DIRECTION_NAME] !== 'Unknown' ? row[DIRECTION_NAME] : null);

/**
 * Learn from one cycle in which both feeds were read: the trips in both say what GraphQL calls the public feed's route, and
 * its direction. A later cycle replaces what an earlier one said. When trips of one cycle disagree nothing is known, and
 * what was known is dropped: no name is better than a wrong one. True when `names` changed (and is worth storing).
 */
export function learnNames(names, primary, pub) {
  const publicRow = new Map((pub?.list ?? []).filter((r) => r[TRIP]).map((r) => [r[TRIP], r]));
  const said = emptyNames();
  const say = (map, key, name) => map.set(key, map.has(key) && map.get(key) !== name ? null : name);
  for (const row of primary?.list ?? []) {
    const p = row[TRIP] && publicRow.get(row[TRIP]);
    if (!p || !p[ROUTE] || !row[ROUTE]) continue;
    say(said.routes, p[ROUTE], row[ROUTE]);
    if (p[DIRECTION] != null && directionOf(row)) say(said.directions, `${p[ROUTE]}|${p[DIRECTION]}`, directionOf(row));
  }
  let changed = false;
  for (const kind of ['routes', 'directions']) {
    for (const [key, name] of said[kind]) {
      if ((names[kind].get(key) ?? null) === name) continue;
      if (name === null) names[kind].delete(key); else names[kind].set(key, name);
      changed = true;
    }
  }
  return changed;
}

/**
 * A fallback cycle's vehicles with GraphQL's names filled in. `before` is the rows of the cycle before: a trip that was in it
 * keeps its headsign and direction name, which do not change while it runs (and the rows returned here are the next cycle's
 * `before`, so they last as long as the fallback does). A trip that was not gets its direction name from its route and GTFS
 * direction. What is not known stays as the feed gave it. Ids, positions, times and stops are never touched.
 */
export function fillNames(names, vehicles, before = []) {
  const last = new Map((before ?? []).filter((r) => r[TRIP]).map((r) => [r[TRIP], r]));
  const list = vehicles.list.map((row) => {
    const was = last.get(row[TRIP]);
    const route = names.routes.get(row[ROUTE]) ?? was?.[ROUTE] ?? row[ROUTE];
    const headsign = row[HEADSIGN] ?? was?.[HEADSIGN] ?? null;
    const direction = row[DIRECTION_NAME] ?? (was && directionOf(was)) ?? names.directions.get(`${row[ROUTE]}|${row[DIRECTION]}`) ?? null;
    if (route === row[ROUTE] && headsign === (row[HEADSIGN] ?? null) && direction === (row[DIRECTION_NAME] ?? null)) return row;
    const out = Array.from({ length: Math.max(WIDTH, row.length) }, (_, i) => row[i] ?? null);
    out[ROUTE] = route;
    out[HEADSIGN] = headsign;
    out[DIRECTION_NAME] = direction;
    return out;
  });
  return { ...vehicles, list };
}
