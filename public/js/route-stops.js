// Selectable stops for one highlighted line. Network membership and positions are built data.
const collection = (features) => ({ type: 'FeatureCollection', features });
const words = (text) => String(text ?? '').split(/[\s,]+/).filter(Boolean);
const RADII = [[9, 2.5], [14, 4], [16, 4.5]];
export const ROUTE_STOP_STROKE = 1.5;
/** The renderer's radius, also used when reserving room for selected-stop lettering. */
export function routeStopRadius(zoom) {
  for (let i = 1; i < RADII.length; i++) {
    const [lo, a] = RADII[i - 1], [hi, b] = RADII[i];
    if (zoom <= hi) return a + (b - a) * Math.max(0, (zoom - lo) / (hi - lo));
  }
  return RADII.at(-1)[1];
}

/** Bus marks use the closest drawing's placed points; rail stations keep their built identity. */
export function selectableStops(drawing, stations, stops, routes) {
  const bus = new Set(routes.features.filter((f) => f.properties.mode === 'bus').map((f) => f.properties.route));
  const marks = new Map(drawing.features.filter((f) => f.properties.kind === 'stop').map((f) => [String(f.properties.id), f]));
  return collection([
    ...stops.features.flatMap((f) => {
      const served = words(f.properties.lines ?? f.properties.routes).filter((r) => bus.has(r));
      if (!served.length) return [];
      return [{ ...f, geometry: marks.get(String(f.properties.id))?.geometry ?? f.geometry,
        properties: { ...f.properties, kind: 'stop', mode: 'bus', routes: served.join(', '), key: `bus:${f.properties.id}` } }];
    }),
    ...stations.features.filter((f) => f.properties.served).map((f) => ({ ...f,
      properties: { ...f.properties, kind: 'station', mode: 'rail', key: `rail:${f.properties.id}` } })),
  ]);
}

/** Exact route tokens: picking 15 must never select 15L, or a passing line's platforms. */
export function stopsFor(data, pick) {
  return collection(pick ? data.features.filter(({ properties: p }) => p.mode === pick.mode
    && words(pick.mode === 'rail' ? p.lines : p.routes).includes(pick.route)) : []);
}

/** One lazy read, with a retry after failure. The caller owns which selection is still current. */
export function routeStopSource(url, get = (u) => fetch(u).then((r) => {
  if (!r.ok) throw new Error(`Stops: ${r.status}`);
  return r.json();
})) {
  let pending;
  return async (pick) => {
    pending ??= get(url).then((data) => {
      if (data.type !== 'FeatureCollection' || !Array.isArray(data.features)) throw new Error('Stops are unreadable');
      return data;
    }).catch((err) => { pending = null; throw err; });
    return stopsFor(await pending, pick);
  };
}

/** A 44 px touch target without enlarging the drawn dot. Nearby stops resolve by distance. */
export function nearestStop(features, point, project, reach = 22) {
  let best = null;
  let distance = reach;
  for (const f of features) {
    const at = project(f.geometry.coordinates);
    const d = Math.hypot(at.x - point.x, at.y - point.y);
    if (d <= distance) { best = f; distance = d; }
  }
  return best;
}

/** The nearest of the features a tap box returned, by the middle of each drawn mark:
 * a crowded corner can put several stops, station names or letters in one 18 px box,
 * and the first the renderer lists is not the one under the finger. */
export function nearestMark(features, point, project, centre = markCenter) {
  let best = null;
  let distance = Infinity;
  for (const f of features) {
    const at = project(centre(f));
    const d = Math.hypot(at.x - point.x, at.y - point.y);
    if (d < distance) { best = f; distance = d; }
  }
  return best;
}

/** The middle of the actual drawn mark, including a station's bar. */
export function markCenter(feature) {
  const values = feature.geometry.coordinates.flat(Infinity);
  const xs = values.filter((_, i) => i % 2 === 0);
  const ys = values.filter((_, i) => i % 2 === 1);
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
}

export function routeStopLayers(palette) {
  return [{ id: 'route-stops', type: 'circle', source: 'route-stops', paint: {
    'circle-radius': ['interpolate', ['linear'], ['zoom'], ...RADII.flat()],
    'circle-color': palette.ground, 'circle-stroke-color': palette.pick, 'circle-stroke-width': ROUTE_STOP_STROKE,
  } }];
}
