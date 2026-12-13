// What the shape checks compare, as one object per drawing (pure; no files, no browser).
//
//   truth  where routes really run: RTD's route lines (public/data/routes.geojson) and, when
//          the feed is at hand, its shapes (shapes.txt). Built once.
//   drawn  one drawing's lines and marks, projected to metres.
//
// All inputs are GeoJSON-shaped (lon/lat); the made-up data in the tests uses the same shapes.
import { SegIndex, makeProj, mppAt, samplePath, axialOf } from './shape-geo.mjs';
import { SHAPE_CONFIG } from './shape-config.mjs';

const names = (s) => String(s ?? '').split(/[ ,]+/).filter(Boolean);
const linesOf = (g) => (g?.type === 'LineString' ? [g.coordinates] : g?.type === 'MultiLineString' ? g.coordinates : []);

/**
 * routes: [{route, mode: 'bus'|'rail', wk: headway minutes or null, lines: [[lon,lat]...]}]
 * marks:  [{id, kind: 'station'|'stop', p: [lon,lat], routes: [names]}]
 */
export function buildTruth({ routes, marks = [], lat0 }) {
  const proj = makeProj(lat0);
  const index = new SegIndex(100);
  const lines = [];
  for (const r of routes) for (const l of r.lines) {
    const pts = l.map(proj.xy);
    if (pts.length < 2) continue;
    const rec = { route: r.route, mode: r.mode, wk: r.wk ?? null, pts }; // one record per real line; the index tags its segments with it
    lines.push(rec);
    index.addLine(pts, rec);
  }
  const railIndex = new SegIndex(100);
  for (const l of lines) if (l.mode === 'rail') railIndex.addLine(l.pts, l);
  return { proj, lines, index, railIndex, marks: marks.map((m) => ({ ...m, p: proj.xy(m.p) })), routeSet: new Set(lines.map((l) => l.route)) };
}

/** A sheet-<id>.geojson as the checks see it: bus and rail lines, station and stop marks. */
export function buildDrawn({ id, features, proj, zoom, lat0, cfg = SHAPE_CONFIG }) {
  const m = mppAt(zoom, lat0);
  const lines = [];
  const marks = [];
  for (const f of features) {
    const p = f.properties ?? {};
    if (p.kind === 'bus' || p.kind === 'rail') {
      for (const l of linesOf(f.geometry)) {
        const pts = l.map(proj.xy);
        if (pts.length < 2) continue;
        lines.push({ kind: p.kind, routes: p.kind === 'rail' ? [p.route] : names(p.routes), cls: p.cls ?? null, hw: p.hw ?? null, color: p.color ?? null, slot: p.slot ?? null, pts });
      }
    } else if ((p.kind === 'station' || p.kind === 'stop') && f.geometry?.type === 'Point') {
      marks.push({ kind: p.kind, id: String(p.id), name: p.name ?? null, p: proj.xy(f.geometry.coordinates), routes: p.kind === 'station' ? names(p.lines) : names(p.routes), buses: names(p.buses) });
    }
  }
  const step = Math.max(cfg.samplePx * m, cfg.sampleMinM);
  const chord = cfg.chordPx * m;
  for (const l of lines) l.samples = samplePath(l.pts, step, chord);
  const index = new SegIndex(Math.max(20 * m, 20));
  for (const l of lines) index.addLine(l.pts, l);
  return { id, zoom, m, proj, cfg, step, chord, lines, marks, index };
}

export { names, linesOf, axialOf };
