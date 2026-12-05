// Picture-only mock for #308's alternative: ease the bright street's width into the quiet street
// that carries straight on, over about 110 m. It edits the built drawings in public/data (which
// git ignores) at the one corner pictured; it is not a rule the build uses. Run after
// `npm run build:data`, then `node scripts/tiles.mjs`; rebuild the drawings to undo it.
import fs from 'node:fs';

// Where the bright street turns off, as each drawing places it.
const CORNERS = { 2: [-104.9132, 39.6487], 3: [-104.9132, 39.6489], 4: [-104.9130, 39.6487] };
const STEPS = [[50, 'c10'], [110, 'c15']]; // metres from the corner, class drawn up to there
const metres = (a, b) => Math.hypot((a[0] - b[0]) * 111320 * Math.cos(a[1] * Math.PI / 180), (a[1] - b[1]) * 110540);
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

for (const n of [2, 3, 4]) {
  const CORNER = CORNERS[n];
  const file = new URL(`../../public/data/sheet-${n}.geojson`, import.meta.url);
  const sheet = JSON.parse(fs.readFileSync(file));
  // The quiet street's pieces, walked outward (south) from the corner.
  let at = CORNER, gone = 0, step = 0, reach = 40;
  const added = [], used = new Set();
  while (step < STEPS.length) {
    const found = sheet.features.find((f) => !used.has(f) && f.properties.kind === 'bus' && f.properties.cls === 'c30'
      && [f.geometry.coordinates[0], f.geometry.coordinates.at(-1)].some((p) => metres(p, at) < reach && p[1] <= CORNER[1] + 0.0002)
      && f.geometry.coordinates.some((p) => p[1] < at[1] - 0.00005));
    if (!found) break;
    used.add(found);
    let path = found.geometry.coordinates;
    if (metres(path.at(-1), at) < metres(path[0], at)) path = [...path].reverse();
    let run = [path[0]];
    for (let i = 1; i < path.length && step < STEPS.length; i++) {
      let a = path[i - 1];
      const b = path[i];
      while (step < STEPS.length && gone + metres(a, b) >= STEPS[step][0]) {
        const cut = lerp(a, b, (STEPS[step][0] - gone) / metres(a, b));
        run.push(cut);
        added.push({ type: 'Feature', properties: { ...found.properties, cls: STEPS[step][1] }, geometry: { type: 'LineString', coordinates: run } });
        gone = STEPS[step][0];
        a = cut;
        run = [cut];
        step += 1;
      }
      if (step < STEPS.length) { gone += metres(a, b); run.push(b); }
      else found.geometry.coordinates = [a, ...path.slice(i)];
    }
    if (step < STEPS.length) {
      if (run.length > 1) added.push({ type: 'Feature', properties: { ...found.properties, cls: STEPS[step][1] }, geometry: { type: 'LineString', coordinates: run } });
      sheet.features.splice(sheet.features.indexOf(found), 1);
    }
    at = path.at(-1);
    reach = 5;
  }
  sheet.features.push(...added);
  fs.writeFileSync(file, JSON.stringify(sheet));
  console.log(`sheet-${n}: ${added.length} eased pieces, ${Math.round(gone)} m`);
  if (!added.length) process.exitCode = 1;
}
