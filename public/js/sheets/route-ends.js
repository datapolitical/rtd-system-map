// The two ends of a picked route, named on the map (DESIGN.md, "Highlight, don't
// list"). The page reads them from the route's directory entry, so nothing about
// RTD is named here; the map only places what the build found.

/** An end as a card says it: "Olde Town Arvada Station" -> "Olde Town Arvada"; Union Station keeps its name. */
export const routeEnd = (name) => (/union/i.test(name) ? String(name) : String(name).replace(/\s+Station$/i, ''));

/**
 * The picked route's end labels: one point per end the directory names, at the end
 * RTD's trips reach. An end with no name or no place is left out; a loop already
 * carries one end in the directory, so it gets one label.
 */
/**
 * An end that a station in the current drawing already names is not drawn again (#331):
 * the station's own name carries the place, and a second copy at the route's terminus point
 * reads as a different label for the same thing (Principle 4, ownership). Comparison is on
 * the shortened card form, so "Colfax Station" the end and "Colfax Station" the station
 * name meet. The caller passes only names of stations near the end on screen: a same-named
 * station far away must not silence an end whose own label is the only name at its terminus
 * (Colfax Station, job 1490 after-capture: no drawn station name covers it).
 */
export function withoutStationEnds(features, stationNames) {
  const named = new Set([...stationNames].map((n) => routeEnd(n).trim().toLowerCase()).filter(Boolean));
  if (!named.size) return features;
  return features.filter((f) => !named.has(routeEnd(f.properties.name).trim().toLowerCase()));
}

export function routeEndFeatures(entry) {
  const goes = Array.isArray(entry?.goes) ? entry.goes : [];
  return { type: 'FeatureCollection', features: goes.flatMap((g) => {
    const at = g?.at;
    if (!g?.name || !Array.isArray(at) || at.length < 2 || !at.slice(0, 2).every(Number.isFinite)) return [];
    return [{ type: 'Feature', properties: { kind: 'end', name: String(g.name) }, geometry: { type: 'Point', coordinates: [at[0], at[1]] } }];
  }) };
}

// How wide an end label is on screen: at 12px semibold, about 6.4px a character, wrapped
// at the layer's 9em (style.js), plus its radial offset, halo and padding.
const END_CHAR = 6.4;
const END_WRAP = 108;
const END_GAP = 18;

/**
 * The room a route's fit leaves at each side for its end labels, from the longest
 * name the directory gives. A route with no named ends needs no extra room.
 */
export function routeEndRoom(entry) {
  const names = routeEndFeatures(entry).features.map((f) => f.properties.name);
  if (!names.length) return 16;
  const widest = Math.max(...names.map((name) => Math.min(name.length * END_CHAR, END_WRAP)));
  return Math.ceil(widest + END_GAP);
}
