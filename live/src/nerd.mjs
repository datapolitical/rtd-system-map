// rtdnerd.com's copy of RTD's vehicles, the relay's second choice when GraphQL is failing (before the public 30 s feed).
// Its owner approved this use on 2026-12-30. It is asked only for a cycle GraphQL could not serve, at most once per
// NERD_MIN_GAP_MS, and used only while its own `as_of` is recent (it may itself have lost GraphQL); otherwise the public
// feed serves, as before. The rows are made by the same function as the GraphQL path's (vehiclesFromTiles), so a vehicle
// has the same id, route name and columns whichever source drew it: markers do not jump or duplicate when the source changes.
// Pure functions and an injected `fetch`, so tests need no network. See DESIGN.md, "Live data".

import { OCCUPANCY, TILES, tileOf, vehiclesFromTiles } from './graphql.mjs';

export const NERD_URL = 'https://rtdnerd.com/headsign/v1/agencies/rtd-nextride/vehicles';
export const NERD_MIN_GAP_MS = 10_000;
export const NERD_MAX_AGE_S = 25;
export const NERD_TIMEOUT_MS = 5_000;
// GTFS-realtime's occupancy names in numeric order, the order GraphQL's own names (OCCUPANCY) are in.
const OCCUPANCY_GTFS = ['EMPTY', 'MANY_SEATS_AVAILABLE', 'FEW_SEATS_AVAILABLE', 'STANDING_ROOM_ONLY', 'CRUSHED_STANDING_ROOM_ONLY', 'FULL', 'NOT_ACCEPTING_PASSENGERS', 'NO_DATA_AVAILABLE', 'NOT_BOARDABLE'];

/** Why rtdnerd's copy was not used; `reason` is short and never holds anything but our own words. */
export class NerdError extends Error {
  constructor(reason) { super(reason); this.reason = reason; }
}

/**
 * rtdnerd's reply as `{ at, list, ... }` in the GraphQL path's shape. `routeName(routeId)` turns its GTFS route id into the
 * name GraphQL uses (the short name, upper-cased: `117N` is `N`, `BOND` is `BOUND`); an id it does not know is kept.
 * Throws NerdError when the reply is not that shape, is empty, or is older than NERD_MAX_AGE_S.
 */
export function nerdVehicles(body, { nowMs = Date.now(), routeName = (id) => id, tiles = TILES } = {}) {
  const asOf = Number(body?.as_of);
  if (!Array.isArray(body?.vehicles) || !(asOf > 0)) throw new NerdError('bad reply');
  const ageS = nowMs / 1000 - asOf;
  if (ageS > NERD_MAX_AGE_S) throw new NerdError(`stale ${Math.round(ageS)}s`);
  if (ageS < -60) throw new NerdError('as_of in the future');
  const perTile = tiles.map(() => []);
  for (const v of body.vehicles) {
    const lat = Number(v?.lat), lng = Number(v?.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const tile = tileOf(lat, lng, tiles);
    if (!tile) continue; // outside every tile: GraphQL would not have returned it either
    const occ = OCCUPANCY_GTFS.indexOf(v.occupancy_status);
    perTile[tiles.indexOf(tile)].push({
      id: v.vehicle_id,
      label: v.label,
      lat,
      lng,
      timestamp: Number(v.timestamp) > 0 ? Number(v.timestamp) * 1000 : 0,
      tripId: v.trip_id || null,
      routeId: v.route_id ? routeName(String(v.route_id)) : null,
      bearing: Number.isFinite(Number(v.bearing)) && v.bearing != null ? Number(v.bearing) : null,
      occupancyStatus: occ >= 0 ? OCCUPANCY[occ] : null,
      currentStop: v.stop_id ? { id: v.stop_id } : null,
    });
  }
  const out = vehiclesFromTiles(perTile, nowMs);
  if (!out.list.length) throw new NerdError('no vehicles');
  return out;
}

/**
 * The source: `fetch()` resolves to the vehicles or rejects with a NerdError. One request per NERD_MIN_GAP_MS at most:
 * a call sooner than that is answered from the last reply (still checked for age) or rejects `too soon`.
 * The request carries no user agent of its own beyond what the runtime sends.
 */
export function makeNerdSource({ fetchImpl = fetch, now = Date.now, url = NERD_URL, routeName } = {}) {
  let askedAt = -Infinity, body = null;
  return {
    async fetch() {
      const t = now();
      if (t - askedAt < NERD_MIN_GAP_MS) {
        if (!body) throw new NerdError('too soon');
        return nerdVehicles(body, { nowMs: t, routeName: routeName?.() });
      }
      askedAt = t;
      body = null;
      let res;
      try {
        res = await fetchImpl(url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(NERD_TIMEOUT_MS), cf: { cacheTtl: 0 } });
      } catch { throw new NerdError('network error'); }
      if (!res.ok) throw new NerdError(`HTTP ${res.status}`);
      try { body = await res.json(); } catch { throw new NerdError('bad reply'); }
      return nerdVehicles(body, { nowMs: now(), routeName: routeName?.() });
    },
  };
}
