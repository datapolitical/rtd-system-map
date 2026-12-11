// Live vs. the line's own route badges (#385). A train's marker looked like a badge: both are
// the line's colour and letter at about the same size. Treatments change how the two read
// apart while Live is on; clearBadges() puts the static map back exactly as it was.
// Layer ids come from the style itself (every `letter*` layer), nothing about RTD is named here.

/** How each treatment changes the badges and the train marks. `ring` is a contrast outline
 * around a train (width in CSS px); `shape` picks the train body; `badge.opacity` multiplies
 * the badges' own opacity; */
export const TREATMENTS = {
  none: { badge: {}, train: {} },
  // A: the badges step back so the moving marks are the only strong colour.
  fade: { badge: { opacity: 0.3 }, train: {} },
  // B: badges fade as in A, and trains also carry a bold contrasting ring (shape unchanged).
  ringfade: { badge: { opacity: 0.3 }, train: { ring: 3.5 } },
  // C: trains become long pointed arrows with a ring; badges drop to half.
  arrow: { badge: { opacity: 0.5 }, train: { ring: 2, shape: 'arrow' } },
  // New options for #385 (research: qa/.scratch/train-icon-research/RESEARCH.md). Badges fade as in B.
  // D: a long rounded capsule with a pointed nose, a vehicle body rather than a pin.
  capsule: { badge: { opacity: 0.3 }, train: { ring: 2.5, variant: 'capsule' } },
  // E: inverted pin: ground-coloured body, thick line-colour edge, letter in the line colour.
  invert: { badge: { opacity: 0.3 }, train: { variant: 'invert', letter: 'line' } },
  // F: the pin inside a wide soft halo of its line colour.
  halo: { badge: { opacity: 0.3 }, train: { ring: 1.5, variant: 'halo' } },
  // G: the pin with a fading trail of dots behind it, so heading and motion read together.
  trail: { badge: { opacity: 0.3 }, train: { ring: 2, variant: 'trail' } },
  // H: inverted capsule: the vehicle body with a light fill and line-colour edge.
  capsuleinvert: { badge: { opacity: 0.3 }, train: { variant: 'capsuleinvert', letter: 'line' } },
};
export const DEFAULT_TREATMENT = 'none';

const BADGE = /^letter(-chip|-disc)?-\d+$/;
const OPACITY = { symbol: ['icon-opacity', 'text-opacity'], circle: ['circle-opacity', 'circle-stroke-opacity'] };

let saved = null; // layerId -> { type, paint, layout }

function restore(map) {
  if (!saved) return;
  for (const [id, o] of saved) {
    if (!map.getLayer(id)) continue;
    try {
      for (const [p, v] of Object.entries(o.paint)) map.setPaintProperty(id, p, v ?? null);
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
    const o = { type: layer.type, paint: {} };
    for (const p of props) o.paint[p] = layer.paint?.[p];
    saved.set(layer.id, o);
    try {
      if (opacity !== undefined) for (const p of props) {
        const base = o.paint[p] ?? 1;
        map.setPaintProperty(layer.id, p, typeof base === 'number' ? base * opacity : ['*', base, opacity]);
      }
    } catch { /* a layer that lacks the property keeps its look */ }
  }
}

/** Live off, or the style changed under Live: the badges are as the static map draws them. */
export function clearBadges(map) { restore(map); }
