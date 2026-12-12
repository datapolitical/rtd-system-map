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

/** A line badge's disc is a circle layer (`letter-disc`) in the sheets that do not draw it as an icon; its letter layer's text is
 * smaller than the disc, so the disc has to be asked about too (#418, #422: marks sat on the badges' edges). Principle 2. */
export const isBadgeDisc = (l) => l.type === 'circle' && /^letter-disc(-|$)/.test(l.id) && l.layout?.visibility !== 'none' && l.paint?.['circle-opacity'] !== 0;

/** Layers that read as map names or marks: symbols (not Live's own, not the invisible keep-off ones) and the badge discs. */
export function labelLayerIds(style) {
  return (style?.layers ?? []).filter((l) => isBadgeDisc(l) || (l.type === 'symbol' && !l.id.startsWith('live-')
    && (l.layout?.['text-field'] || l.layout?.['icon-image']) && l.paint?.['text-opacity'] !== 0
    && l.layout?.visibility !== 'none')).map((l) => l.id);
}

const meets = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];

/** Sets `side` on each bus feature in view; the rest keep what they had. Returns how many moved.
 * A number also keeps off every pin in view and off the numbers already placed, so a crowd
 * reads as separate numbers rather than "1212"; a pin with no clear side may take a spot over a neighbouring pin; only a pin boxed in by labels or numbers shows none. */
export function placeNumbers(map, features, radius) {
  const style = map.getStyle?.();
  const layers = labelLayerIds(style);
  const c = map.getCanvas?.();
  if (!c || !map.project || !map.queryRenderedFeatures) return 0;
  const W = c.clientWidth, H = c.clientHeight;
  const live = () => layers.filter((id) => !map.getLayer || map.getLayer(id));
  const mapHits = (b) => { const ids = live(); return ids.length > 0 && map.queryRenderedFeatures([[b[0], b[1]], [b[2], b[3]]], { layers: ids }).length > 0; };
  const inView = [];
  for (const f of features) {
    if (f.properties.mode !== 'bus' && f.properties.mode !== 'rail') continue;
    const { x, y } = map.project(f.geometry.coordinates);
    if (x < -30 || y < -30 || x > W + 30 || y > H + 30) continue;
    inView.push({ f, x, y });
  }
  const pins = inView.map(({ x, y }) => [x - radius, y - radius, x + radius, y + radius]);
  const placed = [];
  let changed = 0;
  inView.forEach(({ f, x, y }, i) => {
    if (f.properties.mode !== 'bus') return;
    const hits = (b) => mapHits(b) || placed.some((q) => meets(b, q)) || pins.some((q, j) => j !== i && meets(b, q));
    let side = chooseSide(x, y, f.properties.route, hits, { radius });
    // In a crowd no side clears every other pin; a number may then sit over a neighbouring pin
    // (the pins are small dots) but never over a map label or another number: a bus with a
    // number beats one without (Chris, 2026-12-10).
    if (side === 'x') side = chooseSide(x, y, f.properties.route, (b) => mapHits(b) || placed.some((q) => meets(b, q)), { radius });
    if (side !== 'x') placed.push(numberBox(side, x, y, f.properties.route, { radius }));
    if (f.properties.side !== side) { f.properties.side = side; changed++; }
  });
  return changed;
}
