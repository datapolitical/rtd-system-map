// Canonical Go heading form for QA gates (#494).
// Policy (production, unchanged): go.js restVehicles() sets secondary-marker
// bearing:null and bubbleData() omits the `bearing` property for null/unknown.
// live.js pointer layer filters ['has','bearing'], so an omitted bearing draws
// NO pointer — it does not mean north. Known 0° is a real north heading and
// must stay distinct from omitted. Never coerce omitted to 0.
// Caller: qa/go-heading-gate.mjs (Mac gates import this module instead of
// re-deriving `properties.bearing ?? 0`).
function numeric(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim() !== '' && /^-?\d+(\.\d+)?$/.test(value.trim())) return Number(value);
  return null;
}
export function canonicalHeading(properties) {
  const props = properties ?? {};
  const has = Object.prototype.hasOwnProperty.call(props, 'bearing');
  const value = has ? numeric(props.bearing) : null;
  const known = value != null;
  return { known, bearing: known ? ((value % 360) + 360) % 360 : null };
}
export const angleDiff = (a, b) => Math.abs((((a - b) % 360) + 540) % 360 - 180);
const isRest = (v) => v === true || v === 1 || v === 'true' || v === '1';
// Returns {ok, reason, canonical}. Rest is derived from the marker's own
// `rest` property when the caller does not pass it explicitly. Secondary
// markers: omitted is expected pass. Primary: known must match Live;
// unknown Live expects omitted. A wrong known heading always fails.
export function checkHeading(properties, liveBearing, { rest, tolerance = 0 } = {}) {
  const props = properties ?? {};
  const c = canonicalHeading(props);
  const restFlag = rest != null ? !!rest : isRest(props.rest);
  const live = numeric(liveBearing);
  if (!c.known) {
    if (live != null && !restFlag) return { ok: false, reason: 'omitted-bearing-primary', canonical: c };
    return { ok: true, reason: restFlag ? 'omitted-secondary-expected' : 'omitted-unknown-expected', canonical: c };
  }
  if (live == null) return { ok: false, reason: 'known-bearing-live-unknown', canonical: c };
  const ok = angleDiff(c.bearing, live) <= tolerance;
  return { ok, reason: ok ? 'known-match' : 'known-mismatch', canonical: c };
}
export function summarizeHeadings(list) {
  const s = { knownNorth: 0, knownNonzero: 0, omitted: 0 };
  for (const p of list) { const c = canonicalHeading(p); if (!c.known) s.omitted++; else if (c.bearing === 0) s.knownNorth++; else s.knownNonzero++; }
  return s;
}
