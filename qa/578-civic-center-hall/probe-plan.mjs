
import { readFile } from 'node:fs/promises';
import { letteringPlan } from '../../scripts/lib/lettering-plan.mjs';
import { toPx } from '../../scripts/lib/sheets.mjs';
const planKinds = new Set(['station', 'letter', 'bus-label', 'bus-stack', 'bus-street', 'hall-label', 'hall-name']);
const strip = process.argv[2] === 'strip';
const drawings = [];
for (const id of [0, 1, 1.5, 2, 2.5, 3, 3.5, 4]) {
  const d = JSON.parse(await readFile(`public/data/sheet-${id}.geojson`, 'utf8'));
  const zoom = { 0: 8.75, 1: 10, 1.5: 11, 2: 12, 2.5: 13, 3: 14, 3.5: 15, 4: 16 }[id];
  let feats = d.features.filter((f) => planKinds.has(f.properties.kind));
  if (strip && (id === 2 || id === 2.5)) feats = feats.filter((f) => f.properties.kind !== 'hall-label');
  drawings.push({ id, zoom, features: feats });
}
const plan = letteringPlan(drawings, { carry: true, streetNames: [] });
for (const [text, place] of [['37', [-104.824451, 39.763497]], ['38', [-104.918313, 39.774223]]]) {
  const [x, y] = toPx(place, 14);
  let best = 1e9, bestId = null;
  for (const l of plan.labels) {
    if (l.kind !== 'route-list') continue;
    for (const s of l.stops) {
      if (s.zoom !== 14 || s.text !== text) continue;
      const [sx, sy] = toPx(s.at, 14);
      const d = Math.hypot(x - sx, y - sy);
      if (d < best) { best = d; bestId = l.id; }
    }
  }
  console.log(text, 'nearest z14 route-list dist px:', Math.round(best), bestId);
}
