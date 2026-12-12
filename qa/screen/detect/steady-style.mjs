// qa/screen/detect/steady-style.mjs — the same line looks different from one drawing to the next, or from
// one theme to the other (fault 46, gap 5, DTD17: a highway changing colour across scales).
//
//   colour   one line (a rail line, a bus class), in one theme, painted a different colour at two drawings
//            in a row: CIEDE2000 of the colours composited over the land, `style.colourDelta` or more
//   order    two lines whose order by width flips between two drawings in a row (each wider by more than
//            `style.widthMargin` px, one way, then the other)
//   widest   the widest class at one drawing is not among the widest at the next
//   theme    two lines whose order by how strongly they stand out from the land (WCAG contrast ratio against the
//            land) is one way in the light theme and the other in the dark, each pair at least
//            `style.themeOrderMargin` apart in both themes, at the same drawing. The first reading, order by
//            lightness, raised 811 findings that were all the dark theme's lightened palette (a frequent line is
//            darker than the ground in one theme and lighter in the other and stands out as much); it is kept
//            as `style.themeOrderBy: 'lightness'` and measured in notes/steady.md
//
// A pure function over what lib/steady-style.mjs returns for each theme.
import { BUS_STEP } from '../../../public/js/sheets/style.js';
import { composite, contrastRatio, deltaE, toLab } from '../lib/colour.mjs';
import { steadyFinding } from '../lib/steady-finding.mjs';
import { STEADY_CONFIG } from '../lib/steady-config.mjs';

const series = (id) => String(id).replace(/^(bus(?:-pair)?)-c\d+/, '$1-*');
const landOf = (d) => d.grounds.find((g) => g.role === 'land')?.hex ?? '#ffffff';
const rgbOf = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const shown = (line, d) => composite(line.color, rgbOf(landOf(d)), line.alpha ?? 1);
/** The handoff a bus line's colour change at `from`>`to` is settled by, or null. Classes come from the style code (BUS_STEP), nothing is named. */
export function settledHandoff(id, from, to, cfg = STEADY_CONFIG) {
  const { openingThrough, overviewBefore } = cfg.style.settled;
  const m = /^bus(-pair)?-(c\d+)(?:-(express|airport))?$/.exec(String(id));
  if (!m) return null;
  const [a, b] = [Number(from), Number(to)];
  if (!m[1] && !m[3] && BUS_STEP[m[2]] === 0 && a <= openingThrough && b > openingThrough && b < overviewBefore) return 'opening';
  // a frequent step in any series, or a quiet express/airport/pair one; the plain quiet step is the same ink either side
  if (a < overviewBefore && b >= overviewBefore && (BUS_STEP[m[2]] > 0 || m[1] || m[3])) return 'overview';
  return null;
}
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
        if (dE >= S.colourDelta && settledHandoff(id, order[i], order[i + 1], cfg)) { judged.settled = (judged.settled ?? 0) + 1; continue; }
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
      const lab = (x, d) => (S.themeOrderBy === 'lightness' ? toLab(shown(x, d)) : [contrastRatio(shown(x, d), rgbOf(landOf(d)))]);
      for (let p = 0; p < ids.length; p++) for (let q = p + 1; q < ids.length; q++) {
        const [u, v] = [ids[p], ids[q]];
        // Only lines that form an ordered series: the bus classes of one family (the same kind of line, frequency
        // class apart: `bus-c15` against `bus-c60`, `bus-c15-express` against `bus-c60-express`). A rail line's
        // colour names it; no order of two rail lines means anything, so none is judged.
        if (A.get(u).rail || A.get(v).rail || series(u) !== series(v) || u === v) continue;
        judged.theme++;
        const dl = lab(A.get(u), l)[0] - lab(A.get(v), l)[0];
        const dd = lab(B.get(u), dk)[0] - lab(B.get(v), dk)[0];
        if (Math.abs(dl) >= S.themeOrderMargin && Math.abs(dd) >= S.themeOrderMargin && Math.sign(dl) !== Math.sign(dd)) {
          findings.push(steadyFinding({
            cfg, kind: 'steady-style', rule: 'theme', drawing: l.drawing, target: `lines:${u}~${v}`,
            text: `${u} stands out ${dl > 0 ? 'more' : 'less'} than ${v} in the light theme and ${dd > 0 ? 'more' : 'less'} in the dark theme (drawing ${l.drawing}; ${S.themeOrderBy === 'lightness' ? 'lightness' : 'contrast with the land'}).`,
            measure: { light: dl, dark: dd }, threshold: { margin: S.themeOrderMargin }, evidence: { lines: [u, v], source: S.source },
          }));
        }
      }
    }
  }
  return { findings, judged };
}
