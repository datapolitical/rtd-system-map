// qa/screen/detect/truth-colour.mjs — a rail line drawn in a colour far from the colour the map's own ink
// rule gives for the feed colour (fault 11; ISO 19157 domain consistency; the validator's route_color_contrast).
// Light theme. Decision log 2026-11-01 and public/js/sheets/style.js railInk: a feed colour that darkens
// past LIGHT_SHADE_MOST keeps RTD's colour and gets a darker same-hue casing instead of a darkened fill,
// so the check compares the drawn colour against the rule's `line` colour, not the raw feed colour.
//
// Colour distance is CIEDE2000, as the colour check measures it. A note when the drawn colour is far from
// the rule's colour (`truthColour.far`); a fault when it is nearer another rail route's rule colour than
// its own. A pure function: `drawings` are lib/steady-style.mjs output (light theme), `feed` maps a route
// name to its route_color hex (without #).
import { railInk } from '../../../public/js/sheets/style.js';
import { composite, deltaE } from '../lib/colour.mjs';
import { steadyFinding } from '../lib/steady-finding.mjs';
import { STEADY_CONFIG } from '../lib/steady-config.mjs';

const hexRgb = (h) => [0, 2, 4].map((i) => parseInt(String(h).replace('#', '').slice(i, i + 2), 16));

export function truthColour({ drawings, feed, cfg = STEADY_CONFIG }) {
  const findings = [];
  const rows = [];
  const own = Object.entries(feed).filter(([, c]) => /^[0-9a-f]{6}$/i.test(c ?? ''));
  // The colour the map should draw for each feed colour, by the map's own ink rule (never named per line).
  const wantOf = Object.fromEntries(own.map(([r, c]) => [r, railInk('light', `#${c}`).line]));
  for (const d of drawings) {
    for (const l of d.lines.filter((x) => x.rail && x.drawn !== false && x.color)) {
      const want = wantOf[l.id];
      if (!want || !/^#[0-9a-f]{6}$/i.test(want ?? '')) { rows.push({ drawing: d.drawing, route: l.id, missing: true }); continue; }
      const drawn = l.color;
      const dOwn = deltaE(drawn, hexRgb(want));
      const others = own.filter(([r]) => r !== l.id && d.lines.some((x) => x.rail && x.id === r) && /^#[0-9a-f]{6}$/i.test(wantOf[r] ?? ''));
      const nearer = others.map(([r]) => ({ r, de: deltaE(drawn, hexRgb(wantOf[r])) })).sort((a, b) => a.de - b.de)[0] ?? null;
      const wrong = nearer && nearer.de < dOwn;
      rows.push({ drawing: d.drawing, route: l.id, drawn: l.color.map(Math.round), feed: feed[l.id], want, deltaE: dOwn, nearerOther: wrong ? nearer : null });
      if (dOwn >= cfg.truthColour.far || wrong) {
        findings.push(steadyFinding({
          cfg, kind: 'truth-colour', drawing: d.drawing, theme: 'light', target: `route:${l.id}`, severity: wrong ? 'fault' : 'note',
          text: wrong
            ? `rail line ${l.id} is drawn nearer the ink-rule colour of ${nearer.r} (${nearer.de.toFixed(1)}) than its own (${dOwn.toFixed(1)}).`
            : `rail line ${l.id} is drawn ${dOwn.toFixed(1)} (CIEDE2000) from the colour the map's ink rule gives for the feed colour (${want}).`,
          measure: { deltaE: dOwn, nearerOther: nearer }, threshold: { far: cfg.truthColour.far },
          evidence: { route: l.id, drawn: l.color.map(Math.round), feed: want, source: cfg.truthColour.source },
        }));
      }
    }
  }
  return { findings, rows, judged: rows.length };
}
void composite;
