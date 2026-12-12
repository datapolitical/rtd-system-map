// The pair picture for a window: left, the drawing's lines; right, the streets the routes
// really use, at the same scale. Lines are coloured by how often the bus comes (the same
// four classes on both sides), rail is dark. Drawn with @napi-rs/canvas, no browser.
import { createCanvas } from '@napi-rs/canvas';

const INK = (hw) => (hw == null ? '#9a9a9a' : hw <= 10 ? '#1f3fbf' : hw <= 15 ? '#3f7de0' : hw <= 30 ? '#8fb6ec' : '#b9b9b9');
const hwOf = (l) => l.hw ?? (l.cls && /^c(\d+)/.test(l.cls) ? +l.cls.slice(1) : null);

/** Draw `box` ([x0,y0,x1,y1] metres) of a drawing and of the truth side by side. Returns a canvas. */
export function pairPicture({ ctx, truth, box, panel = 300, title = '', only = null, right = null, rightLabel = null, rings = [], realMarks = false }) {
  const [x0, y0, x1, y1] = box;
  const k = panel / (x1 - x0);
  const W = panel * 2 + 30, H = panel + 34;
  const cv = createCanvas(W, H);
  const g = cv.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#222';
  g.font = '12px sans-serif';
  g.fillText(title, 8, 14);
  g.fillText('drawn', 8, 28);
  g.fillText(rightLabel ?? (right ? 'the other drawing' : 'streets the routes really use'), panel + 38, 28);
  const to = (ox) => ([x, y]) => [ox + (x - x0) * k, 34 + (y1 - y) * k];
  // The place in question, ringed on both sides (red ring), and, if asked, the real station marks on the right (blue).
  const ring = (ox) => {
    g.save();
    g.beginPath(); g.rect(ox, 34, panel, panel); g.clip();
    g.strokeStyle = '#e0201b'; g.lineWidth = 2;
    for (const p of rings) { const [a, b] = to(ox)(p); g.beginPath(); g.arc(a, b, 11, 0, 7); g.stroke(); }
    if (realMarks && ox > 0) {
      g.fillStyle = '#1d4fd8';
      for (const m of truth.marks) if (m.kind === 'station') { const [a, b] = to(ox)(m.p); if (a > ox && a < ox + panel && b > 34 && b < 34 + panel) { g.beginPath(); g.arc(a, b, 3, 0, 7); g.fill(); } }
    }
    g.restore();
  };
  const stroke = (pts, f, color, w) => {
    g.strokeStyle = color; g.lineWidth = w; g.lineCap = 'round'; g.lineJoin = 'round';
    g.beginPath();
    pts.forEach((p, i) => { const [a, b] = f(p); i ? g.lineTo(a, b) : g.moveTo(a, b); });
    g.stroke();
  };
  for (const [ox, clip] of [[0, true], [panel + 30, true]]) {
    g.save();
    g.beginPath(); g.rect(ox, 34, panel, panel); g.clip();
    g.fillStyle = '#f6f6f2'; g.fillRect(ox, 34, panel, panel);
    g.restore();
  }
  g.save();
  g.beginPath(); g.rect(0, 34, panel, panel); g.clip();
  const drawn = [...ctx.lines].sort((a, b) => (a.kind === 'rail') - (b.kind === 'rail'));
  for (const l of drawn) {
    if (only && !l.routes.some((r) => only.has(r))) continue;
    if (l.pts.every(([x, y]) => x < x0 - 50 || x > x1 + 50 || y < y0 - 50 || y > y1 + 50)) continue;
    stroke(l.pts, to(0), l.kind === 'rail' ? '#111' : INK(hwOf(l)), l.kind === 'rail' ? 3 : 2);
  }
  g.fillStyle = '#d33';
  for (const m of ctx.marks) { const [a, b] = to(0)(m.p); if (a > 0 && a < panel && b > 34) { g.beginPath(); g.arc(a, b, 2.5, 0, 7); g.fill(); } }
  g.restore();
  g.save();
  g.beginPath(); g.rect(panel + 30, 34, panel, panel); g.clip();
  if (right) {
    for (const l of [...right.lines].sort((a, b) => (a.kind === 'rail') - (b.kind === 'rail'))) {
      if (l.pts.every(([x, y]) => x < x0 - 50 || x > x1 + 50 || y < y0 - 50 || y > y1 + 50)) continue;
      stroke(l.pts, to(panel + 30), l.kind === 'rail' ? '#111' : INK(hwOf(l)), l.kind === 'rail' ? 3 : 2);
    }
    g.restore();
    ring(0); ring(panel + 30);
    g.strokeStyle = '#888'; g.lineWidth = 1;
    g.strokeRect(0.5, 34.5, panel - 1, panel - 1);
    g.strokeRect(panel + 30.5, 34.5, panel - 1, panel - 1);
    return cv;
  }
  const real = [];
  truth.index.inBox(x0 - 50, y0 - 50, x1 + 50, y1 + 50, (s) => real.push(s));
  real.sort((a, b) => (a.tag.mode === 'rail') - (b.tag.mode === 'rail'));
  for (const s of real) {
    if (only && !only.has(s.tag.route) && s.tag.mode !== 'rail') continue;
    stroke([[s.ax, s.ay], [s.bx, s.by]], to(panel + 30), s.tag.mode === 'rail' ? '#111' : INK(s.tag.wk), s.tag.mode === 'rail' ? 3 : 2);
  }
  g.restore();
  ring(0); ring(panel + 30);
  g.strokeStyle = '#888'; g.lineWidth = 1;
  g.strokeRect(0.5, 34.5, panel - 1, panel - 1);
  g.strokeRect(panel + 30.5, 34.5, panel - 1, panel - 1);
  return cv;
}

/** Stack pair pictures into one sheet (a JPEG buffer of reasonable size), `cols` pairs across. */
export function sheetOf(canvases, quality = 72, cols = 1) {
  const cw = Math.max(...canvases.map((c) => c.width)), ch = Math.max(...canvases.map((c) => c.height));
  const rows = Math.ceil(canvases.length / cols);
  if (cols > 1) {
    const cv = createCanvas(cw * cols, ch * rows);
    const g = cv.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height);
    canvases.forEach((c, i) => g.drawImage(c, (i % cols) * cw, Math.floor(i / cols) * ch));
    return cv.toBuffer('image/jpeg', quality);
  }
  const w = cw;
  const h = canvases.reduce((a, c) => a + c.height, 0);
  const cv = createCanvas(w, h);
  const g = cv.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
  let y = 0;
  for (const c of canvases) { g.drawImage(c, 0, y); y += c.height; }
  return cv.toBuffer('image/jpeg', quality);
}
