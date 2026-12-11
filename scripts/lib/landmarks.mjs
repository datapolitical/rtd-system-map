import { meters } from './platforms.mjs';

// RTD's landmark layer (RTD_Search_Layers, DESIGN.md "Data") lists the places riders ask for by name,
// for the search box. Many are stations and park-n-rides the map already names; some sit on top of
// each other. The map draws the rest, as a small set to orient by (#387).
const OWN = 150; // a landmark this close to a station or facility is that place, which is already named
const TWIN = 60; // two landmarks this close are one place
const REACH = 250; // the stops this close to a landmark are the buses that serve it

const norm = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * The landmarks to draw: every landmark RTD lists, less those the map already names (a station or
 * facility within OWN metres, or the same name) and doubles (within TWIN metres, the first kept).
 * Each carries `rank`, how many bus stops are within REACH metres (a landmark many buses serve
 * is one riders will look for), and `tier` 1 to 3 by that rank, a third of the places each, so
 * the page can show the best-served first and more as the map zooms in.
 */
export function landmarkSet(landmarks, named, stops) {
  const names = new Set(named.map((f) => norm(f.properties.name)));
  const own = named.map((f) => f.geometry.coordinates);
  const kept = [];
  for (const f of landmarks) {
    const at = f.geometry?.coordinates;
    const name = String(f.properties.name ?? '').trim();
    if (!at || !name || names.has(norm(name))) continue;
    if (own.some((p) => meters(p, at) <= OWN)) continue;
    if (kept.some((k) => meters(k.geometry.coordinates, at) <= TWIN)) continue;
    kept.push({ type: 'Feature', geometry: f.geometry, properties: { name, address: f.properties.address ?? null } });
  }
  const points = stops.map((f) => f.geometry.coordinates);
  for (const f of kept) {
    const [x, y] = f.geometry.coordinates;
    // A cheap box first: REACH metres is about 0.003 degrees of latitude.
    const near = points.filter((p) => Math.abs(p[1] - y) < 0.0035 && Math.abs(p[0] - x) < 0.0045 && meters(p, [x, y]) <= REACH);
    f.properties.rank = near.length;
  }
  const order = [...kept].sort((a, b) => b.properties.rank - a.properties.rank);
  order.forEach((f, i) => { f.properties.tier = Math.min(3, 1 + Math.floor((3 * i) / order.length)); });
  return kept;
}
