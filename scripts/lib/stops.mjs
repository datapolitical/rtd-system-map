// What a bus stop's panel says without looking anything up: the lines the
// map draws that stop there, and which way its buses head.

const collator = new Intl.Collator('en', { numeric: true });
const byNumber = (a, b) => collator.compare(a, b);

/**
 * The drawn map routes serving a stop, from RTD's ROUTES field ("FF1, 15L,
 * 0"), in number order and space-separated. `lineOf(code)` names the drawn
 * route a code belongs to (a family member such as FF1 belongs to FF), or
 * null for a code the map doesn't draw, which is left out.
 */
export function stopLines(routes, lineOf) {
  const found = new Set();
  for (const code of String(routes ?? '').split(/[,\s]+/)) {
    if (!code) continue;
    const line = lineOf(code);
    if (line) found.add(line);
  }
  return [...found].sort(byNumber).join(' ');
}

const WORDS = { N: 'North', S: 'South', E: 'East', W: 'West' };

/**
 * RTD's DIR field ("N", "SE", "Northbound"…) as a word for people:
 * "Northbound", "Southeast-bound". Null when there's no direction.
 */
export function heading(dir) {
  const d = String(dir ?? '').trim().toUpperCase();
  const short = d.replace(/BOUND$/, '').replace(/^NORTH/, 'N').replace(/^SOUTH/, 'S').replace(/EAST$/, 'E').replace(/WEST$/, 'W');
  if (/^[NSEW]$/.test(short)) return `${WORDS[short]}bound`;
  if (/^[NS][EW]$/.test(short)) return `${WORDS[short[0]]}${WORDS[short[1]].toLowerCase()}-bound`;
  return null;
}

const FACING = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] };

/**
 * The way a stop's buses go, as a screen angle in degrees (0 = east, turning clockwise, y down), in
 * steps of `step`. RTD's heading ("Northbound", "Southeast-bound") is a compass point, but streets
 * seldom run due north: where the street the stop sits on (`tangent`, a unit vector in screen
 * pixels) runs within 60 degrees of the heading, the bus goes along the street, whichever way
 * round the heading faces; otherwise the compass point stands. Null when there is no heading.
 */
export function stopBearing(tangent, word, step = 15) {
  const m = /^(North|South)?(East|West)?/i.exec(String(word ?? '').replace(/-?bound$/i, ''));
  const v = [m?.[2] ? FACING[m[2][0].toUpperCase()] : null, m?.[1] ? FACING[m[1][0].toUpperCase()] : null].filter(Boolean)
    .reduce((a, f) => [a[0] + f[0], a[1] + f[1]], [0, 0]);
  const len = Math.hypot(v[0], v[1]);
  if (!len) return null;
  const face = [v[0] / len, v[1] / len];
  let way = face;
  if (tangent) {
    const dot = tangent[0] * face[0] + tangent[1] * face[1];
    if (Math.abs(dot) >= 0.5) way = dot > 0 ? tangent : [-tangent[0], -tangent[1]];
  }
  const deg = (Math.atan2(way[1], way[0]) * 180) / Math.PI;
  return (((Math.round(deg / step) * step) % 360) + 360) % 360;
}

/**
 * The stops no scheduled trip calls at. RTD's stops layer still lists a stop
 * for a route that has stopped serving it (Ward Rd & W 61st Ave names the 52,
 * which no trip calls at, #168), so a stop is kept only where a trip on one of
 * the build's typical days stops. `known` is every stop id the GTFS feed has
 * and `called` the ones its trips call at. A stop the feed doesn't know is
 * kept: that is the two sources out of step, not a stop without service. When
 * fewer than `share` of the stops are known to the feed at all, the ids no
 * longer match and nothing is dropped (returns null).
 */
export function unservedStops(stops, known, called, share = 0.9) {
  const ids = stops.map((f) => String(f.properties.id));
  const matched = ids.filter((id) => known.has(id)).length;
  if (!ids.length || matched < share * ids.length) return null;
  return new Set(ids.filter((id) => known.has(id) && !called.has(id)));
}
