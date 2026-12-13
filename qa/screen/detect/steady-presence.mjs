// qa/screen/detect/steady-presence.mjs — a thing drawn at one drawing, gone at a finer one, back at a finer
// one still; a thing drawn up to a drawing and gone from every finer one; a thing drawn in one theme and
// not in the other (fault 53, gap 5, DTD17: "once a thing appears as a rider zooms in, it should stay").
//
// A pure function. `things` is what lib/steady-things.mjs returns; `themes` is optional:
// { light: [{ drawing, lines: [{ id, drawn }] }], dark: [...] } (lib/steady-style.mjs), compared by line id.
import { steadyFinding } from '../lib/steady-finding.mjs';
import { STEADY_CONFIG } from '../lib/steady-config.mjs';

const WORD = { route: 'bus route', rail: 'rail line', station: 'station mark', name: 'station name', number: 'route number' };

export function steadyPresence({ order, things, themes = null, cfg = STEADY_CONFIG }) {
  const findings = [];
  const judged = {};
  for (const cls of cfg.presence.classes) {
    judged[cls] = things[cls]?.size ?? 0;
    for (const [id, t] of things[cls] ?? []) {
      const here = order.map((d) => t.present.has(d));
      const a = here.indexOf(true);
      const b = here.lastIndexOf(true);
      if (a < 0) continue;
      const label = t.label ?? id;
      const base = { cls, thing: id, label, place: t.place, presence: here.map((x) => (x ? 1 : 0)).join('') };
      // gaps: absent between two drawings that have it
      for (let i = a + 1; i < b; i++) {
        if (here[i]) continue;
        findings.push(steadyFinding({
          cfg, kind: 'steady-presence', rule: 'gap', drawing: order[i], target: `${cls}:${id}`,
          text: `${WORD[cls]} ${label} is drawn at drawing ${order[a]}, missing at drawing ${order[i]} and drawn again at drawing ${order[b]}.`,
          measure: { gapDrawings: 1 }, threshold: { gaps: 0 }, evidence: { ...base, source: cfg.presence.source },
        }));
      }
      // dropped: present from `a` to `b`, with b not the last drawing
      const last = order.length - 1;
      if (b < last && (cfg.presence.droppedAtFinest || b < last - 1 || false)) {
        findings.push(steadyFinding({
          cfg, kind: 'steady-presence', rule: 'dropped', drawing: order[b + 1], target: `${cls}:${id}`,
          text: `${WORD[cls]} ${label} is drawn up to drawing ${order[b]} and gone from drawing ${order[b + 1]} on.`,
          measure: { lastDrawn: order[b] }, threshold: null, evidence: { ...base, source: cfg.presence.source },
        }));
      } else if (b < last) {
        // gone only at the finest drawing: kept as its own rule so the table can show it
        findings.push(steadyFinding({
          cfg, kind: 'steady-presence', rule: 'dropped-at-finest', drawing: order[last], target: `${cls}:${id}`, severity: 'note',
          text: `${WORD[cls]} ${label} is drawn up to drawing ${order[b]} and gone at the finest drawing ${order[last]}.`,
          measure: { lastDrawn: order[b] }, threshold: null, evidence: { ...base, source: cfg.presence.source },
        }));
      }
    }
  }
  if (themes?.light && themes?.dark) {
    const byDrawing = (list) => new Map(list.map((d) => [d.drawing, new Set(d.lines.filter((l) => l.drawn !== false && (l.width ?? 1) > 0 && (l.alpha ?? 1) > 0).map((l) => l.id))]));
    const L = byDrawing(themes.light);
    const D = byDrawing(themes.dark);
    for (const [d, lset] of L) {
      const dset = D.get(d);
      if (!dset) continue;
      for (const [have, miss, hv, ms] of [[lset, dset, 'light', 'dark'], [dset, lset, 'dark', 'light']]) {
        for (const id of have) {
          if (miss.has(id)) continue;
          findings.push(steadyFinding({
            cfg, kind: 'steady-presence', rule: 'theme', drawing: d, theme: ms, target: `line:${id}`,
            text: `line ${id} is drawn in the ${hv} theme and not in the ${ms} theme at drawing ${d}.`,
            measure: null, threshold: null, evidence: { cls: 'line', thing: id, source: cfg.presence.source },
          }));
        }
      }
    }
  }
  return { findings, judged };
}
