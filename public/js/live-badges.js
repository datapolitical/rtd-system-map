// Live vs. the line's own route badges (#385). A train's marker looked like a badge: both are
// the line's colour and letter at about the same size. Treatments change how the two read
// apart while Live is on; clearBadges() puts the static map back exactly as it was.
// Layer ids come from the style itself (every `letter*` layer), nothing about RTD is named here.

/** How each treatment changes the badges and the train marks. `ring` is a contrast outline
 * around a train (width in CSS px); `shape` picks the train body; `badge.opacity` multiplies
 * the badges' own opacity; `badge.clear` hides a badge a train sits on (symbol collision). */
export const TREATMENTS = {
  none: { badge: {}, train: {} },
  // A: the badges step back so the moving marks are the only strong colour.
  fade: { badge: { opacity: 0.3 }, train: {} },
  // B: trains get a contrasting outer ring; badges untouched.
  halo: { badge: {}, train: { ring: 2.5 } },
  // C: ring, plus a badge gives way where a train sits on it.
  clear: { badge: { clear: true }, train: { ring: 2 } },
  // D: trains become long pointed arrows with a ring; badges drop to half.
  arrow: { badge: { opacity: 0.5 }, train: { ring: 2, shape: 'arrow' } },
};
export const DEFAULT_TREATMENT = 'none';

const BADGE = /^letter(-chip|-disc)?-\d+$/;
const OPACITY = { symbol: ['icon-opacity', 'text-opacity'], circle: ['circle-opacity', 'circle-stroke-opacity'] };
const OVERLAP = ['icon-allow-overlap', 'text-allow-overlap'];

let saved = null; // layerId -> { type, paint, layout }

function restore(map) {
  if (!saved) return;
  for (const [id, o] of saved) {
    if (!map.getLayer(id)) continue;
    try {
      for (const [p, v] of Object.entries(o.paint)) map.setPaintProperty(id, p, v ?? null);
      for (const [p, v] of Object.entries(o.layout)) map.setLayoutProperty(id, p, v ?? null);
    } catch { /* keep restoring the rest */ }
  }
  saved = null;
}

export const treatmentFor = (name) => TREATMENTS[name] ?? TREATMENTS[DEFAULT_TREATMENT];

/** Restyle the badges for `name`; always restores first, so it is safe to call again. */
export function applyBadges(map, name) {
  if (typeof map.getStyle !== 'function' || !map.getStyle()) return;
  restore(map);
  const { opacity, clear } = treatmentFor(name).badge;
  if (opacity === undefined && !clear) return;
  saved = new Map();
  for (const layer of map.getStyle().layers) {
    if (!BADGE.test(layer.id)) continue;
    const props = OPACITY[layer.type] ?? [];
    const o = { type: layer.type, paint: {}, layout: {} };
    for (const p of props) o.paint[p] = layer.paint?.[p];
    if (clear && layer.type === 'symbol') for (const p of OVERLAP) o.layout[p] = layer.layout?.[p];
    saved.set(layer.id, o);
    try {
      if (opacity !== undefined) for (const p of props) {
        const base = o.paint[p] ?? 1;
        map.setPaintProperty(layer.id, p, typeof base === 'number' ? base * opacity : ['*', base, opacity]);
      }
      if (clear && layer.type === 'symbol') for (const p of OVERLAP) map.setLayoutProperty(layer.id, p, false);
    } catch { /* a layer that lacks the property keeps its look */ }
  }
}

/** Live off, or the style changed under Live: the badges are as the static map draws them. */
export function clearBadges(map) { restore(map); }
