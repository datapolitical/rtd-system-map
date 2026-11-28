// Topology is a candidate generator: line proximity in a drawing does not
// prove a transfer and GTFS shape variants may trace the same road apart.
import { pixelTolerance, project, unproject } from './geometry.mjs';

class Graph {
  constructor(snap) { this.snap = snap; this.nodes = []; this.grid = new Map(); }
  node(point) {
    const size = this.snap, x = Math.floor(point[0] / size), y = Math.floor(point[1] / size);
    let best = -1, distance = size;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      for (const id of this.grid.get(`${x + dx},${y + dy}`) ?? []) {
        const p = this.nodes[id].point, d = Math.hypot(point[0] - p[0], point[1] - p[1]);
        if (d <= distance) { best = id; distance = d; }
      }
    }
    if (best !== -1) return best;
    const id = this.nodes.length, key = `${x},${y}`;
    this.nodes.push({ point, edges: new Set() });
    if (!this.grid.has(key)) this.grid.set(key, []);
    this.grid.get(key).push(id);
    return id;
  }
  add(a, b) {
    const x = this.node(a), y = this.node(b);
    if (x !== y) { this.nodes[x].edges.add(y); this.nodes[y].edges.add(x); }
  }
  branches() { return this.nodes.filter((n) => n.edges.size >= 3).map((n) => n.point); }
  loops() {
    const seen = new Uint8Array(this.nodes.length), parent = new Int32Array(this.nodes.length).fill(-1), depth = new Int32Array(this.nodes.length), out = [];
    for (let start = 0; start < this.nodes.length; start++) {
      if (seen[start]) continue;
      seen[start] = 1;
      const stack = [{ id: start, edges: [...this.nodes[start].edges], i: 0 }];
      while (stack.length) {
        const top = stack.at(-1);
        if (top.i >= top.edges.length) { stack.pop(); continue; }
        const v = top.edges[top.i++];
        if (v === parent[top.id]) continue;
        if (!seen[v]) { seen[v] = 1; parent[v] = top.id; depth[v] = depth[top.id] + 1; stack.push({ id: v, edges: [...this.nodes[v].edges], i: 0 }); continue; }
        if (depth[v] >= depth[top.id]) continue;
        const ring = [this.nodes[v].point];
        let at = top.id;
        while (at !== v && at !== -1) { ring.push(this.nodes[at].point); at = parent[at]; }
        if (at !== v || ring.length < 3) continue;
        let twiceArea = 0;
        for (let i = 0; i < ring.length; i++) {
          const a = ring[i], b = ring[(i + 1) % ring.length];
          twiceArea += a[0] * b[1] - b[0] * a[1];
        }
        if (Math.abs(twiceArea) < this.snap * this.snap) continue;
        const center = [ring.reduce((s, p) => s + p[0], 0) / ring.length, ring.reduce((s, p) => s + p[1], 0) / ring.length];
        const radius = ring.reduce((r, p) => Math.max(r, Math.hypot(p[0] - center[0], p[1] - center[1])), 0);
        out.push({ center, radius, ring });
      }
    }
    return out;
  }
}

function routeGraphs(features, snap) {
  const graphs = new Map();
  for (const f of features) {
    if (f.properties?.kind !== 'bus' || f.geometry?.type !== 'LineString') continue;
    const points = f.geometry.coordinates.map(project);
    for (const route of (f.properties.routes ?? '').split(/,\s*/).filter(Boolean)) {
      if (!graphs.has(route)) graphs.set(route, new Graph(snap));
      const graph = graphs.get(route);
      for (let i = 1; i < points.length; i++) graph.add(points[i - 1], points[i]);
    }
  }
  return graphs;
}

function sourceGraph(index, snap) {
  const graph = new Graph(snap);
  for (const [a, b] of index.segments) graph.add(a, b);
  return graph;
}

function nearest(point, candidates, coordinate = (x) => x) {
  let best = Infinity;
  for (const item of candidates) {
    const p = coordinate(item);
    best = Math.min(best, Math.hypot(point[0] - p[0], point[1] - p[1]));
  }
  return best;
}

// Opposite GTFS directions can trace the sides of a visible loop without
// sharing precisely noded vertices. In that case absence of a graph cycle
// alone is not evidence that the loop's geometry is absent from the feed.
function perimeterCovered(ring, source, tolerance) {
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (tolerance / 2)));
    for (let j = 0; j <= steps; j++) {
      const point = [a[0] + (b[0] - a[0]) * j / steps, a[1] + (b[1] - a[1]) * j / steps];
      if (source.nearest(point, tolerance) === Infinity) return false;
    }
  }
  return true;
}

export function compareTopology(coarse, finer, gtfs, { zoom, pixels = 8 } = {}) {
  const tolerance = pixelTolerance(zoom, pixels);
  // Snap nearby representations of the same node, but never merge an entire
  // city block at a wide zoom merely because a pixel is large there.
  const snap = Math.min(pixelTolerance(zoom, 0.5), 20);
  const a = routeGraphs(coarse, snap), b = routeGraphs(finer, snap);
  const candidates = [], unknownRoutes = [];
  for (const [route, graph] of a) {
    const closer = b.get(route), source = gtfs.get(route);
    if (!closer || !source) { unknownRoutes.push(route); continue; }
    const truth = sourceGraph(source, snap);
    const coarseBranches = graph.branches(), fineBranches = closer.branches(), sourceBranches = truth.branches();
    const emit = (kind, point, fineDistance, gtfsDistance) => {
      const [lon, lat] = unproject(point), scale = Math.cos(lat * Math.PI / 180);
      candidates.push({ route, lon, lat, claim: kind, fineDistanceM: Number.isFinite(fineDistance) ? fineDistance * scale : null, gtfsDistanceM: Number.isFinite(gtfsDistance) ? gtfsDistance * scale : null, toleranceM: tolerance * scale });
    };
    for (const p of coarseBranches) {
      const fineDistance = nearest(p, fineBranches), gtfsDistance = nearest(p, sourceBranches);
      if (fineDistance > tolerance || gtfsDistance > tolerance) emit('branch', p, fineDistance, gtfsDistance);
    }
    const fineLoops = closer.loops(), sourceLoops = truth.loops();
    for (const loop of graph.loops()) {
      const fineDistance = nearest(loop.center, fineLoops, (x) => x.center), gtfsDistance = nearest(loop.center, sourceLoops, (x) => x.center);
      if (fineDistance > tolerance + loop.radius || (gtfsDistance > tolerance + loop.radius && !perimeterCovered(loop.ring, source, tolerance))) emit('loop', loop.center, fineDistance, gtfsDistance);
    }
  }
  return { candidates, unknownRoutes: unknownRoutes.sort() };
}
