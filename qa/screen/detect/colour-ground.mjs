// qa/screen/detect/colour-ground.mjs — a line colour, a station mark or a badge under 3:1 against a ground
// it is drawn over (fault 43, gap 7, WCAG 1.4.11: "a computed 2.999:1 does not pass"), per theme.
//
// Severity: a rail line, station mark, badge or stop dot under 3:1 is a fault; a bus line is a note, because the
// infrequent bus classes are drawn faint on purpose (frequency shows in how strong the line is), which is a
// decision for the map's owner, not a defect the check can call (notes/steady.md).
//
// A pure function over what lib/steady-style.mjs returns for one theme. The line colour is composited over
// the ground at its own opacity, as drawn, and the ratio is WCAG's. A station mark has a fill and a halo, a stop dot a fill and a
// stroke; each passes against a ground if either reaches 3:1 (the outline is part of the mark). A rail line
// with a darker same-hue casing (decision log 2026-11-01; style.js railInk) passes if the fill or the casing
// reaches 3:1. A badge (letter disc) is measured on its disc and its rim: the line's casing where the light theme
// gives it one (style.js badgeCasing), else the ground, as a station mark's halo is part of the mark; its letter's
// ink is not an outline.
import { composite, contrastRatio } from '../lib/colour.mjs';
import { steadyFinding } from '../lib/steady-finding.mjs';
import { STEADY_CONFIG } from '../lib/steady-config.mjs';

const rgbOf = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** Every (thing, ground) pair under the ratio. Returns { findings, pairs: [{...every pair measured}], judged }. */
export function colourGround({ theme, drawings, cfg = STEADY_CONFIG }) {
  const findings = [];
  const pairs = [];
  for (const d of drawings) {
    const things = [
      ...d.lines.filter((l) => l.drawn !== false && l.color && (l.width ?? 1) > 0 && (l.alpha ?? 1) > 0).map((l) => ({ what: l.rail ? 'rail line' : 'bus line', id: l.id, colours: [l.color, ...(l.rail && l.casing ? [l.casing] : [])].filter(Boolean), alpha: l.alpha ?? 1 })),
      ...d.marks.filter((m) => m.kind === 'station').map((m) => ({ what: 'station mark', id: m.id, colours: [m.color, m.halo].filter(Boolean), alpha: m.alpha ?? 1 })),
      ...d.marks.filter((m) => m.kind === 'badge' || m.kind === 'stop').map((m) => ({ what: m.kind === 'badge' ? 'badge' : 'stop dot', id: m.id, colours: [m.color, m.halo].filter(Boolean), alpha: m.alpha ?? 1 })),
    ];
    for (const g of d.grounds) {
      const ground = rgbOf(g.hex);
      for (const t of things) {
        const ratio = Math.max(...t.colours.map((c) => contrastRatio(composite(c, ground, t.alpha), ground)));
        const row = { theme, drawing: d.drawing, what: t.what, id: t.id, ground: g.role, groundHex: g.hex, ratio };
        pairs.push(row);
        if (!(ratio >= cfg.ground.ratio)) {
          findings.push(steadyFinding({
            cfg, kind: 'colour-ground', drawing: d.drawing, theme, severity: t.what === 'bus line' ? 'note' : 'fault', target: `${t.id}~${g.role}${g.hex}`,
            text: `${t.what} ${t.id} is ${ratio.toFixed(2)}:1 against the ${g.role} (${g.hex}) in the ${theme} theme (under ${cfg.ground.ratio}:1).${t.what === 'bus line' ? ` ${cfg.ground.busDecision}` : ''}`,
            measure: { ratio }, threshold: { ratio: cfg.ground.ratio }, evidence: { ...row, source: cfg.ground.source },
          }));
        }
      }
    }
  }
  return { findings, pairs, judged: pairs.length };
}
