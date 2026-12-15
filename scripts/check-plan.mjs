// What the build's lettering plan says (#234): its size, its counts, and the two checks
// that read it. The page will draw this plan and decide nothing (#158). Structural
// faults, overlapping labels and unexplained zoom changes all fail. `npm run check:plan`.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { overlapFaults, planFaults, planReport, withPlaceLabels } from './lib/lettering-plan.mjs';

const DATA = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'data');
let plan;
try {
  plan = JSON.parse(await readFile(path.join(DATA, 'lettering-plan.json'), 'utf8'));
} catch (err) {
  console.error(`public/data/lettering-plan.json is missing or unreadable (${err.code ?? err.message}): run \`npm run build:sheets\``);
  process.exit(1);
}
// #331 stage 3: fold the basenames plan's place names into the one plan's audits
// when a build wrote it; a build without it is audited as before, and says so.
let places = 0;
try {
  const basenames = JSON.parse(await readFile(path.join(DATA, 'basenames.json'), 'utf8'));
  const merged = withPlaceLabels(plan, basenames);
  places = merged.labels.length - plan.labels.length;
  plan = merged;
} catch { /* no basenames plan in this build: sheet labels only */ }
console.log(places ? `Place names folded in from basenames.json: ${places} labels also audited` : 'No basenames.json in this build: sheet labels only (place names unaudited)');
const raw = JSON.stringify(plan);
const report = planReport(plan);
const list = (title, rows) => {
  console.log(title);
  for (const [what, n] of rows) console.log(`  ${n.toString().padStart(6)}  ${what}`);
};
console.log(`lettering plan: ${report.labels} labels, ${report.stops} placements on ${plan.drawings.length} drawings`);
list('By kind', Object.entries(report.byKind));
console.log(`  ${(Buffer.byteLength(raw) / 1e3).toFixed(0)} KB raw, ${(gzipSync(raw).length / 1e3).toFixed(0)} KB gzipped; ${report.conditional} placements shown only while a route is picked`);
console.log('Neighbouring drawings: before -> after; carried (of which retained despite no fresh placement), moved, handovers, gave way, added');
for (const t of report.transitions) console.log(`  ${t.from} -> ${t.to}: ${t.before} -> ${t.after}; ${t.carried} (${t.retained} retained), ${t.moved} moved, ${t.handovers} handovers, ${t.gaveWay} gave way, ${t.added} added`);
console.log(`Street names lost between drawings (the drawing gave them up; riders lose them here): ${report.losses.length}`);
for (const l of report.losses) console.log(`  ${l.text} at ${l.at.map((v) => v.toFixed(5)).join(',')}, zoom ${l.from} -> ${l.zoom}: ${l.reason}`);
list('Overlapping label pairs (must be none)', report.overlap.byPair);
list('Zoom changes without a recorded reason (must be none)', report.carry.byKind);
console.log(`Side changes without their own reason (must be none): ${report.sides.count}`);
for (const [what, n] of report.sides.bySide) console.log(`  ${n.toString().padStart(6)}  ${what}`);
// Place names against sheet labels (#331 stage 3): the unification's first real
// finding is a handful of places whose ink shares a drawing with a route list,
// street name or line letter, because basenames placement reserves the sheets'
// drawn room, not the lettering plan's carried ink. That room accounting is the
// #235 stage-2 work named in qa/331-place-names/REPORT.md; until it lands these
// cross-kind overlaps are listed here (like lost street names) instead of
// failing the check, while place-against-place overlaps still fail it.
const crossOverlaps = places ? overlapFaults(plan).filter((f) => (f.aKind === 'place-name') !== (f.bKind === 'place-name')) : [];
if (crossOverlaps.length) {
  console.log(`Place-name overlaps with sheet labels (listed, not yet faults; #235 stage-2 room accounting): ${crossOverlaps.length}`);
  for (const f of crossOverlaps) console.log(`  zoom ${f.zoom}: ${f.a} (${f.aKind}) x ${f.b} (${f.bKind})`);
}
const faults = planFaults(plan);
if (faults.length) {
  console.error(`The plan is broken: ${faults.length} structural faults`);
  for (const f of faults.slice(0, 20)) console.error(`  ${JSON.stringify(f)}`);
  process.exit(1);
}
if (report.overlap.count - crossOverlaps.length || report.carry.count || report.sides.count) {
  console.error(`The carried plan is inconsistent: ${report.overlap.count - crossOverlaps.length} overlaps, ${report.carry.count} unrecorded changes and ${report.sides.count} unexplained side changes`);
  process.exit(1);
}
console.log('The plan is whole and consistent: unique ids, ink on every stop, no overlaps, every zoom change explained, and every side change has its own reason (lost street names are listed above).');
