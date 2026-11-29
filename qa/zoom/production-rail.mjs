// Geometry of production rail before tile clipping and MapLibre rasterization.
// A drawing's coordinates are the shared track; MapLibre offsets each feature
// by its slot times the continuously interpolated pitch.
import { DRAWINGS, SHEETS, drawingAt } from '../../public/js/sheets/style.js';
import { offset, resample, SIZES } from '../../scripts/lib/sheets.mjs';
import { toWorld, toLonLat } from '../drawn/mercator.mjs';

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
  return tracks.map(({ coordinates, ...track }) => ({ ...track,
    center: resample(coordinates.map((p) => toWorld(p, zoom)), 1) }));
}
