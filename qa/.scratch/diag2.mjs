// After rebuilding sheets with the fix: where are route lists 38 (z14) and FF (z12) now,
// do they continue to the next zoom, and what side is Union Station's name on per zoom?
import { readFileSync } from 'node:fs';
import { toPx } from '../../scripts/lib/sheets.mjs';
const plan = JSON.parse(readFileSync('public/data/lettering-plan.json', 'utf8'));
const near = (label, zoom, place, px) => label.stops.some((s) => {
  if (s.zoom !== zoom) return false;
  const [x, y] = toPx(place, zoom), [sx, sy] = toPx(s.at, zoom);
  return Math.hypot(x - sx, y - sy) <= px;
});
for (const [text, zoom, place, next] of [['38', 14, [-104.918313, 39.774223], 16], ['FF', 12, [-104.831573, 39.752535], 14]]) {
  const hits = plan.labels.filter((l) => l.kind === 'route-list' && l.stops.some((s) => s.zoom === zoom && s.text === text));
  console.log(`${text} at z${zoom}: ${hits.length} labels`);
  for (const l of hits) {
    const s = l.stops.find((x) => x.zoom === zoom);
    const [x, y] = toPx(place, zoom), [sx, sy] = toPx(s.at, zoom);
    console.log(`  ${l.id} at=${JSON.stringify(s.at)} dist=${Math.hypot(x - sx, y - sy).toFixed(1)}px zooms=${l.stops.map((x) => x.zoom).join(',')} continues=${l.stops.some((x) => x.zoom === next)}`);
  }
}
for (const l of plan.labels) {
  if (l.kind !== 'station-name' || !l.stops.some((s) => s.text.includes('Union'))) continue;
  console.log(`Union ${l.id}: ${l.stops.map((s) => `z${s.zoom} ${s.text} ${s.side}`).join(' | ')}`);
}
const bad = plan.labels.flatMap((l) => (l.stops ?? []).filter((s) => s.sideWhy && /not clear/.test(s.sideWhy)).map((s) => `${l.id} z${s.zoom}: ${s.sideWhy}`));
console.log(`station-name side deviations with 'not clear': ${bad.length}`);
for (const b of bad.slice(0, 20)) console.log('  ', b);
