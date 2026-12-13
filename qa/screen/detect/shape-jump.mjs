// shape-jump: at the zoom where one drawing hands over to the next, the same route's line
// sits more than a few px from where the next drawing has it. Both contexts are built at the
// hand-over zoom, so a pixel is the same size in both. A route the next drawing does not draw
// near here (farther than jump.capPx) was left out, which is allowed, so it is not counted; nor is a
// route the next drawing has on both sides of the line (one road becoming its two carriageways).
import { makeFinding, thin, windowsFor } from '../lib/shape-finding.mjs';

export function detectJump(lo, hi) {
  const { jump: cfg } = lo.cfg;
  const at = windowsFor(lo);
  const acc = new Map();
  for (const l of lo.lines) {
    for (const r of l.routes) {
      const pred = (t) => t.kind === l.kind && t.routes.includes(r);
      for (const s of l.samples) {
        const near = hi.index.nearest(s.x, s.y, cfg.capPx * lo.m, pred);
        if (!near || near.d <= cfg.px * lo.m) continue;
        // A road drawn as one line here and as its two carriageways in the next drawing (DESIGN.md,
        // "Readable geometry"): the next has this route on both sides of the line, so it did not move.
        let left = false, right = false;
        hi.index.query(s.x, s.y, cfg.capPx * lo.m, pred, (r, seg) => {
          const side = Math.cos(s.h) * (r.qy - s.y) - Math.sin(s.h) * (r.qx - s.x);
          if (Math.abs(side) > 1e-6) (side > 0 ? (left = true) : (right = true));
        });
        if (left && right) continue;
        const [i, j] = at.nearest(s.x, s.y);
        const k = `${i},${j}`;
        let w = acc.get(k);
        if (!w) acc.set(k, (w = { win: [i, j], len: 0, max: 0, routes: new Set() }));
        w.len += s.len;
        w.max = Math.max(w.max, near.d);
        w.routes.add(r);
      }
    }
  }
  const out = [];
  for (const w of acc.values()) {
    if (w.len < cfg.runPx * lo.m) continue;
    out.push(makeFinding({
      kind: 'shape-jump', ctx: lo, at, win: w.win,
      text: `At the hand-over from drawing ${lo.id} to ${hi.id}, ${w.routes.size} route${w.routes.size > 1 ? 's' : ''} jump up to ${(w.max / lo.m).toFixed(1)} px sideways.`,
      measure: { jumpPx: +(w.max / lo.m).toFixed(1), lengthPx: Math.round(w.len / lo.m), routes: w.routes.size },
      threshold: { px: cfg.px, capPx: cfg.capPx, runPx: cfg.runPx },
      evidence: { drawingLabel: `${lo.id}>${hi.id}`, from: lo.id, to: hi.id, routes: [...w.routes].slice(0, 12) },
    }));
  }
  return { findings: thin(out, (f) => f.measure.jumpPx), windows: [] };
}
