// A bus route whose shape takes a shortcut across a park, a block, or an old
// interchange is drawn to the street it should run on. The street network is
// the committed basemap's own drivable roads (the ones the sheets draw), so
// nothing about RTD's network is named here: any route whose line leaves and
// rejoins the roads it was on, far enough off them to read as off-street, is
// moved onto the road path between those two points.
//
// A stop the old line served (within reach of the route) is kept: if moving
// the line onto the road would leave that stop much farther away, the line
// stays where it was. A loop or drive the map does not draw (a resort's
// drop-off loop) therefore keeps its line, while a shortcut between two roads
// is replaced. Only bus routes are touched, and only geometry changes.

import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { closestOnSegment, dedupe, length, partsOf, projection, segmentDistance, simplify } from './geom.mjs';

// The road classes the sheets draw as drivable roads (public/js/sheets/style.js),
// with tunnels excluded for the same reason the style excludes them.
export const ROAD_CLASSES = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'service']);
export const MAX_ZOOM = 14;

// A route sample within this many metres of a road is on the road network.
export const ON_ROAD = 12;
// An excursion whose farthest point is farther than this off every road is a
// real off-street line, not the z14 basemap's few-metre generalization.
export const OFF_ROAD = 20;
// Shortest and longest stretches around a replacement, in metres.
const MIN_OFF_LENGTH = 15;
// A stop this close to the old excursion is one the route serves there.
export const STOP_NEAR = 30;
// Moving a stop this much farther from the line would lose it: keep the line.
export const STOP_WORSE = 0;
// Loose ends of road segments this close are the same road junction.
const WELD = 2;
// How far around an excursion the road graph may look for a path.
const REACH = 800;
// An excursion whose ends are farther than this off the road is not a clean road-to-road link.
const JOIN_ROAD = 6;
// A route excursion running near a station or terminal stays on its own path.
const PLACE_NEAR = 300;
// A replacement road path longer than this is a different trip, not a tidied line.
const PATH_MAX = 500;
// A shortcut's road path is a little longer than the line it replaces. A path
// about the same length as the line is a parallel carriageway offset (divided
// highway), not a shortcut, and is left alone.
export const MIN_DETOUR = 1.1;
// Parts whose ends meet are a loop (turnaround/circulator), not a shortcut.
const LOOP_CLOSE = 5;
const STEP = 10;

function tilePoint(p, z, extent, tx, ty) {
  const n = 2 ** z;
  const lon = ((tx + p.x / extent) / n) * 360 - 180;
  const lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (ty + p.y / extent)) / n))) * 180) / Math.PI;
  return [lon, lat];
}

function tileOf([lon, lat], z) {
  const n = 2 ** z;
  const rad = (lat * Math.PI) / 180;
  return [
    Math.floor(((lon + 180) / 360) * n),
    Math.floor(((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n),
  ];
}

/** A road source over the committed basemap pack, decoding z14 tiles as needed. */
export function packRoads(pack, maxZoom = MAX_ZOOM) {
  const tiles = new Map();
  for (const [key, bytes] of pack.tiles()) {
    if (key.startsWith(`${maxZoom}/`)) tiles.set(key, bytes);
  }
  const cache = new Map();
  const tileSegments = (key) => {
    if (cache.has(key)) return cache.get(key);
    const bytes = tiles.get(key);
    const out = [];
    if (bytes) {
      const [z, tx, ty] = key.split('/').map(Number);
      const tile = new VectorTile(new PbfReader(bytes));
      const layer = tile.layers.transportation;
      if (layer) {
        for (let i = 0; i < layer.length; i++) {
          const f = layer.feature(i);
          if (!ROAD_CLASSES.has(f.properties.class) || f.properties.brunnel === 'tunnel') continue;
          for (const ring of f.loadGeometry()) {
            const pts = ring.map((p) => tilePoint(p, z, layer.extent, tx, ty));
            for (let k = 1; k < pts.length; k++) out.push({ a: pts[k - 1], b: pts[k], cls: f.properties.class });
          }
        }
      }
    }
    cache.set(key, out);
    return out;
  };
  return {
    near([west, south, east, north]) {
      const [tx0, ty0] = tileOf([west, north], maxZoom);
      const [tx1, ty1] = tileOf([east, south], maxZoom);
      const out = [];
      for (let tx = tx0; tx <= tx1; tx++) {
        for (let ty = ty0; ty <= ty1; ty++) out.push(...tileSegments(`${maxZoom}/${tx}/${ty}`));
      }
      return out;
    },
  };
}

/** A road source over a fixed list of lon/lat segments, for tests. */
export function listRoads(segments) {
  return { near: () => segments };
}

const asRoads = (roads) => (Array.isArray(roads) ? listRoads(roads) : typeof roads.near === 'function' ? roads : roads);

function boxOf(points, padX, padY) {
  let west = Infinity, south = Infinity, east = -Infinity, north = -Infinity;
  for (const [x, y] of points) {
    if (x < west) west = x;
    if (x > east) east = x;
    if (y < south) south = y;
    if (y > north) north = y;
  }
  return [west - padX, south - padY, east + padX, north + padY];
}

// Nearest road segments in projected metres, indexed in square cells.
function roadGrid(segs, cell = 100) {
  const cells = new Map();
  const key = (x, y) => `${x},${y}`;
  for (let i = 0; i < segs.length; i++) {
    const { a, b } = segs[i];
    const x0 = Math.floor(Math.min(a[0], b[0]) / cell), x1 = Math.floor(Math.max(a[0], b[0]) / cell);
    const y0 = Math.floor(Math.min(a[1], b[1]) / cell), y1 = Math.floor(Math.max(a[1], b[1]) / cell);
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
      const k = key(x, y);
      let list = cells.get(k);
      if (!list) cells.set(k, (list = []));
      list.push(i);
    }
  }
  return {
    nearest(p, reach = 160) {
      let best = null;
      const cx = Math.floor(p[0] / cell), cy = Math.floor(p[1] / cell);
      const r = Math.ceil(reach / cell);
      const seen = new Set();
      for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) {
        for (const i of cells.get(key(cx + dx, cy + dy)) ?? []) {
          if (seen.has(i)) continue;
          seen.add(i);
          const { a, b } = segs[i];
          const d = segmentDistance(p, a, b);
          if (!best || d < best.d) best = { d, i, seg: segs[i], q: closestOnSegment(p, a, b) };
        }
      }
      return best;
    },
  };
}

// The point on a polyline nearest p, and its distance.
function nearestOnPath(pts, p) {
  let best = Infinity;
  for (let i = 1; i < pts.length; i++) best = Math.min(best, segmentDistance(p, pts[i - 1], pts[i]));
  return best;
}

// The stretch of a polyline between two vertices, for stop distance checks.
function slicePath(pts, i, j) {
  return pts.slice(i, j + 1);
}

// Build the road graph around `segs` (projected metres), welding loose ends
// within WELD and splitting segments where another road meets their interior
// or an attachment point lies on them. Returns { path(fromSeg, fromPoint, toSeg, toPoint) }.
function buildGraph(segs, from, to) {
  // 1. Weld segment endpoints.
  const cell = WELD;
  const grid = new Map();
  const nodes = [];
  const key = (x, y) => `${x},${y}`;
  const nodeAt = (p) => {
    const cx = Math.floor(p[0] / cell), cy = Math.floor(p[1] / cell);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      for (const id of grid.get(key(cx + dx, cy + dy)) ?? []) {
        if (Math.hypot(nodes[id][0] - p[0], nodes[id][1] - p[1]) <= WELD) return id;
      }
    }
    const id = nodes.length;
    nodes.push(p);
    const k = key(cx, cy);
    let list = grid.get(k);
    if (!list) grid.set(k, (list = []));
    list.push(id);
    return id;
  };
  const segEnds = segs.map(({ a, b }) => [nodeAt(a), nodeAt(b)]);

  // Attach points become their own nodes (never welded to a nearby junction:
  // the route turns onto the road exactly where its old line met it).
  const fromId = nodes.length;
  nodes.push(from.point);
  const toId = nodes.length;
  nodes.push(to.point);

  // 2. Every graph node near a segment's interior splits that segment there.
  const nodeCell = 12;
  const nodeGrid = new Map();
  for (let id = 0; id < nodes.length; id++) {
    const [x, y] = nodes[id];
    const k = key(Math.floor(x / nodeCell), Math.floor(y / nodeCell));
    let list = nodeGrid.get(k);
    if (!list) nodeGrid.set(k, (list = []));
    list.push(id);
  }
  const splits = segs.map((_, i) => {
    const s = segs[i];
    const out = [{ t: 0, id: segEnds[i][0] }, { t: 1, id: segEnds[i][1] }];
    if (from.seg === i) out.push({ t: from.t, id: fromId });
    if (to.seg === i) out.push({ t: to.t, id: toId });
    const dx = s.b[0] - s.a[0], dy = s.b[1] - s.a[1];
    const len = Math.hypot(dx, dy) || 1e-9;
    if (len <= nodeCell) {
      // Short segment: check nodes near its midpoint cell only.
      const cx = Math.floor(((s.a[0] + s.b[0]) / 2) / nodeCell), cy = Math.floor(((s.a[1] + s.b[1]) / 2) / nodeCell);
      for (let ddx = -1; ddx <= 1; ddx++) for (let ddy = -1; ddy <= 1; ddy++) {
        for (const id of nodeGrid.get(key(cx + ddx, cy + ddy)) ?? []) {
          if (id === segEnds[i][0] || id === segEnds[i][1] || id === fromId || id === toId) continue;
          const t = ((nodes[id][0] - s.a[0]) * dx + (nodes[id][1] - s.a[1]) * dy) / (len * len);
          if (t <= 1e-6 || t >= 1 - 1e-6) continue;
          const q = [s.a[0] + t * dx, s.a[1] + t * dy];
          if (Math.hypot(nodes[id][0] - q[0], nodes[id][1] - q[1]) <= WELD) out.push({ t, id });
        }
      }
    } else {
      const steps = Math.ceil(len / (nodeCell / 2));
      const seen = new Set();
      for (let k = 0; k <= steps; k++) {
        const f = k / steps;
        const px = s.a[0] + dx * f, py = s.a[1] + dy * f;
        const cx = Math.floor(px / nodeCell), cy = Math.floor(py / nodeCell);
        for (let ddx = -1; ddx <= 1; ddx++) for (let ddy = -1; ddy <= 1; ddy++) {
          for (const id of nodeGrid.get(key(cx + ddx, cy + ddy)) ?? []) {
            if (seen.has(id) || id === segEnds[i][0] || id === segEnds[i][1] || id === fromId || id === toId) continue;
            seen.add(id);
            const t = ((nodes[id][0] - s.a[0]) * dx + (nodes[id][1] - s.a[1]) * dy) / (len * len);
            if (t <= 1e-6 || t >= 1 - 1e-6) continue;
            const q = [s.a[0] + t * dx, s.a[1] + t * dy];
            if (Math.hypot(nodes[id][0] - q[0], nodes[id][1] - q[1]) <= WELD) out.push({ t, id });
          }
        }
      }
    }
    return out;
  });

  // 3. Adjacency, edges between consecutive splits, skipping duplicates.
  const adj = nodes.map(() => []);
  for (let i = 0; i < segs.length; i++) {
    const pts = splits[i].sort((a, b) => a.t - b.t);
    const kept = [];
    for (const p of pts) {
      if (!kept.length || p.id !== kept.at(-1).id) kept.push(p);
    }
    for (let k = 1; k < kept.length; k++) {
      const a = kept[k - 1].id, b = kept[k].id;
      if (a === b) continue;
      const w = Math.hypot(nodes[a][0] - nodes[b][0], nodes[a][1] - nodes[b][1]);
      adj[a].push([b, w]);
      adj[b].push([a, w]);
    }
  }

  return {
    nodes,
    path(f, t) {
      const start = f === 'from' ? fromId : toId;
      const end = f === 'from' ? toId : fromId;
      const dist = new Array(nodes.length).fill(Infinity);
      const prev = new Array(nodes.length).fill(-1);
      dist[start] = 0;
      const pq = [[0, start]];
      while (pq.length) {
        // Small local graphs: a linear scan beats a heap's overhead.
        let at = 0;
        for (let k = 1; k < pq.length; k++) if (pq[k][0] < pq[at][0]) at = k;
        const [dd, u] = pq.splice(at, 1)[0];
        if (dd > dist[u]) continue;
        if (u === end) break;
        for (const [v, w] of adj[u]) {
          const nd = dd + w;
          if (nd < dist[v]) {
            dist[v] = nd;
            prev[v] = u;
            pq.push([nd, v]);
          }
        }
      }
      if (dist[end] === Infinity) return null;
      const out = [];
      for (let u = end; u >= 0; u = prev[u]) {
        out.push(nodes[u]);
        if (u === start) break;
      }
      return { dist: dist[end], points: out.reverse() };
    },
  };
}

/**
 * `features` are the route features as built (before part-time snapping and
 * streets). Returns the same features, with bus geometry that took a bounded
 * shortcut away from drivable roads moved onto the road path between its
 * entry and exit points. Only geometry changes; every property stays.
 *
 * @param {Array} features route GeoJSON features
 * @param {{roads: any, stops?: Array, precision?: number, changes?: Array}} opts
 *   roads: `packRoads(pack)` or `listRoads(segments)` or an array of
 *   `{a:[lon,lat], b:[lon,lat]}` segments; stops: stop features or lon/lat points.
 */
export function matchRoads(features, { roads, stops = [], places = [], precision = 5, changes = [], onRoad = ON_ROAD, offRoad = OFF_ROAD } = {}) {
  const source = asRoads(roads);
  const stopCoords = stops.map((s) => (Array.isArray(s) ? s : s?.geometry?.coordinates)).filter((c) => Array.isArray(c) && c.length >= 2);
  const placeCoords = places.flatMap((s) => {
    if (Array.isArray(s)) return [s];
    const g = s?.geometry;
    if (!g) return [];
    if (g.type === 'Point') return [g.coordinates];
    const ring = g.type === 'Polygon' ? g.coordinates[0] : g.type === 'MultiPolygon' ? g.coordinates[0]?.[0] : g.type === 'LineString' ? g.coordinates : null;
    if (!ring?.length) return [];
    const cx = ring.reduce((a, c) => a + c[0], 0) / ring.length;
    const cy = ring.reduce((a, c) => a + c[1], 0) / ring.length;
    return [[cx, cy], ...ring];
  }).filter((c) => Array.isArray(c) && c.length >= 2);
  const out = [];

  for (let featureIndex = 0; featureIndex < features.length; featureIndex++) {
    const feature = features[featureIndex];
    if (feature.properties?.mode !== 'bus') {
      out.push(feature);
      continue;
    }
    const parts = partsOf(feature.geometry);
    if (!parts.some((part) => part.length >= 2)) {
      out.push(feature);
      continue;
    }
    let changed = false;
    const nextParts = parts.map((part, partIndex) => {
      if (part.length < 2) return part;
      const { project, unproject } = projection(part[0], precision);
      const pts = part.map(project);
      const placePts = placeCoords.map(project);
      if (Math.hypot(pts[0][0] - pts.at(-1)[0], pts[0][1] - pts.at(-1)[1]) <= LOOP_CLOSE) return part;
      const lonPad = 250 / (111320 * Math.cos((part[0][1] * Math.PI) / 180));
      const latPad = 250 / 110540;
      const nearBox = boxOf(part, lonPad, latPad);
      const rawSegs = source.near(nearBox);
      const segs = rawSegs.map((s) => ({ a: project(s.a), b: project(s.b), cls: s.cls }));
      if (!segs.length) return part;
      const grid = roadGrid(segs);

      // Distance from every original vertex and every ~10 m sample to a road.
      const vd = pts.map((p) => grid.nearest(p)?.d ?? Infinity);
      const samples = [];
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        samples.push({ p, vertex: i, d: vd[i] });
        if (i === pts.length - 1) break;
        const q = pts[i + 1];
        const segLen = Math.hypot(q[0] - p[0], q[1] - p[1]);
        const n = Math.ceil(segLen / STEP);
        for (let k = 1; k < n; k++) {
          const r = [p[0] + ((q[0] - p[0]) * k) / n, p[1] + ((q[1] - p[1]) * k) / n];
          samples.push({ p: r, vertex: i, d: grid.nearest(r)?.d ?? Infinity });
        }
      }

      // Find off-road runs in the samples: bounded by on-road points, far enough off.
      const cuts = [];
      let i = 0;
      while (i < samples.length) {
        if (samples[i].d <= onRoad) {
          i++;
          continue;
        }
        let j = i;
        let worst = samples[i].d;
        while (j + 1 < samples.length && samples[j + 1].d > onRoad) {
          j++;
          if (samples[j].d > worst) worst = samples[j].d;
        }
        if (worst > offRoad) {
          // The original vertices just outside this off-road run.
          const a0 = samples[i].vertex;
          const b0 = samples[Math.min(j + 1, samples.length - 1)].vertex;
          let a = a0;
          while (a >= 0 && vd[a] > onRoad) a--;
          let b = Math.min(b0, pts.length - 1);
          while (b < pts.length && vd[b] > onRoad) b++;
          if (a >= 0 && b < pts.length && a < b) {
            // A route's own vertex must be off the road; a long straight
            // segment across a bend the basemap curves is not a shortcut
            // the route's own shape takes.
            let vertexOff = 0;
            for (let k = a; k <= b; k++) vertexOff = Math.max(vertexOff, vd[k]);
            if (vertexOff <= offRoad) {
              i = j + 1;
              continue;
            }
            const oldLen = length(pts.slice(a, b + 1));
            if (oldLen >= MIN_OFF_LENGTH) cuts.push({ i: a, j: b, worst, vertexOff });
          }
        }
        i = j + 1;
      }
      if (!cuts.length) return part;

      // Merge runs that share or overlap a boundary vertex.
      cuts.sort((u, v) => u.i - v.i);
      const merged = [];
      for (const cut of cuts) {
        const last = merged.at(-1);
        if (last && cut.i <= last.j) {
          last.j = Math.max(last.j, cut.j);
          last.worst = Math.max(last.worst, cut.worst);
        } else merged.push({ ...cut });
      }

      const cutsWithPath = [];
      for (const cut of merged) {
        const { i: a, j: b, worst } = cut;
        const startSnap = grid.nearest(pts[a]);
        const endSnap = grid.nearest(pts[b]);
        if (!startSnap || !endSnap || startSnap.d > JOIN_ROAD || endSnap.d > JOIN_ROAD) continue;
        const origSlice = slicePath(pts, a, b);
        const oldLen = length(origSlice);
        // Roads around the excursion, with room for the path between its ends.
        const lonPadR = REACH / (111320 * Math.cos((part[0][1] * Math.PI) / 180));
        const latPadR = REACH / 110540;
        const localRaw = source.near(boxOf(part.slice(a, b + 1), lonPadR, latPadR));
        const localSegs = localRaw.map((s) => ({ a: project(s.a), b: project(s.b), cls: s.cls }));
        if (!localSegs.length) continue;
        const localGrid = roadGrid(localSegs);
        const startNear = localGrid.nearest(pts[a]);
        const endNear = localGrid.nearest(pts[b]);
        if (!startNear || !endNear || startNear.d > JOIN_ROAD || endNear.d > JOIN_ROAD) continue;
        const tOf = (snap) => {
          const { a: sa, b: sb } = snap.seg;
          const dx = sb[0] - sa[0], dy = sb[1] - sa[1];
          const l2 = dx * dx + dy * dy;
          return l2 ? Math.max(0, Math.min(1, ((snap.q[0] - sa[0]) * dx + (snap.q[1] - sa[1]) * dy) / l2)) : 0;
        };
        const graph = buildGraph(
          localSegs,
          { seg: startNear.i, point: startNear.q, t: tOf(startNear) },
          { seg: endNear.i, point: endNear.q, t: tOf(endNear) },
        );
        const path = graph.path('from');
        if (!path) continue;
        // A road path far longer than the old line is a detour, not the same trip.
        if (path.dist > PATH_MAX && path.dist > oldLen * 2.5 + 100) continue;
        // A parallel road of about the same length as the line is a carriageway
        // offset, not a shortcut across a block or park.
        if (path.dist < oldLen * MIN_DETOUR) continue;

        // Replacement in projected metres: the road path from its first snap to
        // its last. The cut's own end vertices are removed too, so a vertex a
        // few metres off the road does not leave a spur back to the old line
        // before the next segment (169L's short crossing to the west side).
        // When the cut reaches the end of a part, that exact end point stays so
        // the next part still meets it.
        const roadPts = path.points.slice();
        const repl = [
          ...(a === 0 ? [pts[0]] : []),
          ...roadPts,
          ...(b === pts.length - 1 ? [pts[b]] : []),
        ];
        const simple = simplify(dedupe(repl), 0.5);

        // Keep an excursion that serves a station or terminal area (a loop or
        // approach the street map does not draw).
        if (placePts.length) {
          let servesPlace = false;
          for (const p of origSlice) {
            for (const q of placePts) {
              if (Math.hypot(p[0] - q[0], p[1] - q[1]) <= PLACE_NEAR) { servesPlace = true; break; }
            }
            if (servesPlace) break;
          }
          if (servesPlace) continue;
        }
        // Keep a stop the old line served if the new line leaves it much farther away.
        // Two or more stops clustered around the excursion mark a transfer center
        // loop or facility drive the map does not draw: keep the loop.
        let losesStop = false;
        let stopsHere = 0;
        for (const stop of stopCoords) {
          const sp = project(stop);
          const oldD = nearestOnPath(origSlice, sp);
          if (oldD > STOP_NEAR) continue;
          stopsHere += 1;
          const newD = nearestOnPath(repl, sp);
          if (newD > oldD + STOP_WORSE) {
            losesStop = true;
            break;
          }
        }
        if (stopsHere >= 2 || losesStop) continue;

        const interior = simple.map(unproject);
        cutsWithPath.push({
          a, b, interior, worst, oldLen, roadLen: path.dist,
          vertexOff: cut.vertexOff, startOff: startNear.d, endOff: endNear.d,
        });
      }
      if (!cutsWithPath.length) return part;

      // Splice cuts in from the end so earlier indices stay valid.
      let line = part.slice();
      for (const cut of cutsWithPath.sort((u, v) => v.a - u.a || v.b - u.b)) {
        line = [...line.slice(0, cut.a), ...cut.interior, ...line.slice(cut.b + 1)];
        changes.push({
          feature: featureIndex,
          route: feature.properties.route,
          part: partIndex,
          i: cut.a,
          j: cut.b,
          off: Math.round(cut.worst * 10) / 10,
          vertexOff: Math.round(cut.vertexOff * 10) / 10,
          startOff: Math.round(cut.startOff * 10) / 10,
          endOff: Math.round(cut.endOff * 10) / 10,
          from: part[cut.a],
          to: part[cut.b],
          oldLength: Math.round(cut.oldLen),
          roadLength: Math.round(cut.roadLen),
        });
        changed = true;
      }
      return dedupe(line);
    });
    if (!changed) {
      out.push(feature);
      continue;
    }
    out.push({
      ...feature,
      geometry: nextParts.length === 1 ? { type: 'LineString', coordinates: nextParts[0] } : { type: 'MultiLineString', coordinates: nextParts },
    });
  }
  return out;
}
