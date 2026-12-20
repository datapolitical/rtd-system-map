// Switching theme recolours the style already on the map instead of replacing it (#978).
// map.setStyle serializes, clones and diffs every layer before it applies anything, which
// blocked the page for about a second at 4x CPU; the difference between the two themes is
// only paint, layout, filters and a few layers that exist in one theme.
import { drawingId } from './drawing-handoff.js';

export const layerGroup = (layer) => String(drawingId(layer) ?? 'shared');

/** The changes from one theme's style to the other's, grouped by drawing, or null when the
 *  difference is more than applyThemeOps can do safely (the caller then replaces the style). */
export function themePlan(from, to) {
  for (const key of ['sprite', 'glyphs', 'projection']) if (JSON.stringify(from[key]) !== JSON.stringify(to[key])) return null;
  if (JSON.stringify(from.sources) !== JSON.stringify(to.sources)) return null;
  const was = new Map(from.layers.map((l) => [l.id, l]));
  const is = new Map(to.layers.map((l) => [l.id, l]));
  const ops = [];
  for (const [id, layer] of was) if (!is.has(id)) ops.push({ kind: 'remove', id, group: layerGroup(layer) });
  for (let at = 0; at < to.layers.length; at++) {
    const b = to.layers[at], a = was.get(b.id), group = layerGroup(b);
    if (!a) { ops.push({ kind: 'add', at, layer: b, group }); continue; }
    for (const key of ['type', 'source', 'source-layer', 'minzoom', 'maxzoom', 'metadata']) if (JSON.stringify(a[key]) !== JSON.stringify(b[key])) return null;
    if (JSON.stringify(a.filter) !== JSON.stringify(b.filter)) ops.push({ kind: 'filter', id: b.id, value: b.filter, group });
    for (const kind of ['paint', 'layout']) {
      const ap = a[kind] ?? {}, bp = b[kind] ?? {};
      for (const name of new Set([...Object.keys(ap), ...Object.keys(bp)])) {
        if (JSON.stringify(ap[name]) !== JSON.stringify(bp[name])) ops.push({ kind, id: b.id, name, value: bp[name], group });
      }
    }
  }
  const groups = new Map();
  for (const op of ops) {
    if (!groups.has(op.group)) groups.set(op.group, []);
    groups.get(op.group).push(op);
  }
  return { groups, order: to.layers.map((l) => l.id) };
}

// No validation on these: the style's own values are applied, already checked when it was built.
export function applyThemeOps(map, ops, order) {
  if (!ops) return;
  for (const op of ops) {
    if (op.kind === 'remove') { if (map.getLayer(op.id)) map.removeLayer(op.id); }
    else if (op.kind === 'add') {
      if (map.getLayer(op.layer.id)) continue;
      let before;
      for (let j = op.at + 1; j < order.length; j++) if (map.getLayer(order[j])) { before = order[j]; break; }
      map.style.addLayer(op.layer, before, { validate: false });
      map._update(true);
    }
    else if (!map.getLayer(op.id)) continue;
    else if (op.kind === 'paint') map.setPaintProperty(op.id, op.name, op.value, { validate: false });
    else if (op.kind === 'layout') map.setLayoutProperty(op.id, op.name, op.value, { validate: false });
    else if (op.kind === 'filter') map.setFilter(op.id, op.value, { validate: false });
  }
}
