// Draws every sheet from the build's output: public/data/sheet-<n>.geojson.
// `npm run build:data` runs this last; `npm run build:sheets` runs it alone to
// redraw from the data on disk, then retakes the loading pictures.
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { drawSheet, districtShape, sheetExtent, sheetAt, withServedStops } from './lib/sheets.mjs';
import { sheetsCode } from './lib/fingerprint.mjs';
import { chooseLabelSides, chooseNameSides, letteringPlan, planReport, routeEndsFile, withRouteEnds } from './lib/lettering-plan.mjs';
import { DRAWINGS, listKey } from '../public/js/sheets/style.js';
import { resolveVisualFixes, visualFixReport } from './lib/visual-fixes.mjs';
import visualFixes from './visual-fixes.json' with { type: 'json' };
import { selectableStops } from '../public/js/route-stops.js';

// The picture must match both the built transit drawing and the code that inks it.
export async function drawingFingerprint(sheet) {
  const hash = createHash('sha256');
  for (const name of ['sheets/style.js', 'sheets/main.js', 'sheets/drawing-handoff.js', 'sheets/view.js', 'sheets/zoomin.js', 'color.js']) {
    hash.update(await readFile(new URL(`../public/js/${name}`, import.meta.url)));
  }
  return hash.update(JSON.stringify(sheet)).digest('hex');
}

export async function writeSheets(dir) {
  const read = async (name) => JSON.parse(await readFile(path.join(dir, `${name}.geojson`), 'utf8'));
  // Bus stations' halls are drawn where the build found them; a build without them draws none.
  // The line-end signs' chosen sides (labels.mjs, labels.geojson): the sheet places each
  // sign's chips on them. A data folder without it draws the signs centred, as before.
  const data = { routes: await read('routes'), stations: await read('stations'), streets: await read('streets'), terminals: await read('terminals').catch(() => null), stops: await read('stops').catch(() => null), labels: await read('labels').catch(() => null) };
  // Visual overrides are resolved once against RTD's source geometry, not once per drawing: one
  // fingerprint therefore covers every zoom the pin names. #234/#156 will consume the live pins
  // when the lettering plan places them; an empty register leaves every drawing unchanged.
  const fixes = resolveVisualFixes(visualFixes, data);
  const fixReport = visualFixReport(fixes);
  for (const skipped of fixes.skipped) console.warn(`visual fix ${skipped.key} skipped: ${skipped.reason}`);
  console.log(`visual fixes: ${fixReport.live} live pins (resolved only, not yet applied to any drawing), ${fixReport.skipped.length} skipped`);
  // Where the page opens (the hub), and the names the sheets give their stations.
  let hub = null;
  let opening;
  const named = new Set();
  // Each rail line's colour from RTD's data: the page sets each theme's ink from these (public/js/sheets/style.js).
  const colors = new Set();
  // What the whole-district sheet draws, end to end: stepping out to it frames this (#152).
  let frame = null;
  // RTD's stop groups (15th & 17th downtown): the page shows each one's key on the screen while
  // one of its lettered stops is in view on a sheet that draws them (public/js/sheets/main.js).
  const groups = [];
  // Every list a feature carries (a label's offset), by property: a tile can't hold a list, so the
  // tiles name each by its text and the page looks it up here (public/js/sheets/style.js, listKey).
  const drawingLists = {};
  // The routes a sheet that draws every route draws (sheet 2), for an address that names one: the
  // page keeps the pick only if the sheets still draw it (public/js/sheets/address.js, drawsRoute).
  const drawnRoutes = { rail: new Set(), bus: new Set() };
  const listsOf = (features) => {
    const lists = {};
    for (const f of features) for (const [k, v] of Object.entries(f.properties)) if (Array.isArray(v)) (lists[k] ??= new Map()).set(listKey(v), v);
    return Object.fromEntries(Object.entries(lists).map(([k, m]) => [k, [...m.values()]]));
  };
  // Every kind of our own lettering goes into the plan (#234, #156).
  const planKinds = new Set(['station', 'letter', 'bus-label', 'bus-stack', 'bus-street', 'hall-label', 'hall-name']);
  const planDrawings = [];
  const introducedAt = new Map();
  // First choose each station name's side once across every drawing (#331): the widest-first
  // pass records the side each drawing could set, then the joint choice is made before any
  // drawing is written. The redraw below carries that side as a preference, so the produced
  // sheets and the plan both use the same decision.
  const optionDrawings = [];
  {
    let prior = null;
    for (const { zoom } of DRAWINGS) {
      const sheet = sheetAt(zoom);
      const drawn = drawSheet(data, sheet, { continuous: true, wider: prior, wantLabelOptions: true });
      optionDrawings.push({ id: sheet.id, zoom: sheet.zoom, names: drawn.nameOptions ?? [], labels: drawn.labelOptions ?? [] });
      prior = { zoom: sheet.zoom, features: drawn.features };
    }
  }
  const nameSides = chooseNameSides(optionDrawings);
  // Route lists and street names choose their side the same way, once across every
  // drawing (#331): the side fewest drawings cannot set, from what each drawing could set.
  const sidePlan = chooseLabelSides(optionDrawings);
  console.log(`joint lettering sides: ${sidePlan.length} route-list/street-name stops, ${new Set(sidePlan.map((e) => e.side)).size} sides chosen`);
  // Widest first: each drawing is handed the one before it, whose street names it keeps (#159).
  let wider = null;
  const streetNames = [];
  for (const { zoom } of DRAWINGS) {
    const sheet = sheetAt(zoom);
    const drawn = drawSheet(data, sheet, { continuous: true, wider, nameSides, sidePlan });
    wider = { zoom: sheet.zoom, features: drawn.features };
    const { nameHandover = [] } = drawn;
    delete drawn.nameHandover;
    delete drawn.nameOptions;
    delete drawn.labelOptions;
    streetNames.push(...nameHandover);
    if (nameHandover.length) {
      const n = (outcome) => nameHandover.filter((e) => e.outcome === outcome).length;
      console.log(`street names into zoom ${sheet.zoom}: ${n('kept')} kept, ${n('carried')} carried, ${n('gave-way')} gave way`);
    }
    drawn.features = drawn.features.filter((f) => {
      if (f.properties.kind !== 'group-key') return true;
      const { group, title, rows } = f.properties;
      groups[group] ??= { title, rows, at: {} };
      groups[group].at[sheet.id] = f.geometry.coordinates;
      return false;
    });
    for (const { properties: p } of drawn.features) {
      const kind = p.kind === 'station' ? p.shape : p.stationId != null ? 'name' : null;
      if (!kind) continue;
      const key = `${kind}:${p.stationId ?? p.id}`;
      if (!introducedAt.has(key)) introducedAt.set(key, zoom);
      if (introducedAt.get(key) === zoom) p.introduced = true;
    }
    if (sheet.whole) frame = withServedStops(sheetExtent(drawn, sheet), data.stops);
    // Each route's whole line is drawn only for a picked route, so it is a file of its own that the
    // page asks for at the first pick (#193): about 40% of each sheet's bytes otherwise.
    const routeLines = drawn.features.filter((f) => f.properties.kind === 'route-line');
    drawn.features = drawn.features.filter((f) => f.properties.kind !== 'route-line');
    await writeFile(path.join(dir, `sheet-${sheet.id}-routes.geojson`), JSON.stringify({ type: 'FeatureCollection', features: routeLines }));
    if (sheet.opens) { hub = drawn.hub; opening = drawn; }
    if (sheet.id === 2) {
      for (const { properties: p } of drawn.features) {
        if (typeof p.route === 'string') drawnRoutes.rail.add(p.route);
        if (typeof p.routes === 'string') for (const r of p.routes.split(/, */)) if (r) drawnRoutes.bus.add(r);
      }
    }
    for (const f of drawn.features) if (f.properties.shape === 'name') named.add(f.properties.name);
    for (const f of drawn.features) if (f.properties.kind === 'rail') colors.add(f.properties.color);
    await writeFile(path.join(dir, `sheet-${sheet.id}.geojson`), JSON.stringify(drawn));
    if (sheet.id === DRAWINGS.at(-1).id) {
      await writeFile(path.join(dir, 'route-stops.geojson'), JSON.stringify(selectableStops(drawn, data.stations, data.stops, data.routes)));
    }
    planDrawings.push({ id: sheet.id, zoom: sheet.zoom, features: drawn.features.filter((f) => planKinds.has(f.properties.kind)) });
    drawingLists[sheet.id] = listsOf([...drawn.features, ...routeLines]);
    const count = (kind) => drawn.features.filter((f) => f.properties.kind === kind).length;
    console.log(`sheet ${sheet.id} (zoom ${sheet.zoom}): ${count('rail')} rail lines, ${drawn.features.filter((f) => f.properties.shape === 'name' && !f.properties.alt && !f.properties.edge).length} station names (${drawn.features.filter((f) => f.properties.shape === 'name' && f.properties.alt && !f.properties.edge).length} placed again for a pick), ${drawn.features.filter((f) => f.properties.kind === 'letter' && !f.properties.edge).length} letters, ${count('bus')} bus streets`);
  }
  // One carried lettering plan (#234, #156): old labels claim their ground before new
  // ones, and every move, handover or disappearance has its reason in the plan.
  // A picked route's end names join the one plan (#331): each end's side, and the drawings
  // where a station name beside it already says the place. A build without the directory
  // plans no ends, and the page names them from the directory as before.
  const directory = await readFile(path.join(dir, 'directory.json'), 'utf8').then(JSON.parse).catch(() => null);
  const plan = withRouteEnds(letteringPlan(planDrawings, { carry: true, streetNames }), planDrawings, directory);
  await writeFile(path.join(dir, 'route-ends.json'), JSON.stringify(routeEndsFile(plan)));
  const report = planReport(plan);
  // What became of each wider drawing's street names; the page never asks for the plan.
  plan.streetNames = streetNames;
  const raw = JSON.stringify(plan);
  await writeFile(path.join(dir, 'lettering-plan.json'), raw);
  console.log(`lettering plan: ${report.labels} labels on ${report.stops} drawings (${Object.entries(report.byKind).map(([k, n]) => `${n} ${k}`).join(', ')}), ${
    (Buffer.byteLength(raw) / 1e3).toFixed(0)} KB raw and ${(gzipSync(raw).length / 1e3).toFixed(0)} KB gzipped; ${
    report.overlap.count} overlapping label pairs, ${report.carry.count} unrecorded zoom changes, ${report.sides.count} unexplained side changes and ${report.losses.length} street names lost; route ends: ${report.routeEnds.labels} tracks, ${report.routeEnds.carried.length} carried by a station name, ${report.routeEnds.crowded.length} crowded stops, ${report.routeEnds.overlaps.length} overlapping their own route's other end`);
  // RTD's district, for the towns the whole-district sheet names (#152). A build without it names every town.
  const district = districtShape(await read('boundary').catch(() => null));
  await writeFile(path.join(dir, 'sheets.json'), JSON.stringify({ drawing: await drawingFingerprint(opening), code: await sheetsCode(), hub, stations: [...named], colors: [...colors], district, frame, groups: groups.filter(Boolean), visualFixes: fixReport,
    routes: { rail: [...drawnRoutes.rail].sort(), bus: [...drawnRoutes.bus].sort() },
    drawingLists }));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await writeSheets(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'data'));
}
