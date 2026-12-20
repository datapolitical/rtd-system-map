// Prints why the two label-plan tests move when the bus snap cap changes (#1003).
//   node qa/1003-debug.mjs
import { readFileSync, existsSync } from 'node:fs';
import { SHEETS, toPx } from '../scripts/lib/sheets.mjs';
import { letteringPlan } from '../scripts/lib/lettering-plan.mjs';

const DATA = new URL('../public/data/', import.meta.url).pathname;
if (!existsSync(`${DATA}sheet-1.geojson`)) { console.log('no built data'); process.exit(0); }
const drawings = SHEETS.map(({ id, zoom }) => ({ id, zoom, features: JSON.parse(readFileSync(`${DATA}sheet-${id}.geojson`, 'utf8')).features }));
const plan = letteringPlan(drawings, { carry: true });
const pin = [-104.918381, 39.795022];
const [px, py] = toPx(pin, 12);
const ff = plan.labels.filter((l) => l.kind === 'route-list' && l.stops.some((s) => s.text === 'FF'));
console.log(`FF route-list labels: ${ff.length}`);
for (const l of ff) {
  const z12 = l.stops.filter((s) => s.zoom === 12), z14 = l.stops.filter((s) => s.zoom === 14);
  if (!z12.length && !z14.length) continue;
  const d = z12.length ? Math.round(Math.hypot(toPx(z12[0].at, 12)[0] - px, toPx(z12[0].at, 12)[1] - py)) : null;
  console.log(`  ${l.id} text=${JSON.stringify(l.stops[0]?.text)} z12=${z12.map((s) => s.at.join(',')).join(';') || '-'} z14=${z14.map((s) => s.at.join(',')).join(';') || '-'} ${d == null ? '' : `(${d} px from pin)`}`);
}
const near = plan.labels.filter((l) => l.kind === 'route-list' && l.stops.some((s) => s.zoom === 12))
  .map((l) => ({ l, d: Math.hypot(toPx(l.stops.find((s) => s.zoom === 12).at, 12)[0] - px, toPx(l.stops.find((s) => s.zoom === 12).at, 12)[1] - py) }))
  .filter((x) => x.d < 1200).sort((a, b) => a.d - b.d);
console.log('nearest route-list labels at 12:', near.slice(0, 8).map((x) => `${x.l.stops[0]?.text}@${Math.round(x.d)}px`).join(' | '));
const tm = plan.labels.filter((l) => l.kind === 'street-name' && l.stops.some((s) => /Table Mesa/.test(s.text ?? '')));
console.log(`Table Mesa labels: ${tm.length}`);
for (const l of tm) console.log(`  ${l.id} text=${JSON.stringify(l.stops[0]?.text)} stops=${l.stops.map((s) => `${s.zoom}:${s.at.join(',')}`).join(' ')}`);
