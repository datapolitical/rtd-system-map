// Nearest route-list labels to the pinned places for 37 (z14) and 38 (z14), with
// distances, zoom spans and whether they continue to z16.
import { readFileSync } from 'node:fs';
import { toPx } from '../../scripts/lib/sheets.mjs';
const plan = JSON.parse(readFileSync('public/data/lettering-plan.json', 'utf8'));
for (const [text, zoom, place, next] of [['37', 14, [-104.824451, 39.763497], 16], ['38', 14, [-104.92036, 39.7747], 16]]) {
  const rows = [];
  for (const l of plan.labels) {
    if (l.kind !== 'route-list') continue;
    const s = l.stops.find((x) => x.zoom === zoom && x.text === text);
    if (!s) continue;
    const [x, y] = toPx(place, zoom), [sx, sy] = toPx(s.at, zoom);
    rows.push({ id: l.id, at: s.at, d: Math.hypot(x - sx, y - sy), zooms: l.stops.map((x2) => x2.zoom), cont: l.stops.some((x2) => x2.zoom === next) });
  }
  rows.sort((a, b) => a.d - b.d);
  console.log(`${text} nearest at z${zoom} (pin ${JSON.stringify(place)}):`);
  for (const r of rows.slice(0, 4)) console.log(`  ${r.id} at=${JSON.stringify(r.at)} dist=${r.d.toFixed(1)} zooms=${r.zooms.join(',')} continues=${r.cont}`);
}
