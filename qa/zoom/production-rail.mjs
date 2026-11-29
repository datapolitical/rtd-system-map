// Geometry of production rail before tile clipping and MapLibre rasterization.
// A drawing's coordinates are the shared track; MapLibre offsets each feature
// by its slot times the continuously interpolated pitch.
import { DRAWINGS, SHEETS, drawingAt } from '../../public/js/sheets/style.js';
import { length, offset, resample, SIZES } from '../../scripts/lib/sheets.mjs';
import { toWorld, toLonLat } from '../drawn/mercator.mjs';
import { sharedStretches } from '../../scripts/lib/widezoom.mjs';

function curve(table, zoom) {
  const hi = SHEETS.findIndex((s) => s.zoom >= zoom);
  if (hi <= 0) return table[SHEETS[0].id];
  if (hi < 0) return table[SHEETS.at(-1).id];
  const a = SHEETS[hi - 1], b = SHEETS[hi];
  return table[a.id] + (table[b.id] - table[a.id]) * (zoom - a.zoom) / (b.zoom - a.zoom);
}

export function railInk(zoom) {
  const width = curve(SIZES.rail, zoom);
  const gap = curve(SIZES.gap, zoom);
  return { width, gap, pitch: width + gap };
}

export function productionRail(features, zoom) {
  const { width, pitch } = railInk(zoom);
  return features.flatMap((feature, index) => {
    if (feature.properties?.kind !== 'rail') return [];
    const { route, slot } = feature.properties;
    if (feature.geometry?.type !== 'LineString' || !Number.isFinite(slot) || !route) {
      throw new Error(`Invalid production rail feature ${index}`);
    }
    const points = feature.geometry.coordinates.map((p) => toWorld(p, zoom));
    if (points.length < 2 || points.some((p) => !p.every(Number.isFinite))) throw new Error(`Invalid production rail path ${index}`);
    return [{ id: `rail:${route}:${index}`, kind: 'rail', route, slot, width,
      path: offset(points, slot * pitch).map((p) => toLonLat(p, zoom)) }];
  });
}

export function productionDrawing(zoom) {
  if (!Number.isFinite(zoom) || zoom < DRAWINGS[0].zoom || zoom > DRAWINGS.at(-1).zoom) throw new Error(`Zoom outside production range: ${zoom}`);
  return drawingAt(zoom);
}

// Recover the consecutive runs emitted by railDrawing. Piece endpoints are
// repeated at slot transitions; a new route or a discontinuity starts a run.
// Coordinates are sampled in the drawing's own pixels, as sharedPairs expects.
export function productionTracks(features, zoom) {
  const tracks = [];
  const runs = new Map();
  let track;
  for (const feature of features) {
    if (feature.properties?.kind !== 'rail') continue;
    const { route, slot } = feature.properties;
    const coords = feature.geometry?.coordinates;
    if (!route || !Number.isFinite(slot) || feature.geometry?.type !== 'LineString' || coords?.length < 2) {
      throw new Error('Invalid production rail piece');
    }
    const start = coords[0];
    const last = track?.coordinates.at(-1);
    if (!track || track.route !== route || !last || start[0] !== last[0] || start[1] !== last[1]) {
      const run = runs.get(route) ?? 0;
      runs.set(route, run + 1);
      track = { route, run, coordinates: [], pieces: [] };
      tracks.push(track);
    }
    track.coordinates.push(...coords.slice(track.coordinates.length ? 1 : 0));
    track.pieces.push(feature);
  }
  return tracks.map(({ coordinates, ...track }) => {
    const center = resample(coordinates.map((p) => toWorld(p, zoom)), 1);
    let end = 0;
    const boundaries = track.pieces.map((piece) => {
      end += length(piece.geometry.coordinates.map((p) => toWorld(p, zoom)));
      return { end, slot: piece.properties.slot };
    });
    let piece = 0;
    const slots = center.map((_, i) => {
      while (piece < boundaries.length - 1 && i >= boundaries[piece].end) piece++;
      return boundaries[piece].slot;
    });
    return { ...track, center, slots };
  });
}

// Align a shared stretch with the second run in reference pixels. Samples are
// approximately one pixel apart. A heading check rejects crossings; the
// returned indices preserve direction so callers can trim both runs together.
export function alignTrackStretch(a, b, { from, to }, tolerance = 1.5) {
  const cell = 4;
  const grid = new Map();
  const key = (x, y) => `${x},${y}`;
  for (let i = 0; i < b.length; i++) {
    const [x, y] = b[i];
    const k = key(Math.floor(x / cell), Math.floor(y / cell));
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(i);
  }
  const heading = (path, i) => {
    const p = path[Math.max(0, i - 1)], q = path[Math.min(path.length - 1, i + 1)];
    const dx = q[0] - p[0], dy = q[1] - p[1], length = Math.hypot(dx, dy);
    return length ? [dx / length, dy / length] : [0, 0];
  };
  const matches = [];
  for (let i = from; i < to; i++) {
    const p = a[i], h = heading(a, i);
    const cx = Math.floor(p[0] / cell), cy = Math.floor(p[1] / cell);
    let best = null;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      for (const j of grid.get(key(cx + dx, cy + dy)) ?? []) {
        const q = b[j], g = heading(b, j);
        const dot = h[0] * g[0] + h[1] * g[1];
        const distance = Math.hypot(p[0] - q[0], p[1] - q[1]);
        if (Math.abs(dot) < 0.9 || distance > tolerance || (best && best.distance <= distance)) continue;
        best = { a: i, b: j, distance, direction: Math.sign(dot) };
      }
    }
    if (best) matches.push(best);
  }
  return matches;
}

// Keep contiguous, direction-consistent portions of a candidate whose slots
// are no more than one and a half apart. The threshold excludes the next line
// over in a wider pack while retaining tapered slots for measurement. This is
// a candidate selector, not proof that a junction is a shared pack.
export function adjacentTrackMatches(a, b, matches, minimumSamples = 20) {
  const spans = [];
  let span = [];
  const finish = () => {
    if (span.length >= minimumSamples) spans.push(span);
    span = [];
  };
  for (const match of matches) {
    const delta = Math.abs(a.slots[match.a] - match.direction * b.slots[match.b]);
    const previous = span.at(-1);
    if (delta > 1.5 || (previous && (match.a !== previous.a + 1 || match.direction !== previous.direction
      || (match.b - previous.b) * match.direction < 0 || Math.abs(match.b - previous.b) > 3))) finish();
    if (delta <= 1.5) span.push({ ...match, slotDelta: delta });
  }
  finish();
  return spans;
}

// Clip a reconstructed track by distance in its drawing's pixel coordinates,
// after applying each emitted piece's actual slot at the requested zoom.
// Offsetting the whole piece before clipping preserves its join geometry.
export function renderedTrackRange(track, from, to, referenceZoom, zoom) {
  const pitch = railInk(zoom).pitch;
  const out = [];
  let along = 0;
  for (const piece of track.pieces) {
    const reference = piece.geometry.coordinates.map((p) => toWorld(p, referenceZoom));
    const rendered = offset(piece.geometry.coordinates.map((p) => toWorld(p, zoom)), piece.properties.slot * pitch);
    for (let i = 1; i < reference.length; i++) {
      const a = reference[i - 1], b = reference[i];
      const segment = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (!segment) continue;
      const start = Math.max(0, (from - along) / segment);
      const end = Math.min(1, (to - along) / segment);
      if (start <= end && end >= 0 && start <= 1) {
        const point = (t) => rendered[i - 1].map((v, k) => v + (rendered[i][k] - v) * t);
        const p = point(start), q = point(end);
        if (!out.length || Math.hypot(out.at(-1)[0] - p[0], out.at(-1)[1] - p[1]) > 1e-7) out.push(p);
        out.push(q);
      }
      along += segment;
    }
  }
  return out.map((p) => toLonLat(p, zoom));
}

// Candidate packs, built once per drawing. Sampling thresholds here are
// diagnostic and must be validated against real junction and handover views.
export function productionPackCandidates(features, referenceZoom) {
  const tracks = productionTracks(features, referenceZoom);
  const packs = [];
  for (const stretch of sharedStretches({ tracks })) {
    const a = tracks.find((t) => t.route === stretch.a && t.run === stretch.runA);
    const b = tracks.find((t) => t.route === stretch.b && t.run === stretch.runB);
    const matches = alignTrackStretch(a.center, b.center, stretch);
    for (const span of adjacentTrackMatches(a, b, matches)) {
      const first = span[0], last = span.at(-1);
      packs.push({ a, b, ranges: [[first.a, last.a], [Math.min(first.b, last.b), Math.max(first.b, last.b)]] });
    }
  }
  return packs;
}

export function renderedPack(candidate, referenceZoom, zoom) {
  const { width, gap } = railInk(zoom);
  const paths = [candidate.a, candidate.b].map((track, i) => renderedTrackRange(track, ...candidate.ranges[i], referenceZoom, zoom));
  return { ids: [candidate.a.route, candidate.b.route], paths, widths: [width, width], minimum: gap };
}
