// Detectors for the drawn rail lines, their ends and the station marks, and for bus numbers. All read the numbers
// measure.mjs wrote from the R pass (rec.rail, rec.ends, rec.marks[].line, rec.numbers); thresholds are config.lines /
// config.marks / config.numbers with the reason for each.
import { make, squash } from './common.mjs';
import { worstPoint } from '../lines.mjs';

/** A box around the worst place of a line: where its thin centreline departs most from its neighbours' mean. */
const lineBox = (rec, route) => {
  const at = worstPoint((rec.rail ?? []).find((r) => r.route === route)?.centre ?? []);
  return at ? [at[0] - 30, at[1] - 20, 60, 40] : null;
};

/** The badge is drawn at the line's end when its centre lies within its own radius of the build's end point. Then say the ink falls short of it; otherwise the badge sits beside the station (the design), and only the ink's distance is stated. */
export function endText(e) {
  const atEnd = !!(e.badge?.at && e.end && Math.hypot(e.badge.at[0] - e.end[0], e.badge.at[1] - e.end[1]) <= e.badge.r);
  return atEnd
    ? `The ${e.route} line's ink stops ${e.toBadge} px short of the end badge drawn at its end, with ground showing between.`
    : `The ${e.route} line's ink ends ${e.inkShort} px before its end point; the end badge is drawn ${e.toBadge} px from the ink, off the line's end.`;
}

/** Ground shows between a rail line's end and its end badge (or end station's mark) by more than config.lines.endPx. */
export function endDetached(records, config) {
  const out = [], c = config.lines;
  for (const rec of records) for (const e of rec.ends ?? []) {
    // Only an end with its own badge: the badge of the same route at the same station.
    if (!e.badge || e.toBadge == null || e.station == null) continue;
    if (e.toBadge <= c.endPx || e.ground == null || e.ground < c.endGround) continue;
    const at = e.badge.at, r = e.badge.r;
    out.push(make(rec, config, {
      kind: 'end-detached', rule: 'section 5', level: 'badge', target: `${e.route}#${e.station}`,
      text: endText(e),
      measure: { toBadge: e.toBadge, toMark: e.toMark, inkShort: e.inkShort, ground: e.ground }, threshold: { endPx: c.endPx, endGround: c.endGround },
      box: [Math.min(e.ink[0], at[0]) - r, Math.min(e.ink[1], at[1]) - r, Math.abs(at[0] - e.ink[0]) + 2 * r, Math.abs(at[1] - e.ink[1]) + 2 * r],
      extra: { route: e.route, station: e.station },
    }));
  }
  return out;
}

/** A rail line's path turns back and forth, or strays from a smooth path (the pixels' trace, with the build's geometry's numbers beside it). */
export function lineWobble(records, config) {
  const out = [], c = config.lines;
  for (const rec of records) for (const r of rec.rail ?? []) {
    const t = r.trace;
    if (!t || t.len < c.minLen) continue;
    const share = t.wobble ?? 0, dev = t.maxDev ?? 0;
    const excess = dev - (r.data?.maxDev ?? 0);
    const hit = share >= c.wobbleShare ? 'turns' : excess >= c.wobbleExcess ? 'ripple' : null;
    if (!hit) continue;
    // Where it comes from: the geometry as built shows the same, or only the picture does.
    const source = r.data && (r.data.wobble ?? 0) >= c.wobbleShare ? 'drawing' : 'rendering';
    out.push(make(rec, config, {
      kind: 'line-wobble', rule: 'section 1', level: hit, target: r.route,
      text: `The ${r.route} line ${hit === 'turns' ? `turns back and forth over ${Math.round(share * 100)}% of its length` : hit === 'ripple' ? `ripples ${dev} px off a smooth path where the build's geometry is ${r.data?.maxDev} px` : ''} (${source === 'drawing' ? 'the build\'s geometry does the same' : 'the build\'s geometry is smoother: a rendering fault'}).`,
      measure: { wobble: share, maxDev: dev, p95Dev: t.p95Dev, data: r.data, source, len: t.len }, threshold: { wobbleShare: c.wobbleShare, wobbleExcess: c.wobbleExcess },
      box: lineBox(rec, r.route), extra: { route: r.route },
    }));
  }
  return out;
}

/** A rail line's ink breaks between two stations that are both on screen. */
export function lineGap(records, config) {
  const out = [], c = config.lines;
  for (const rec of records) for (const r of rec.rail ?? []) {
    const g = (r.gaps ?? []).filter((q) => q.betweenStations && q.len >= c.gapPx).sort((a, b) => b.len - a.len);
    if (!g.length) continue;
    const w = g[0];
    out.push(make(rec, config, {
      kind: 'line-gap', rule: 'PL continuity', target: `${r.route}@${Math.round(w.at[0] / 20)},${Math.round(w.at[1] / 20)}`,
      text: `The traced ${r.route} line has ${w.len} px with no ink between two stations${g.length > 1 ? ` (${g.length} breaks)` : ''}.`,
      measure: { len: w.len, breaks: g.length, at: w.at }, threshold: { gapPx: c.gapPx },
      box: [w.at[0] - 12, w.at[1] - 12, 24, 24], extra: { route: r.route },
    }));
  }
  return out;
}

const nearEdge = (rec, box, m) => box[0] < m || box[1] < m || box[0] + box[2] > rec.size.w - m || box[1] + box[3] > rec.size.h - m;
const STATION_MARK = (m) => m.cls === 'station' || m.cls === 'letter-chip';
/** Share of a mark's box that a control covers on the rider's screen. */
export function controlShare(box, controls = []) {
  const a = box[2] * box[3];
  if (!(a > 0)) return 0;
  let s = 0;
  for (const c of controls) { const b = c.box; if (!b) continue; const w = Math.min(box[0] + box[2], b[0] + b[2]) - Math.max(box[0], b[0]), h = Math.min(box[1] + box[3], b[1] + b[3]) - Math.max(box[1], b[1]); if (w > 0 && h > 0) s = Math.max(s, (w * h) / a); }
  return Math.min(1, s);
}
/** Both numbers where a control covers the mark: the map alone, and the rider's screen. */
export function markText(m, rec) {
  const what = `${m.cls === 'station' ? 'station mark' : 'badge'}${m.lines ? ` (${m.lines})` : ''}`, under = controlShare(m.box, rec.controls);
  return `A ${what} shows ${Math.round(m.ink * 100)}% of its pixels on the map alone${under >= 0.1 ? `, and a control covers ${Math.round(under * 100)}% of its box on the rider's screen` : ''}.`;
}
/** A station mark or end badge is less than config.marks.ink visible. */
export function markCovered(records, config) {
  const out = [];
  for (const rec of records) for (const m of rec.marks ?? []) {
    if (!STATION_MARK(m) || m.ink >= config.marks.ink || nearEdge(rec, m.box, config.marks.clipped)) continue;
    out.push(make(rec, config, {
      kind: 'mark-covered', rule: 'ST, KD-02', target: m.id != null ? `${m.cls}#${m.id}` : m.key,
      text: markText(m, rec),
      measure: { ink: m.ink }, threshold: { ink: config.marks.ink }, box: m.box, extra: { cls: m.cls },
    }));
  }
  return out;
}

/** A station mark's centre is further from its line than the mark's radius. */
export function markOffLine(records, config) {
  const out = [];
  for (const rec of records) for (const m of rec.marks ?? []) {
    if (m.cls !== 'station' || !m.line || nearEdge(rec, m.box, config.marks.edge)) continue;
    if (m.line.d <= m.line.radius * config.marks.offFactor) continue;
    out.push(make(rec, config, {
      kind: 'mark-off-line', rule: 'ST', target: m.id != null ? `station#${m.id}` : m.key,
      text: `A station mark (${m.lines}) is ${m.line.d} px from the ${m.line.route} line, more than its radius ${m.line.radius} px.`,
      measure: { d: m.line.d, radius: m.line.radius, route: m.line.route, from: m.line.from }, threshold: { factor: config.marks.offFactor }, box: m.box, extra: { cls: m.cls },
    }));
  }
  return out;
}

/** A bus number is turned more than config.numbers.rotatedDeg from horizontal (a note). */
export function numberRotated(records, config) {
  const out = [];
  for (const rec of records) for (const l of rec.labels) {
    if (l.cls !== 'bus-number' || l.angle == null || l.angle <= config.numbers.rotatedDeg) continue;
    out.push(make(rec, config, {
      kind: 'number-rotated', rule: 'LB-04', severity: 'note', target: `${squash(l.text)}@${Math.round(l.box[0] / 30)},${Math.round(l.box[1] / 30)}`,
      text: `The bus number "${squash(l.text)}" is turned ${l.angle} degrees from horizontal.`,
      measure: { angle: l.angle }, threshold: { deg: config.numbers.rotatedDeg }, box: l.box, extra: { cls: l.cls },
    }));
  }
  return out;
}

/** A bus line class shows fewer numbers than one per screen length of its line (a note). */
export function numberSparse(records, config) {
  const out = [];
  for (const rec of records) {
    if (!rec.numbers?.available) continue;
    const screen = Math.max(rec.size.w, rec.size.h);
    for (const [cls, v] of Object.entries(rec.numbers.byClass)) {
      if (v.len < screen * config.numbers.minScreens) continue;
      const want = v.len / screen;
      if (v.n >= want) continue;
      out.push(make(rec, config, {
        kind: 'number-sparse', rule: 'LB-04', severity: 'note', target: cls,
        text: `Bus lines of class ${cls} run ${Math.round(v.len)} px on screen and show ${v.n} number${v.n === 1 ? '' : 's'}, under one per ${screen} px.`,
        measure: { len: v.len, n: v.n, perNumber: v.perNumber, screen }, threshold: { perScreen: 1 }, box: null, extra: { cls },
      }));
    }
  }
  return out;
}
