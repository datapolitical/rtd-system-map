// The base map's place names, placed by our build (#235; plan #129, step 4).
//
// Reads the ground we hold (`basemap/`, #213) and the drawings the build made
// beside it, and writes the names each drawing may show as public/data/basenames.json.
// It draws nothing and changes no drawing: this is stage 1 of #235, the names
// the page's place layers letter today, ready for the lettering plan (#234)
// and the trial's drawings at 13 and 14.
//
//   npm run build:basenames
//
// from a build in public/data. No network; the ground is committed.
import { existsSync, readFileSync } from 'node:fs';
import { writeFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { readPack } from './lib/basemap.mjs';
import { ALL_PLACE_CLASSES, checkPlan, drawingsNeeded, intermediateFrames, markSharedStations, placeBaseNames, placeId, placeSize, planOf, readPlaces, roomOfPlan, roomOfSheet } from './lib/basenames.mjs';
import { SHEETS } from './lib/sheets.mjs';
import { DRAWINGS, placeClassesAt } from '../public/js/sheets/style.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, 'public', 'data');
const started = Date.now();

const pack = await readPack();
if (!pack) {
  console.error('basenames: no ground in basemap/ (run `npm run build:basemap`)');
  process.exit(1);
}
const at = Date.now();
// Every class the page letters (#331): cities and towns at the wide drawings,
// districts and neighbourhoods closer in — one common plan, each name checked
// on every drawing from its first zoom inward at one centre and side.
const { names, counts, deepZoom } = readPlaces(pack, { classes: ALL_PLACE_CLASSES });
const readMs = Date.now() - at;
if (!names.length) {
  console.error('basenames: the ground holds no place names the page letters; is the place layer still in basemap/?');
  process.exit(1);
}

// Every drawing at or past the shallowest zoom the ground carries these names
// at. Each name must fit every one of them at one ground position, so it never
// goes while zooming in; the closest drawing is where that costs the most.
const firstZoom = Math.min(...Object.keys(counts).map(Number));
const { need: sheets, missing } = drawingsNeeded(SHEETS, firstZoom, (s) => existsSync(path.join(DATA, `sheet-${s.id}.geojson`)));
if (!sheets.length || missing.length) {
  console.error(`basenames: no drawing at zoom ${(missing.length ? missing : [{ zoom: firstZoom }]).map((s) => s.zoom).join(', ')} in public/data, and the plan must be checked on every one (run \`npm run build:sheets\`)`);
  process.exit(1);
}

// #235 stage 2: reserve the lettering plan's carried ink too, so a new place
// placement avoids planned boxes (the exact ink), not only the drawn room's
// approximation of it. Absent plan, placement falls back to drawn room alone.
const planPath = path.join(DATA, 'lettering-plan.json');
const letteringPlan = existsSync(planPath) ? JSON.parse(readFileSync(planPath, 'utf8')) : null;

// The district's frame, for the whole-district sheet: its names are placed on
// the screen that shows the district, so one near the frame's edge keeps its
// text inward (basenames.mjs, placeBaseNames; main.js leaves a cut name off).
const sheetsDoc = existsSync(path.join(DATA, 'sheets.json')) ? JSON.parse(readFileSync(path.join(DATA, 'sheets.json'), 'utf8')) : null;
const districtFrame = sheetsDoc?.frame ?? null;
const frames = [];
// Where each station's name is drawn, by uppercased name: a place whose own
// station stands at it gives its name to the station (#1147).
const stationPoints = new Map();
for (const sheet of sheets) {
  const drawn = JSON.parse(readFileSync(path.join(DATA, `sheet-${sheet.id}.geojson`), 'utf8'));
  for (const f of drawn.features) {
    const p = f.properties ?? {};
    if (p.kind !== 'station' || p.shape !== 'name' || p.alt || p.edge || f.geometry?.type !== 'Point') continue;
    const key = String(p.name).toUpperCase();
    stationPoints.set(key, [...(stationPoints.get(key) ?? []), f.geometry.coordinates]);
  }
  const room = roomOfSheet(drawn, sheet);
  if (letteringPlan) roomOfPlan(letteringPlan, sheet.zoom, room);
  frames.push({ zoom: sheet.zoom, size: placeSize(sheet), classes: placeClassesAt(sheet.id, true), room, ...(sheet.whole && districtFrame ? { frame: districtFrame } : {}) });
}
// #235 stage 3: the drawings between sheets (11, 13, 15) carry planned ink no
// sheet frame sees; reserve it from the plan so a place is checked at every
// drawing the plan audit expands it to, not only at sheet zooms.
if (letteringPlan) {
  frames.push(...intermediateFrames(letteringPlan, DRAWINGS.filter((d) => d.zoom >= firstZoom), sheets.map((s) => s.zoom)));
  frames.sort((a, b) => a.zoom - b.zoom);
}

const withIds = names.map((r) => ({ ...r, id: placeId(r) }));
const marked = markSharedStations(withIds, stationPoints);
const placed = placeBaseNames(marked, frames);

const plan = planOf({
  ...placed,
  frames,
  source: {
    ground: pack.source,
    planet: pack.planet,
    groundZooms: pack.zooms,
    deepest: deepZoom,
    classes: [...new Set(withIds.map((r) => r.cls))].sort(),
    drawings: frames.map((f) => f.zoom),
  },
});

const problems = checkPlan(plan);
if (problems.length) {
  for (const p of problems.slice(0, 20)) console.error(`basenames: ${p}`);
  console.error(`basenames: ${problems.length} problem(s) in the plan; not written`);
  process.exit(1);
}

const file = path.join(DATA, 'basenames.json');
const body = `${JSON.stringify(plan)}\n`;
await writeFile(file, body);
const { size } = await stat(file);

const byClass = (list) => list.reduce((m, n) => ((m[n.cls] = (m[n.cls] ?? 0) + 1), m), {});
const countsOf = (list) => Object.entries(byClass(list)).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${v} ${k}`).join(', ');
const inventory = Object.entries(counts).sort(([a], [b]) => a - b).map(([z, c]) => `${z}: ${c.names} (${Object.entries(c.classes).sort().map(([k, v]) => `${v} ${k}`).join(', ')})`).join('; ');
console.log(`basenames: ground holds ${inventory}`);
const shared = placed.names.filter((n) => n.sharedStation).map((n) => n.name).sort();
console.log(`basenames: ${shared.length} place name(s) share a station's name at the place${shared.length ? `: ${shared.join(', ')}` : ''}`);
console.log(`basenames: ${placed.names.length} names placed (${countsOf(placed.names)}), ${placed.names.filter((n) => n.moved).length} moved, ${placed.dropped.length} with no room`);
// The placement table: per class, what the plan kept and what it could not fit.
// A class is checked only on the drawings that letter it (style.js
// placeClassesAt), so a dropped name means no room on its own drawings.
const allClasses = Object.keys(byClass([...names, ...placed.names]));
console.log(`basenames: class           placed  moved  side  dropped`);
for (const cls of allClasses) {
  const kept = placed.names.filter((n) => n.cls === cls);
  console.log(`basenames: ${cls.padEnd(15)} ${String(kept.length).padStart(6)} ${String(kept.filter((n) => n.moved).length).padStart(6)} ${String(kept.filter((n) => n.side !== 'center').length).padStart(5)} ${String(placed.dropped.filter((n) => n.cls === cls).length).padStart(8)}`);
}
const droppedNames = placed.dropped.map((n) => `${n.name} (${n.cls})`);
if (droppedNames.length) console.log(`basenames: dropped ${droppedNames.join(', ')}`);
const bands = [...new Map(frames.map((f) => [f.classes.join('+'), []])).keys()];
for (const band of bands) {
  const zooms = frames.filter((f) => f.classes.join('+') === band).map((f) => f.zoom);
  console.log(`basenames: ${band} lettered at ${zooms.join(', ')}`);
}
console.log(`basenames: drawings ${frames.map((f) => f.zoom).join(', ')}; read ${readMs} ms, placed in ${Date.now() - at - readMs} ms`);
console.log(`basenames: ${(size / 1024).toFixed(1)} KB (${(gzipSync(body).length / 1024).toFixed(1)} KB gzipped), total ${Date.now() - started} ms`);
console.log(`Wrote ${path.relative(ROOT, file)}`);
