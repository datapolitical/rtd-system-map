// The way a stop's buses go, from GTFS: along each trip, from the stop before to the stop after.
// A stop where the trips that call agree gets a direction; a terminal, a loop or a stop buses
// leave both ways gets none, so missing data looks missing (#387).
const AGREE = 0.6; // the mean of the trips' unit directions must be at least this long

/**
 * `trips` are lists of stop ids in order; `at(id)` is a stop's [lon, lat] or null. Returns a Map of
 * stop id -> screen angle in degrees (0 east, clockwise, y down), whole degrees.
 */
export function travelDirections(trips, at) {
  const sums = new Map();
  for (const stops of trips) {
    const points = stops.map(at);
    for (let i = 0; i < stops.length; i++) {
      const [from, to] = [points[Math.max(0, i - 1)], points[Math.min(stops.length - 1, i + 1)]];
      if (!from || !to || !points[i]) continue;
      const dx = (to[0] - from[0]) * Math.cos((points[i][1] * Math.PI) / 180);
      const dy = -(to[1] - from[1]);
      const len = Math.hypot(dx, dy);
      if (!len) continue;
      const s = sums.get(stops[i]) ?? sums.set(stops[i], { x: 0, y: 0, n: 0 }).get(stops[i]);
      s.x += dx / len; s.y += dy / len; s.n += 1;
    }
  }
  const out = new Map();
  for (const [id, { x, y, n }] of sums) {
    if (Math.hypot(x, y) / n < AGREE) continue;
    out.set(id, Math.round((((Math.atan2(y, x) * 180) / Math.PI) + 360) % 360) % 360);
  }
  return out;
}
