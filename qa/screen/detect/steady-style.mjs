// qa/screen/detect/steady-style.mjs — the same line looks different from one drawing to the next, or from
// one theme to the other (fault 46, gap 5, DTD17: a highway changing colour across scales).
//
//   colour   one line (a rail line, a bus class), in one theme, painted a different colour at two drawings
//            in a row: CIEDE2000 of the colours composited over the land, `style.colourDelta` or more
//   order    two lines whose order by width flips between two drawings in a row (each wider by more than
//            `style.widthMargin` px, one way, then the other)
//   widest   the widest class at one drawing is not among the widest at the next
//   theme    two lines whose order by lightness is one way in the light theme and the other in the dark (each
//            pair at least `style.themeOrderMargin` apart in both themes), at the same drawing
//
// A pure function over what lib/steady-style.mjs returns for each theme.
import { composite, deltaE, toLab } from '../lib/colour.mjs';
import { steadyFinding } from '../lib/steady-finding.mjs';
import { STEADY_CONFIG } from '../lib/steady-config.mjs';

const landOf = (d) => d.grounds.find((g) => g.role === 'land')?.hex ?? '#ffffff';
const rgbOf = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const shown = (line, d) => composite(line.color, rgbOf(landOf(d)), line.alpha ?? 1);
const drawnLines = (d) => d.lines.filter((l) => l.drawn !== false && l.color && (l.width ?? 1) > 0 && (l.alpha ?? 1) > 0);

export function steadyStyle({ order, themes, cfg = STEADY_CONFIG }) {
  const findings = [];
  const judged = { colour: 0, order: 0, widest: 0, theme: 0 };
  const S = cfg.style;
  const byDrawing = (list) => new Map(list.map((d) => [d.drawing, d]));
  for (const [theme, list] of Object.entries(themes)) {
    const map = byDrawing(list);
    for (let i = 0; i + 1 < order.length; i++) {
      const a = map.get(order[i]);
      const b = map.get(order[i + 1]);
      if (!a || !b) continue;
      const la = new Map(drawnLines(a).map((l) => [l.id, l]));
      const lb = new Map(drawnLines(b).map((l) => [l.id, l]));
      for (const [id, x] of la) {
        const y = lb.get(id);
        if (!y) continue;
        judged.colour++;
        const dE = deltaE(shown(x, a), shown(y, b));
        if (dE >= S.colourDelta) {
          findings.push(steadyFinding({
            cfg, kind: 'steady-style', rule: 'colour', drawing: order[i + 1], theme, target: `line:${id}`,
            text: `${id} is painted a different colour at drawing ${order[i + 1]} than at drawing ${order[i]} in the ${theme} theme (CIEDE2000 ${dE.toFixed(1)}).`,
            measure: { deltaE: dE }, threshold: { deltaE: S.colourDelta },
            evidence: { line: id, from: order[i], to: order[i + 1], fromRgb: shown(x, a).map(Math.round), toRgb: shown(y, b).map(Math.round), source: S.source },
          }));
        }
      }
      // width order between the two drawings
      const ids = [...la.keys()].filter((id) => lb.has(id));
      for (let p = 0; p < ids.length; p++) for (let q = p + 1; q < ids.length; q++) {
        const [u, v] = [ids[p], ids[q]];
        const d1 = la.get(u).width - la.get(v).width;
        const d2 = lb.get(u).width - lb.get(v).width;
        judged.order++;
        if (Math.abs(d1) > S.widthMargin && Math.abs(d2) > S.widthMargin && Math.sign(d1) !== Math.sign(d2)) {
          findings.push(steadyFinding({
            cfg, kind: 'steady-style', rule: 'order', drawing: order[i + 1], theme, target: `lines:${u}~${v}`,
            text: `${u} is ${d1 > 0 ? 'wider' : 'narrower'} than ${v} at drawing ${order[i]} and ${d2 > 0 ? 'wider' : 'narrower'} at drawing ${order[i + 1]} (${theme} theme).`,
            measure: { before: d1, after: d2 }, threshold: { margin: S.widthMargin }, evidence: { lines: [u, v], from: order[i], to: order[i + 1], source: S.source },
          }));
        }
      }
      const widest = (m) => { const top = Math.max(...[...m.values()].map((l) => l.width)); return new Set([...m].filter(([, l]) => l.width >= top - S.widthMargin).map(([id]) => id)); };
      if (la.size && lb.size) {
        judged.widest++;
        const wa = widest(la);
        const wb = widest(lb);
        const common = [...wa].filter((id) => wb.has(id) || !lb.has(id));
        if (!common.length) {
          findings.push(steadyFinding({
            cfg, kind: 'steady-style', rule: 'widest', drawing: order[i + 1], theme, target: `widest:${order[i]}>${order[i + 1]}`,
            text: `the widest line at drawing ${order[i]} (${[...wa].join(', ')}) is not among the widest at drawing ${order[i + 1]} (${[...wb].join(', ')}).`,
            measure: null, threshold: null, evidence: { from: [...wa], to: [...wb], source: S.source },
          }));
        }
      }
    }
  }
  if (themes.light && themes.dark) {
    const dark = byDrawing(themes.dark);
    for (const l of themes.light) {
      const dk = dark.get(l.drawing);
      if (!dk) continue;
      const A = new Map(drawnLines(l).map((x) => [x.id, x]));
      const B = new Map(drawnLines(dk).map((x) => [x.id, x]));
      const ids = [...A.keys()].filter((id) => B.has(id));
      const lab = (x, d) => toLab(shown(x, d));
      for (let p = 0; p < ids.length; p++) for (let q = p + 1; q < ids.length; q++) {
        const [u, v] = [ids[p], ids[q]];
        // the same family only: a rail line against a rail line, a bus class against a bus class
        if (Boolean(A.get(u).rail) !== Boolean(A.get(v).rail)) continue;
        judged.theme++;
        const dl = lab(A.get(u), l)[0] - lab(A.get(v), l)[0];
        const dd = lab(B.get(u), dk)[0] - lab(B.get(v), dk)[0];
        if (Math.abs(dl) >= S.themeOrderMargin && Math.abs(dd) >= S.themeOrderMargin && Math.sign(dl) !== Math.sign(dd)) {
          findings.push(steadyFinding({
            cfg, kind: 'steady-style', rule: 'theme', drawing: l.drawing, target: `lines:${u}~${v}`,
            text: `${u} is ${dl > 0 ? 'lighter' : 'darker'} than ${v} in the light theme and ${dd > 0 ? 'lighter' : 'darker'} in the dark theme (drawing ${l.drawing}).`,
            measure: { light: dl, dark: dd }, threshold: { margin: S.themeOrderMargin }, evidence: { lines: [u, v], source: S.source },
          }));
        }
      }
    }
  }
  return { findings, judged };
}
