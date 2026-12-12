// The finding shape every shape check returns (the suite's shape; see qa/screen/README.md),
// and the thinning that keeps one finding per place when half-overlapping windows all fire.
import { Windows } from './shape-geo.mjs';

export const RULE = 'SHAPE';

/** A finding for the window with centre index `win` in `ctx`. `at` is the window grid (a Windows). */
export function makeFinding({ kind, ctx, at, win, severity, text, measure, threshold, evidence = {} }) {
  const [x, y] = at.centre(win);
  const [lon, lat] = ctx.proj.ll([x, y]);
  const target = `${lat.toFixed(5)},${lon.toFixed(5)}`;
  const drawing = String(evidence.drawingLabel ?? ctx.id);
  const key = `${kind}|${drawing}|${target}`;
  return {
    kind,
    rule: RULE,
    drawing,
    theme: null,
    target,
    key,
    severity: severity ?? ctx.cfg.severity?.[kind] ?? 'fault',
    text,
    measure,
    threshold,
    view: { zoom: Math.round(ctx.zoom * 100) / 100, lat: +lat.toFixed(5), lon: +lon.toFixed(5) },
    evidence: { ...evidence, win, box: [x - at.half, y - at.half, x + at.half, y + at.half] },
    crop: `pairs/${key.replace(/[|,]/g, '_')}.png`,
  };
}

/** Keep the worst finding of each neighbourhood: drop any whose window is within one step of a worse one. */
export function thin(findings, score) {
  const sorted = [...findings].sort((a, b) => score(b) - score(a));
  const kept = [];
  for (const f of sorted) {
    if (!kept.some((k) => Math.abs(k.evidence.win[0] - f.evidence.win[0]) <= 1 && Math.abs(k.evidence.win[1] - f.evidence.win[1]) <= 1)) kept.push(f);
  }
  return kept;
}

export const windowsFor = (ctx) => new Windows(ctx.cfg.windowPx * ctx.m);
/** A tolerance of `p` px, but never finer than the data's own noise. */
export const tol = (ctx, p) => Math.max(p * ctx.m, ctx.cfg.noiseM);
export const px = (ctx, metres) => metres / ctx.m;
