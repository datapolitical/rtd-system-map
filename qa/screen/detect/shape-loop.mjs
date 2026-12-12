// shape-loop (fault 16): the drawn lines close a small loop, or one route's drawn line crosses
// itself, where the streets or track its routes really use do not.
//
// Per half-screen window (with a border): the drawn bus and rail lines are stamped into a raster at one
// pixel per screen pixel, as wide as they are drawn; the background that cannot be reached from the
// edge is a closed shape (a loop, a crossing line's enclosure). The real lines of the routes drawn in
// that window are stamped the same way. A small drawn shape with no real shape of about its size and place
// is a loop that is not there. Faces larger than `maxAreaPx2` are blocks, not loops.
import { windowsFor } from '../lib/shape-finding.mjs';
import { widthPx } from '../lib/shape-allow.mjs';
import { grade, relFinding } from '../lib/relation-common.mjs';

function stamp(img, R, x0, y0, k, ax, ay, bx, by, r) {
  const [x1, y1, x2, y2] = [(ax - x0) * k, (ay - y0) * k, (bx - x0) * k, (by - y0) * k];
  const n = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1) * 2));
  for (let i = 0; i <= n; i++) {
    const cx = Math.round(x1 + ((x2 - x1) * i) / n), cy = Math.round(y1 + ((y2 - y1) * i) / n);
    for (let dy = -r; dy <= r; dy++) {
      const y = cy + dy;
      if (y < 0 || y >= R) continue;
      for (let dx = -r; dx <= r; dx++) { const x = cx + dx; if (x >= 0 && x < R) img[y * R + x] = 1; }
    }
  }
}

/** Enclosed background components of a raster: [{area, cx, cy}] (pixels), the border-reachable background excluded. */
function faces(img, R) {
  const seen = new Uint8Array(R * R);
  const stack = new Int32Array(R * R);
  const flood = (start, f) => {
    let sp = 0, area = 0, sx = 0, sy = 0, x0 = R, x1 = 0, y0 = R, y1 = 0;
    stack[sp++] = start; seen[start] = 1;
    while (sp) {
      const p = stack[--sp];
      const x = p % R, y = (p / R) | 0;
      area++; sx += x; sy += y;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (x > 0 && !img[p - 1] && !seen[p - 1]) { seen[p - 1] = 1; stack[sp++] = p - 1; }
      if (x < R - 1 && !img[p + 1] && !seen[p + 1]) { seen[p + 1] = 1; stack[sp++] = p + 1; }
      if (y > 0 && !img[p - R] && !seen[p - R]) { seen[p - R] = 1; stack[sp++] = p - R; }
      if (y < R - 1 && !img[p + R] && !seen[p + R]) { seen[p + R] = 1; stack[sp++] = p + R; }
    }
    if (f) f.push({ area, cx: sx / area, cy: sy / area, w: x1 - x0 + 1, h: y1 - y0 + 1 });
  };
  for (let i = 0; i < R; i++) for (const p of [i, (R - 1) * R + i, i * R, i * R + R - 1]) if (!img[p] && !seen[p]) flood(p, null);
  const out = [];
  for (let p = 0; p < R * R; p++) if (!img[p] && !seen[p]) flood(p, out);
  return out;
}

export function detectLoop(ctx, truth) {
  const { loop: cfg } = ctx.cfg.relation;
  const at = windowsFor(ctx);
  const cells = new Set();
  for (const l of ctx.lines) for (const s of l.samples) for (const [i, j] of at.holding(s.x, s.y)) cells.add(`${i},${j}`);
  const R = Math.round(ctx.cfg.windowPx + 2 * cfg.padPx);
  const k = 1 / ctx.m; // px per metre
  const found = new Map();
  let judged = 0;
  for (const key of cells) {
    const [i, j] = key.split(',').map(Number);
    const [cx, cy] = at.centre([i, j]);
    const half = ((ctx.cfg.windowPx / 2 + cfg.padPx) * ctx.m);
    const [x0, y0] = [cx - half, cy - half]; // raster origin (px 0,0 = top-left in metres' x, y up: rows count from y0, fine for faces)
    const drawn = new Uint8Array(R * R), real = new Uint8Array(R * R);
    const routes = new Set();
    let any = false;
    ctx.index.inBox(x0, y0, x0 + 2 * half, y0 + 2 * half, (s) => {
      any = true;
      for (const r of s.tag.routes) routes.add(r);
      stamp(drawn, R, x0, y0, k, s.ax, s.ay, s.bx, s.by, Math.max(1, Math.round(Math.max(widthPx(ctx, s.tag), cfg.minBrushPx) / 2)));
    });
    if (!any) continue;
    judged++;
    const df = faces(drawn, R).filter((f) => f.area >= cfg.minAreaPx2 && f.area <= cfg.maxAreaPx2);
    if (!df.length) continue;
    truth.index.inBox(x0, y0, x0 + 2 * half, y0 + 2 * half, (s) => {
      if (routes.has(s.tag.route)) stamp(real, R, x0, y0, k, s.ax, s.ay, s.bx, s.by, Math.max(1, Math.round(cfg.realBrushPx / 2)));
    });
    const rf = faces(real, R);
    const core = ctx.cfg.windowPx / 2;
    for (const f of df) {
      if (Math.abs(f.cx - R / 2) > core || Math.abs(f.cy - R / 2) > core) continue; // inside the window proper: its own, not the border's
      const supported = rf.some((g) => g.area / f.area <= cfg.sizeRatio && f.area / g.area <= cfg.sizeRatio && Math.hypot(g.cx - f.cx, g.cy - f.cy) <= Math.max(6, Math.sqrt(f.area)));
      if (supported) continue;
      if (Math.min(f.w, f.h) < cfg.minWidthPx) continue; // a sliver between two lines drawn side by side is not a loop
      if (Math.max(f.w, f.h) / Math.min(f.w, f.h) > cfg.maxAspect) continue; // a long thin strip is not a loop
      const diam = 2 * Math.sqrt(f.area / Math.PI);
      const sev = grade(ctx.cfg, 'shape-loop', diam);
      if (!sev) continue;
      const p = [x0 + f.cx * ctx.m, y0 + f.cy * ctx.m];
      const dk = `${Math.round(p[0] / (6 * ctx.m))},${Math.round(p[1] / (6 * ctx.m))}`;
      if (found.has(dk)) continue;
      found.set(dk, relFinding({
        kind: 'shape-loop', ctx, centre: p, padPx: 60, severity: sev,
        text: `The drawn lines close a small loop about ${Math.round(diam)} px across; the streets or track those routes really use do not.`,
        measure: { diameterPx: +diam.toFixed(1), areaPx2: f.area, boxPx: [f.w, f.h], routes: [...routes].slice(0, 6) },
        threshold: ctx.cfg.relation.grade['shape-loop'],
      }));
    }
  }
  return { findings: [...found.values()], judged };
}
