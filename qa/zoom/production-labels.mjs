// Fixed, unpicked station-name candidates from the production drawing.
// Line-placed and variable-anchor symbols require separate MapLibre evidence.
import { DRAWINGS } from '../../public/js/sheets/style.js';
import { SIZES } from '../../scripts/lib/sheets.mjs';
import { toWorld, toLonLat } from '../drawn/mercator.mjs';

export function fixedStationCandidates(features, referenceZoom, zoom) {
  const i = DRAWINGS.findIndex((d) => d.zoom === referenceZoom);
  if (i < 0 || zoom < referenceZoom || (DRAWINGS[i + 1] && zoom >= DRAWINGS[i + 1].zoom)) throw new Error('Zoom is outside the drawing band');
  const drawing = DRAWINGS[i], next = DRAWINGS[i + 1];
  return features.flatMap((feature, index) => {
    const p = feature.properties;
    if (p?.kind !== 'station' || p.shape !== 'name' || p.alt || p.edge) return [];
    const box = String(p.bx ?? '').split(',').map(Number);
    if (feature.geometry?.type !== 'Point' || box.length !== 4 || !box.every(Number.isFinite) || box[2] <= box[0] || box[3] <= box[1]) throw new Error(`Invalid station-name box ${index}`);
    const start = p.minor ? SIZES.nameMinor : SIZES.name[drawing.id];
    const end = next ? (p.minor ? SIZES.nameMinor : SIZES.name[next.id]) : start;
    const duration = next ? next.zoom - referenceZoom : 1;
    const lerp = (a, b, t) => a + (b - a) * Math.max(0, Math.min(1, t));
    let size = lerp(start, end, (zoom - referenceZoom) / duration);
    if (referenceZoom > 10 && p.introduced === true) {
      const half = start + 0.5 / duration * (end - start);
      size = zoom < referenceZoom + 0.5 ? lerp(start * 0.35, half, (zoom - referenceZoom) / 0.5)
        : next ? lerp(half, end, (zoom - referenceZoom - 0.5) / (duration - 0.5)) : start;
    }
    const scale = size / start, anchor = feature.geometry.coordinates, origin = toWorld(anchor, zoom);
    const offset = [(box[0] + box[2]) / 2 * scale, (box[1] + box[3]) / 2 * scale];
    const at = toLonLat(origin.map((v, i) => v + offset[i]), zoom);
    return [{ id: `station-name:${p.id}:${p.nid ?? index}`, kind: 'station-name', text: p.text, anchor, offset, at, angle: 0,
      room: [(box[2] - box[0]) * scale, (box[3] - box[1]) * scale] }];
  });
}
