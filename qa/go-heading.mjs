// Canonical Go heading form for QA gates (#494).
// Policy (production, unchanged): go.js restVehicles() sets secondary-marker
// bearing:null and bubbleData() omits the `bearing` property for null/unknown.
// live.js pointer layer filters ['has','bearing'], so an omitted bearing draws
// NO pointer — it does not mean north. Known 0° is a real north heading and
// must stay distinct from omitted. Never coerce omitted to 0.
export function canonicalHeading(properties = {}) {
  const has = Object.prototype.hasOwnProperty.call(properties, 'bearing');
  const value = has ? Number(properties.bearing) : null;
  const known = has && properties.bearing != null && Number.isFinite(value);
  return { known, bearing: known ? ((value % 360) + 360) % 360 : null };
}
export const angleDiff = (a, b) => Math.abs((((a - b) % 360) + 540) % 360 - 180);
// Returns {ok, reason, canonical}. Secondary/rest markers: omitted is expected
// pass; a known-bearing rest marker is checked against Live like any other.
// Primary markers: known must match Live; unknown Live expects omitted.
export function checkHeading(properties, liveBearing, { rest = false, tolerance = 0 } = {}) {
  const c = canonicalHeading(properties);
  const liveKnown = liveBearing != null && Number.isFinite(Number(liveBearing));
  if (!c.known) {
    if (liveKnown && !rest) return { ok: false, reason: 'omitted-bearing-primary', canonical: c };
    return { ok: true, reason: rest ? 'omitted-secondary-expected' : 'omitted-unknown-expected', canonical: c };
  }
  if (!liveKnown) return { ok: false, reason: 'known-bearing-live-unknown', canonical: c };
  const ok = angleDiff(c.bearing, Number(liveBearing)) <= tolerance;
  return { ok, reason: ok ? 'known-match' : 'known-mismatch', canonical: c };
}
export function summarizeHeadings(list) {
  const s = { knownNorth: 0, knownNonzero: 0, omitted: 0 };
  for (const p of list) { const c = canonicalHeading(p); if (!c.known) s.omitted++; else if (c.bearing === 0) s.knownNorth++; else s.knownNonzero++; }
  return s;
}
