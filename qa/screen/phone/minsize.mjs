// ink-thin and gap-thin: drawn line widths, mark sizes and the clear gap between parallel lines against published minimum
// dimensions for a phone screen, converted at the assumed device's real pixel density (lib.mjs: 460 ppi at 3x, so 1 mm is 6.04 css px).
//
// Sources: Ledermann (2022), Table 8.1 and abstract (qa/rules/literature.md LN-08, PL-03; survey section 5): 0.2 mm tells two
// line widths apart, a 0.15 mm gap separates parallel lines (near-maximum contrast, symbols seen singly), about 0.5 mm lets a
// reader count them; icons are told apart 98% of the time at 1.25 mm and above, and 94% down to 0.7 mm; verify on one device and
// add a 25% margin. None of these is stated as a hard minimum (Ledermann 2023: few minimums have been tested in controlled
// experiments), so both kinds are notes whatever the number.
//
// Inputs are what stage 3 already measures: the rail lines' median ink width and thin centreline copy (record.rail), and the
// station marks' and letter discs' boxes (record.marks). Bus lines carry no measured width in the record, so they are not covered.
import { make } from '../detect/common.mjs';
import { mmOf, pxPerMm, r2 } from './lib.mjs';

const near = (b, size, edge = 1) => b[0] < edge || b[1] < edge || b[0] + b[2] > size.w - edge || b[1] + b[3] > size.h - edge;

/** Closest point distance from p to the polyline runs of B (distance only). */
function distToRuns(p, runs) {
  let best = Infinity;
  for (const run of runs) for (let i = 0; i + 1 < run.length; i++) {
    const [ax, ay] = run[i], [bx, by] = run[i + 1], dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
    const t = L2 ? Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / L2)) : 0;
    best = Math.min(best, Math.hypot(p[0] - (ax + t * dx), p[1] - (ay + t * dy)));
  }
  return best;
}

/** The gaps between rail lines that run side by side: [{a, b, gap (css px edge to edge), run (points), at}]. Pure on record.rail. */
export function parallelGaps(rail, { touch = 0.3, reach = 4, minRun = 4 } = {}) {
  const lines = (rail ?? []).filter((r) => r.width && r.centre?.length);
  const out = [];
  for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length; j++) {
    const A = lines[i], B = lines[j], half = (A.width.median + B.width.median) / 2;
    for (const run of A.centre) {
      let cur = [];
      const close = () => {
        if (cur.length >= minRun) {
          const gaps = cur.map((c) => c.gap).sort((x, y) => x - y), med = gaps[gaps.length >> 1];
          if (med > touch) out.push({ a: A.route, b: B.route, gap: r2(med), least: r2(gaps[0]), run: cur.length, at: cur[cur.length >> 1].p.map((v) => Math.round(v)) });
        }
        cur = [];
      };
      for (const p of run) {
        const d = distToRuns(p, B.centre), gap = d - half;
        if (gap < reach) cur.push({ p, gap }); else close();
      }
      close();
    }
  }
  return out;
}

/** ink-thin: a line, bar or mark under the published size (a note). */
export function inkThin(records, config) {
  const T = config.phone.thin, out = [], pm = pxPerMm(config.phone.device);
  for (const rec of records) {
    if (!rec.rail && !rec.marks) continue;
    for (const r of rec.rail ?? []) {
      if (!r.width) continue;
      const mm = mmOf(r.width.median, config.phone.device);
      if (mm < T.lineMm * T.margin) out.push(make(rec, config, { kind: 'ink-thin', rule: 'LN-08 (Ledermann 2022 Table 8.1)', level: mm < T.lineMm ? 'below-line' : 'within-margin', target: `line:${r.route}`, severity: 'note',
        text: `The ${r.route} line is drawn ${r.width.median} css px wide (${r2(mm)} mm on a ${config.phone.device.ppi} ppi phone), under ${T.lineMm} mm${mm < T.lineMm ? '' : ' plus the 25% margin'}.`,
        measure: { px: r.width.median, mm: r2(mm) }, threshold: { mm: T.lineMm, px: r2(T.lineMm * pm) } }));
    }
    for (const m of rec.marks ?? []) {
      if (!(m.cls === 'station' || m.cls === 'letter-chip') || near(m.box, rec.size) || !(m.ink > 0.5)) continue;
      const [w, h] = [m.box[2], m.box[3]], bar = Math.max(w, h) > 2 * Math.min(w, h);
      // A bar (a platform tick) is a line across: its thickness is judged as a line; a disc or a block by its larger side.
      const side = bar ? Math.min(w, h) : Math.max(w, h), mm = mmOf(side, config.phone.device), need = bar ? T.lineMm : T.markMm;
      const floor = bar ? T.lineMm : T.markFloorMm;
      if (mm < need) out.push(make(rec, config, { kind: 'ink-thin', rule: 'Ledermann 2022 (icons)', level: mm < floor ? 'below-floor' : 'below-good', target: `mark:${m.cls}:${m.id ?? m.key}`, severity: 'note', box: m.box,
        text: `A ${m.cls === 'station' ? 'station mark' : 'line letter'} ${bar ? 'bar' : 'mark'} is ${r2(side)} css px (${r2(mm)} mm) ${bar ? 'thick' : 'across'}, under ${need} mm.`,
        measure: { px: r2(side), mm: r2(mm) }, threshold: { mm: need, floorMm: floor } }));
    }
  }
  return out;
}

/** gap-thin: the clear gap between two rail lines that run side by side, above touching and under the published gap (a note). */
export function gapThin(records, config) {
  const T = config.phone.thin, out = [];
  for (const rec of records) {
    if (!rec.rail) continue;
    for (const g of parallelGaps(rec.rail)) {
      const mm = mmOf(g.gap, config.phone.device);
      if (mm >= T.gapCountMm) continue;
      out.push(make(rec, config, { kind: 'gap-thin', rule: 'PL-03 (Ledermann 2022 Table 8.1)', level: mm < T.gapMm ? 'sliver' : 'count', target: `${g.a}|${g.b}`, severity: 'note', box: [g.at[0] - 10, g.at[1] - 10, 20, 20],
        text: `The ${g.a} and ${g.b} lines run side by side ${g.run} samples long with ${g.gap} css px (${r2(mm)} mm) of ground between them, under ${mm < T.gapMm ? T.gapMm : T.gapCountMm} mm.`,
        measure: { px: g.gap, mm: r2(mm), run: g.run }, threshold: { sliverMm: T.gapMm, countMm: T.gapCountMm } }));
    }
  }
  return out;
}
