// qa/screen/detect/colour-close.mjs — two drawn lines too close in colour (KD-05).
//
// A pure function: for one drawing in one theme, the ground colour and the line classes
// drawn on it. It measures every pair (CIEDE2000, after compositing each line over the
// ground, in normal vision and under protan, deutan and tritan simulation) and returns
// a finding for each pair under the thresholds, with a `level`: `normal` (under the
// normal-vision threshold) or `cvd` (only a colour-vision view is under its threshold).
// A `normal` pair that meets in the drawing is a `fault`; every other finding (never meets,
// meeting unknown, or level `cvd`, meeting or not) is a `note`.
//
//   node qa/screen/detect/colour-close.mjs --table [--theme light|dark] [--drawing ID] [--no-geometry]
//
// prints the pair table for every drawing in both themes, closest first (the source of
// the lines is qa/screen/lib/style-lines.mjs; no browser).
import { fileURLToPath } from 'node:url';
import { composite, deltaE, parse, simulate, toHex } from '../lib/colour.mjs';

// The thresholds, in CIEDE2000. A pair is close when ANY view is under its number.
// Proposed from the real table (qa/screen/notes/colour.md), not tuned to a result:
// normal vision under 16 flags E/N, E/bus and C/G in both themes; a colour-vision view
// under 6 is what also brings N/bus in (N and the periwinkle buses are about 23 apart in
// normal vision). The notes say what else each number flags.
export const CONFIG = {
  rule: 'KD-05',
  thresholds: { normal: 16, protan: 6, deutan: 6, tritan: 6 },
  // Two bus classes often share one ink on purpose (frequency shows in width, not hue), so
  // bus~bus pairs are measured and tabled but only flagged when asked for.
  includeBusBus: false,
  meetPx: 12,
};
export const VIEWS = ['normal', 'protan', 'deutan', 'tritan'];

const toRgb = (c) => parse(c).rgb;
const pairKey = (a, b) => (a < b ? `${a}~${b}` : `${b}~${a}`);

/** What a line looks like on its ground: its colour composited over the ground at its opacity. */
export const shown = (line, ground) => composite(toRgb(line.color), toRgb(ground), (parse(line.color).a ?? 1) * (line.opacity ?? 1));

/** All pairs of `lines`, with their distance in each view. `meets`: Set of `a~b` keys (sorted ids), or a function (a, b) => boolean, or null. */
export function measurePairs({ ground, lines, meets = null }) {
  const g = toRgb(ground);
  const seen = lines.map((line) => ({ line, rgb: shown(line, g) }));
  const views = (rgb) => ({ normal: rgb, protan: simulate(rgb, 'protan'), deutan: simulate(rgb, 'deutan'), tritan: simulate(rgb, 'tritan') });
  const looks = seen.map((s) => ({ ...s, views: views(s.rgb) }));
  const pairs = [];
  for (let i = 0; i < looks.length; i++) for (let j = i + 1; j < looks.length; j++) {
    const [a, b] = [looks[i], looks[j]];
    const [first, second] = a.line.id <= b.line.id ? [a, b] : [b, a];
    const measure = Object.fromEntries(VIEWS.map((v) => [v, deltaE(first.views[v], second.views[v])]));
    const meet = meets === null || meets === undefined ? null : typeof meets === 'function' ? Boolean(meets(first.line.id, second.line.id)) : meets.has(pairKey(first.line.id, second.line.id));
    pairs.push({ a: first.line, b: second.line, shownA: toHex(first.rgb), shownB: toHex(second.rgb), target: `${first.line.id}~${second.line.id}`, ...measure, meets: meet });
  }
  return pairs.sort((x, y) => x.normal - y.normal || x.target.localeCompare(y.target));
}

/** Findings for the pairs under the thresholds. */
export function colourClose({ drawing, theme, ground, lines, meets = null, thresholds = CONFIG.thresholds, includeBusBus = CONFIG.includeBusBus }) {
  const pairs = measurePairs({ ground, lines, meets });
  const findings = [];
  for (const p of pairs) {
    if (!includeBusBus && p.a.cls !== 'rail' && p.b.cls !== 'rail') continue;
    const under = VIEWS.filter((v) => p[v] < thresholds[v]);
    if (!under.length) continue;
    // level: what brings the pair in. Normal vision is what every rider sees; a colour-vision view alone is a note
    // whether or not the pair meets (the line letters carry the difference there).
    const level = p.normal < thresholds.normal ? 'normal' : 'cvd';
    const fault = level === 'normal' && p.meets === true;
    const view = under.includes('normal') ? 'in normal vision' : `to someone with ${under[0]} colour vision`;
    const where = p.meets === true ? 'and they meet in this drawing' : p.meets === false ? 'but they never meet in this drawing' : 'and whether they meet was not measured';
    findings.push({
      kind: 'colour-close',
      rule: CONFIG.rule,
      drawing: String(drawing),
      theme,
      target: p.target,
      key: `colour-close|${drawing}|${p.target}`,
      severity: fault ? 'fault' : 'note',
      level,
      text: `${p.a.id} and ${p.b.id} are ${p[under[0]].toFixed(1)} apart ${view} on the ${theme} ground (under ${thresholds[under[0]]}), ${where}.`,
      measure: { normal: p.normal, protan: p.protan, deutan: p.deutan, tritan: p.tritan, meets: p.meets },
      threshold: { ...thresholds },
      evidence: { a: { id: p.a.id, color: p.shownA }, b: { id: p.b.id, color: p.shownB }, ground: toHex(toRgb(ground)) },
    });
  }
  return { pairs, findings };
}

// ---- The table --------------------------------------------------------------

const f1 = (x) => x.toFixed(1);
export function tableText(rows) {
  const head = '| # | drawing | theme | pair | normal | protan | deutan | tritan | meets | shown |\n|--:|---|---|---|--:|--:|--:|--:|---|---|';
  return [head, ...rows.map((r, i) => `| ${i + 1} | ${r.drawing} | ${r.theme} | ${r.target} | ${f1(r.normal)} | ${f1(r.protan)} | ${f1(r.deutan)} | ${f1(r.tritan)} | ${r.meets === null ? '?' : r.meets ? 'yes' : 'no'} | ${r.shownA} ${r.shownB} |`)].join('\n');
}

/** Every drawing in each theme: pairs sorted closest first within a (drawing, theme). */
export async function allTables({ themes = ['dark', 'light'], geometry = true, only = null, root } = {}) {
  const { drawingLines } = await import('../lib/style-lines.mjs');
  const result = [];
  for (const theme of themes) {
    for (const d of await drawingLines({ theme, geometry, only, ...(root ? { root } : {}) })) {
      const { pairs, findings } = colourClose({ drawing: d.drawing, theme, ground: toHex(d.ground), lines: d.lines.map((l) => ({ ...l, color: toHex(l.color), opacity: l.opacity })), meets: d.meets });
      result.push({ drawing: d.drawing, theme, zoom: d.zoom, ground: toHex(d.ground), lines: d.lines, pairs: pairs.map((p) => ({ ...p, drawing: d.drawing, theme })), findings });
    }
  }
  return result;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arg = (name) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : null);
  if (!process.argv.includes('--table')) {
    console.error('usage: node qa/screen/detect/colour-close.mjs --table [--theme light|dark] [--drawing ID] [--no-geometry]');
    process.exit(2);
  }
  const tables = await allTables({ themes: arg('--theme') ? [arg('--theme')] : ['dark', 'light'], geometry: !process.argv.includes('--no-geometry'), only: arg('--drawing') ? [arg('--drawing')] : null });
  const rows = tables.flatMap((t) => t.pairs).sort((a, b) => a.normal - b.normal);
  console.log(tableText(rows));
}
