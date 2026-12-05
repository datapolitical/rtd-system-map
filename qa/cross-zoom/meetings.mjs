// Candidate checks for routes drawn meeting at a shared endpoint. This checks
// geometry only: crossing or co-location is not proof of a rider transfer.
import { SegmentIndex, addLine, distanceToSegment, pixelTolerance, project, unproject } from './geometry.mjs';

function routeIndexes(features, size) {
  const result = new Map();
  for (const f of features) {
    if (f.properties?.kind !== 'bus' || f.geometry?.type !== 'LineString') continue;
    for (const route of (f.properties.routes ?? '').split(/,\s*/).filter(Boolean)) {
      if (!result.has(route)) result.set(route, new SegmentIndex(size));
      addLine(result.get(route), f.geometry.coordinates);
    }
  }
  return result;
}

function endpoints(features, snap) {
  const nodes = [], grid = new Map();
  for (const f of features) {
    if (f.properties?.kind !== 'bus' || f.geometry?.type !== 'LineString' || f.geometry.coordinates.length < 2) continue;
    const routes = (f.properties.routes ?? '').split(/,\s*/).filter(Boolean);
    for (const c of [f.geometry.coordinates[0], f.geometry.coordinates.at(-1)]) {
      const point = project(c), x = Math.floor(point[0] / snap), y = Math.floor(point[1] / snap);
      let node = null, distance = snap;
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const n of grid.get(`${x + dx},${y + dy}`) ?? []) {
        const d = Math.hypot(point[0] - n.point[0], point[1] - n.point[1]);
        if (d <= distance) { node = n; distance = d; }
      }
      if (!node) {
        node = { point, routes: new Set() }; nodes.push(node);
        const key = `${x},${y}`; if (!grid.has(key)) grid.set(key, []); grid.get(key).push(node);
      }
      for (const route of routes) node.routes.add(route);
    }
  }
  // A route endpoint may meet the middle of another run. Require an
  // endpoint to establish a drawn junction; do not turn every crossing
  // (including bridges) into a connection or a transfer.
  const indexes = routeIndexes(features, Math.max(snap, 250));
  for (const node of nodes) for (const [route, index] of indexes) {
    if (index.nearest(node.point, snap) !== Infinity) node.routes.add(route);
  }
  return nodes.filter((node) => node.routes.size > 1);
}

const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
function segmentGap(a, b, c, d) {
  const ab1 = cross(a, b, c), ab2 = cross(a, b, d), cd1 = cross(c, d, a), cd2 = cross(c, d, b);
  // Collinear disjoint segments need the endpoint distances below.
  if ((ab1 || ab2 || cd1 || cd2) && ab1 * ab2 <= 0 && cd1 * cd2 <= 0) return 0;
  return Math.min(distanceToSegment(a, c, d), distanceToSegment(b, c, d), distanceToSegment(c, a, b), distanceToSegment(d, a, b));
}

function meetingDistance(point, a, b, tolerance) {
  const da = a.nearest(point), db = b.nearest(point);
  // Missing a route from the local area is itself a mismatch, while the two
  // distances explain which side was missing.
  if (da > tolerance || db > tolerance) return { distance: Math.max(da, db), endpointDistances: [da, db] };
  const local = (index) => [...index.nearSegment(point, point, tolerance)].filter(([x, y]) => distanceToSegment(point, x, y) <= tolerance);
  const left = local(a), right = local(b);
  let gap = Infinity;
  outer: for (const [x, y] of left) for (const [u, v] of right) {
    gap = Math.min(gap, segmentGap(x, y, u, v));
    if (gap === 0) break outer;
  }
  return { distance: Math.max(da, db, gap), endpointDistances: [da, db] };
}

export function compareMeetings(coarse, finer, gtfs, { zoom, pixels = 8 } = {}) {
  const tolerance = pixelTolerance(zoom, pixels), snap = Math.min(pixelTolerance(zoom, 0.5), 20);
  const closer = routeIndexes(finer, Math.max(tolerance, 250));
  const candidates = [], uncertain = [];
  for (const node of endpoints(coarse, snap)) {
    const routes = [...node.routes].sort();
    const [lon, lat] = unproject(node.point), scale = Math.cos(lat * Math.PI / 180);
    for (let i = 0; i < routes.length; i++) for (let j = i + 1; j < routes.length; j++) {
      const pair = [routes[i], routes[j]], fine = pair.map((route) => closer.get(route)), source = pair.map((route) => gtfs.get(route));
      const missing = [];
      if (fine.some((x) => !x)) missing.push('fine');
      if (source.some((x) => !x)) missing.push('gtfs');
      if (missing.length) uncertain.push({ routes: pair, lon, lat, missing });
      const f = fine.every(Boolean) ? meetingDistance(node.point, ...fine, tolerance) : null;
      const g = source.every(Boolean) ? meetingDistance(node.point, ...source, tolerance) : null;
      const mismatch = [];
      if (f && f.distance > tolerance) mismatch.push('fine');
      if (g && g.distance > tolerance) mismatch.push('gtfs');
      if (mismatch.length) candidates.push({ routes: pair, route: pair.join(', '), lon, lat, claim: 'meeting', mismatch, transfer: 'not-inferred', fineDistanceM: f ? f.distance * scale : null, gtfsDistanceM: g ? g.distance * scale : null, toleranceM: tolerance * scale });
    }
  }
  return { candidates, uncertain };
}
