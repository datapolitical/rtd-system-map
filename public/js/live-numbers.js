// Where a bus's route number sits: on a side of its own pin that is clear of map labels.
// Pins may overlap each other (crowding is accepted); a number must never sit on a station,
// place or street name, a route's own label or a station mark. All geometry is in screen px.

export const NUMBER_SIDES = ['b', 'r', 'l', 't'];

/** The box a number would fill beside a pin centred at (x, y); `side` is below, right, left or top. */
export function numberBox(side, x, y, text, { radius, size = 11.5, gap = 2 }) {
  const w = Math.max(1, String(text).length) * size * 0.64 + 3, h = size + 2;
  if (side === 'r') return [x + radius + gap, y - h / 2, x + radius + gap + w, y + h / 2];
  if (side === 'l') return [x - radius - gap - w, y - h / 2, x - radius - gap, y + h / 2];
  if (side === 't') return [x - w / 2, y - radius - gap - h, x + w / 2, y - radius - gap];
  return [x - w / 2, y + radius + gap, x + w / 2, y + radius + gap + h];
}

/** First side whose box misses every label, else 'x' (no number: no clear spot beside this pin). */
export function chooseSide(x, y, text, hitsLabel, geometry, sides = NUMBER_SIDES) {
  for (const side of sides) if (!hitsLabel(numberBox(side, x, y, text, geometry))) return side;
  return 'x';
}

/** Symbol layers that read as map names or marks: not Live's own, not the invisible keep-off ones. */
export function labelLayerIds(style) {
  return (style?.layers ?? []).filter((l) => l.type === 'symbol' && !l.id.startsWith('live-')
    && (l.layout?.['text-field'] || l.layout?.['icon-image']) && l.paint?.['text-opacity'] !== 0
    && l.layout?.visibility !== 'none').map((l) => l.id);
}

/** Sets `side` on each bus feature in view; the rest keep what they had. Returns how many moved. */
export function placeNumbers(map, features, radius) {
  const style = map.getStyle?.();
  const layers = labelLayerIds(style);
  const c = map.getCanvas?.();
  if (!c || !map.project || !map.queryRenderedFeatures) return 0;
  const W = c.clientWidth, H = c.clientHeight;
  const hits = (b) => layers.length > 0 && map.queryRenderedFeatures([[b[0], b[1]], [b[2], b[3]]], { layers }).length > 0;
  let changed = 0;
  for (const f of features) {
    if (f.properties.mode !== 'bus') continue;
    const { x, y } = map.project(f.geometry.coordinates);
    if (x < -30 || y < -30 || x > W + 30 || y > H + 30) continue;
    const side = chooseSide(x, y, f.properties.route, hits, { radius });
    if (f.properties.side !== side) { f.properties.side = side; changed++; }
  }
  return changed;
}
