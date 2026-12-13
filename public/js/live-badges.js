// Live vs. the line's own route badges (#385). A train's marker looked like a badge: both are
// the line's colour and letter at about the same size. Treatments change how the two read
// apart while Live is on; clearBadges() puts the static map back exactly as it was.
// Layer ids come from the style itself (every `letter*` layer), nothing about RTD is named here.
// Held station chips (`letter-chip`, held to a station name) are exempt (#495): fading them to
// 30% over their pale line colour washed the letter out in light Go, while the name beside
// them stayed full. They belong to the name, not to the loose on-line badges below.

/** How each treatment changes the badges and the train marks. `ring` is a contrast outline
 * around a train (width in CSS px), `halo` a soft glow in the line's colour outside it (blur in CSS
 * px), `pointy` a longer heading tip; `badge.opacity` multiplies
 * the badges' own opacity; */
export const TREATMENTS = {
  // The static map's own look (QA baseline for before/after pictures).
  none: { badge: {}, train: {} },
  // Chris's pick (2026-12-10, "B" with "a little more pointy and a slight halo"): badges fade to
  // 30% so the moving marks are the only strong colour; each train is a pointed pin with a bold
  // contrasting ring and a soft glow in its line's colour.
  ringfade: { badge: { opacity: 0.3 }, train: { ring: 3, halo: 6, pointy: true } },
};
export const DEFAULT_TREATMENT = 'ringfade';

const BADGE = /^letter(-chip|-disc|-square)?-\d+(\.\d+)?$/;
const OPACITY = { symbol: ['icon-opacity', 'text-opacity'], circle: ['circle-opacity', 'circle-stroke-opacity'] };

let saved = null; // layerId -> { type, paint, layout }

function restore(map) {
  if (!saved) return;
  for (const [id, o] of saved) {
    if (!map.getLayer(id)) continue;
    try {
      // A replaced style (theme change) has its own layers under the same ids: only put back a value
      // this module set, never write the old style's values onto the new one.
      for (const [p, v] of Object.entries(o.paint)) {
        if (JSON.stringify(map.getPaintProperty(id, p)) === JSON.stringify(o.applied[p])) map.setPaintProperty(id, p, v ?? null);
      }
    } catch { /* keep restoring the rest */ }
  }
  saved = null;
}

export const treatmentFor = (name) => TREATMENTS[name] ?? TREATMENTS[DEFAULT_TREATMENT];

/** Restyle the badges for `name`; always restores first, so it is safe to call again. */
export function applyBadges(map, name) {
  if (typeof map.getStyle !== 'function' || !map.getStyle()) return;
  restore(map);
  const { opacity } = treatmentFor(name).badge;
  if (opacity === undefined) return;
  saved = new Map();
  for (const layer of map.getStyle().layers) {
    if (!BADGE.test(layer.id)) continue;
    const props = OPACITY[layer.type] ?? [];
    const o = { type: layer.type, paint: {}, applied: {} };
    for (const p of props) o.paint[p] = layer.paint?.[p];
    saved.set(layer.id, o);
    try {
      if (opacity !== undefined) for (const p of props) {
        const base = o.paint[p] ?? 1;
        o.applied[p] = typeof base === 'number' ? base * opacity : ['*', base, opacity];
        map.setPaintProperty(layer.id, p, o.applied[p]);
      }
    } catch { /* a layer that lacks the property keeps its look */ }
  }
}

/** Live off, or the style changed under Live: the badges are as the static map draws them. */
export function clearBadges(map) { restore(map); }
