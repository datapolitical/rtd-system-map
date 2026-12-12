// Shared by the relation detectors: grading a measure with the two thresholds, and a finding with
// its own box and rings (the place in question, ringed on both sides of the pair picture).
import { makeFinding, windowsFor } from './shape-finding.mjs';

/** null (under accept), 'note' (to refuse), 'fault' (refuse or over); capped at a note if the kind failed its triage. */
export function grade(cfg, kind, value, g = cfg.relation.grade[kind]) {
  if (!(value >= g.accept)) return null;
  const sev = value >= g.refuse ? 'fault' : 'note';
  return sev === 'fault' && cfg.relation.triageNote[kind] ? 'note' : sev;
}

/**
 * A finding at `centre` (metres). `points` are the places to ring (metres); the box holds them all with
 * `padPx` of room, square, never smaller than the half window.
 */
export function relFinding({ kind, ctx, centre, points = [centre], padPx = 70, severity, text, measure, threshold, evidence = {} }) {
  const at = windowsFor(ctx);
  const win = at.nearest(centre[0], centre[1]);
  const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
  const [cx, cy] = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
  const half = Math.max((Math.max(...xs) - Math.min(...xs)) / 2, (Math.max(...ys) - Math.min(...ys)) / 2) + padPx * ctx.m;
  const f = makeFinding({ kind, ctx, at, win, severity, text, measure, threshold, evidence });
  const [lon, lat] = ctx.proj.ll([cx, cy]);
  f.target = `${lat.toFixed(5)},${lon.toFixed(5)}`;
  f.key = `${kind}|${f.drawing}|${f.target}|${evidence.rule ?? ''}`;
  f.crop = `pairs/${f.key.replace(/[|,]/g, '_')}.png`;
  f.view = { ...f.view, lat: +lat.toFixed(5), lon: +lon.toFixed(5) };
  f.evidence.box = [cx - half, cy - half, cx + half, cy + half];
  f.evidence.rings = points.map((p) => ctx.proj.ll(p).map((v) => +v.toFixed(6)));
  return f;
}
