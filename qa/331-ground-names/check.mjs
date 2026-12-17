// Numeric evidence for the ground-name adapter (#235 <-> the common planner,
// #331; inventory row 7800388133). The adapter changes no placement and no
// drawing, so a picture cannot differ: what can be measured is the reserved
// transit ink it exposes at the wide drawings, and that it is exactly the room
// basenames already kept ground names out of (roomOfPlan).
//
// Reads the real built lettering plan (public/data/lettering-plan.json) at the
// brief's z10 and z12. Writes nothing; prints a table and a digest of the
// obstacle boxes, rounded to 0.01 px and sorted, so two runs (or two branches)
// can be compared numerically.
//
//   node qa/331-ground-names/check.mjs
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { GROUND_NAME_CONTRACT, groundNameObstacles, roomOfPlan } from '../../scripts/lib/basenames.mjs';

const plan = JSON.parse(readFileSync(new URL('../../public/data/lettering-plan.json', import.meta.url), 'utf8'));
const digest = (boxes) => createHash('sha256')
  .update(boxes.map(([a, b, c, d]) => [a, b, c, d].map((v) => v.toFixed(2)).join(',')).sort().join(';'))
  .digest('hex').slice(0, 16);

console.log(`contract ${GROUND_NAME_CONTRACT}; plan version ${plan.version}; ${plan.labels.length} labels`);
for (const zoom of [10, 12]) {
  const obstacles = groundNameObstacles(plan, zoom);
  const room = roomOfPlan(plan, zoom);
  const same = JSON.stringify(obstacles.map((o) => o.box)) === JSON.stringify(room.all);
  const byKind = {};
  for (const o of obstacles) byKind[o.kind] = (byKind[o.kind] ?? 0) + 1;
  console.log(`z${zoom}: ${obstacles.length} obstacles (${Object.entries(byKind).sort().map(([k, v]) => `${k} ${v}`).join(', ')}); roomOfPlan identical: ${same}; digest ${digest(obstacles.map((o) => o.box))}`);
}
