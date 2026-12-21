// What `npm run deploy` runs first (and `npm run build`): it builds nothing, it
// checks that the built site on disk is whole and current, and fails the deploy
// if not, so the live site stays as it was (DESIGN.md, "Zero maintenance",
// Rule 2). The data is built on our own machine with `npm run build:data` and
// uploaded by `npm run deploy`, not committed; this only makes sure what is
// about to go live is what that build made with the code going live beside it.
//
//   node scripts/publish-check.mjs
import { readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DRAWINGS } from '../public/js/sheets/style.js';
import { tileZoomProblems, pmtilesProblems } from './lib/tile-zooms.mjs';
import { dataCode, sheetsCode } from './lib/fingerprint.mjs';
import { drawingFingerprint } from './sheets.mjs';
import { groundNeeds, readPack } from './lib/basemap.mjs';
import { sketch } from './sketch.mjs';
import { tilesForBounds, TILES } from '../live/src/graphql.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, 'public', 'data');
const problems = [];

const json = async (name) => {
  try {
    return JSON.parse(await readFile(path.join(DATA, name), 'utf8'));
  } catch (err) {
    problems.push(`public/data/${name} is missing or unreadable (${err.code ?? err.message}): run \`npm run build:data\`, then \`npm run deploy\``);
    return null;
  }
};

const meta = await json('meta.json');
const sheets = await json('sheets.json');
// What the page loads: these, and one file per sheet.
await json('directory.json');
await json('live-groups.json');
await json('route-stops.geojson');
await json('route-ends.json');
// What a stop's or a station's card loads for its next departures (scripts/lib/departures.mjs).
await json('departures/index.json');
// The ground's place-name plan (scripts/basenames.mjs), which tiles.mjs bakes
// into the ground tiles before cutting them: without it every place name is
// drawn at its centre and the planned names never reach the live map (#1025).
const basenames = await json('basenames.json');
const drawn = {};
for (const sheet of DRAWINGS) drawn[sheet.id] = await json(`sheet-${sheet.id}.geojson`);

if (meta && meta.code !== (await dataCode())) {
  problems.push('the data build\'s code (scripts/build-data.mjs and what it imports) changed since public/data was built: run `npm run build:data`, then `npm run deploy`');
}
if (sheets && sheets.code !== (await sheetsCode())) {
  problems.push('the sheets\' code (scripts/sheets.mjs and what it imports) changed since they were drawn: run `npm run build:sheets`, then `npm run deploy` (commit public/index.html if the build changed it)');
}
// The relay's GraphQL grid (live/src/tiles.json) is derived from the built routes'
// bounds at build time; fail the deploy if the committed grid has gone stale
// against the data about to go live, instead of querying a smaller district.
try {
  const routesGeo = JSON.parse(await readFile(path.join(DATA, 'routes.geojson'), 'utf8'));
  let [bw, bs, be, bn] = [Infinity, Infinity, -Infinity, -Infinity];
  const walkBox = (c) => { if (typeof c[0] === 'number') { bw = Math.min(bw, c[0]); bs = Math.min(bs, c[1]); be = Math.max(be, c[0]); bn = Math.max(bn, c[1]); } else c.forEach(walkBox); };
  for (const f of routesGeo.features ?? []) walkBox(f.geometry.coordinates);
  if (Number.isFinite(bw)) {
    const want = tilesForBounds([bw, bs, be, bn]);
    const boundsOf = (t) => [t.minLng, t.minLat, t.maxLng, t.maxLat].join(',');
    if (want.length !== TILES.length || want.some((t, i) => boundsOf(t) !== boundsOf(TILES[i]))) {
      problems.push('live/src/tiles.json (the relay GraphQL grid) does not match the built routes bounds: run `npm run build:data`, then commit live/src/tiles.json');
    }
  }
} catch { /* no built routes on disk: the checks above already report the missing data */ }

const opens = DRAWINGS.find((s) => s.opens);
if (sheets && drawn[opens.id] && sheets.drawing !== (await drawingFingerprint(drawn[opens.id]))) {
  problems.push('the page\'s drawing code (public/js/sheets/, color.js) changed since the sheets were drawn: run `npm run build:sheets`, then `npm run deploy` (commit public/index.html if the build changed it)');
}

// The drawing programs the page builds ahead (index.html's head) were recorded from this drawing
// and this MapLibre; otherwise the phone builds programs the map never asks for.
const programs = await json('programs.json');
const maplibre = JSON.parse(await readFile(path.join(ROOT, 'node_modules', 'maplibre-gl', 'package.json'), 'utf8')).version;
if (sheets && programs && (programs.drawing !== sheets.drawing || programs.maplibre !== maplibre)) {
  problems.push('public/data/programs.json was recorded from another drawing or MapLibre: run `node scripts/poster-build.mjs`, then `npm run deploy`');
}
// The opening view (#poster's data-view and data-early: the early tiles and the loading sketch) was
// recorded from this drawing (scripts/poster.mjs).
const html = await readFile(path.join(ROOT, 'public', 'index.html'), 'utf8');
const poster = html.match(/<div id="poster"[^>]*\sdata-drawing="([^"]*)"/)?.[1];
if (sheets && poster !== sheets.drawing) {
  problems.push('the opening view in public/index.html was recorded from another drawing: run `node scripts/poster-build.mjs`, commit public/index.html, then `npm run deploy`');
}

// The first-frame bundle the page preloads (#587): a stale committed bundle would ship
// code older than the sources beside it, silently. Rebuild in memory and compare bytes.
try {
  const { bundleFirst } = await import('./bundle-first.mjs');
  const committed = await readFile(path.join(ROOT, 'public/js/sheets/first.js'), 'utf8').catch(() => null);
  if (committed !== (await bundleFirst().catch(() => null))) {
    problems.push('public/js/sheets/first.js is not the bundle of the current first-frame sources: run `node scripts/bundle-first.mjs`, commit public/js/sheets/first.js, then `npm run deploy`');
  }
} catch { problems.push('the first-frame bundle check could not run: run `node scripts/bundle-first.mjs --check`'); }

// The loading sketch is of these rail lines and this opening view (scripts/sketch.mjs).
const drawnSketch = html.match(/<svg id="sketch"[\s\S]*?<\/svg>/)?.[0];
const wantSketch = await sketch(path.join(ROOT, 'public') + path.sep).catch(() => null);
if (wantSketch && drawnSketch !== wantSketch) {
  problems.push('the loading sketch in public/index.html is not of the built rail lines: run `node scripts/sketch.mjs`, commit public/index.html, then `npm run deploy`');
}

// The ground is the site's own (scripts/basemap.mjs): there, with every property the style reads,
// and the one the opening view was recorded on.
const pack = await readPack();
if (!pack) problems.push('basemap/ has no ground tiles: run `npm run build:basemap` and commit basemap/');
else {
  if (basenames && basenames.source?.planet !== pack.planet) {
    problems.push(`public/data/basenames.json was planned on another ground (${basenames.source?.planet ?? 'unknown'}, basemap/ is ${pack.planet}): run \`npm run build:basenames\`, then \`node scripts/tiles.mjs\`, then \`npm run deploy\``);
  }
  if (basenames && !basenames.names?.length) {
    problems.push('public/data/basenames.json places no names: run `npm run build:basenames`, then `node scripts/tiles.mjs`, then `npm run deploy`');
  }
  for (const [layer, fields] of Object.entries(groundNeeds())) {
    const missing = fields.filter((f) => !pack.layers?.[layer]?.includes(f));
    if (!pack.layers?.[layer] || missing.length) problems.push(`the style reads the ground's ${layer}${missing.length ? ` (${missing.join(', ')})` : ''}, which basemap/ left out: run \`npm run build:basemap\` and commit basemap/`);
  }
  const shows = html.match(/<div id="poster"[^>]*\sdata-ground="([^"]*)"/)?.[1];
  if (shows !== pack.planet) problems.push(`the opening view in public/index.html was recorded on another ground (${shows || 'none'}, basemap/ is ${pack.planet}): run \`node scripts/poster-build.mjs\`, commit public/index.html, then \`npm run deploy\``);
}
// The tiles the page reads (scripts/tiles.mjs; git ignores them): each sheet, its route lines,
// and the ground. Without them the site would upload with no map drawn.
try {
  const builtManifest = JSON.parse(await readFile(path.join(ROOT, 'public/tiles/archives.json'), 'utf8'));
  const stamped = html.match(/<div id="poster"[^>]*\sdata-archives="([^"]*)"/)?.[1];
  let stampedList = null;
  try { stampedList = stamped ? JSON.parse(stamped.replaceAll('&quot;', '"').replaceAll('&amp;', '&')) : null; } catch { stampedList = null; }
  if (JSON.stringify(stampedList) !== JSON.stringify(builtManifest.archives)) {
    problems.push('the opening archive stamp in public/index.html does not match the built public/tiles/archives.json: run `node scripts/poster-build.mjs`, commit public/index.html, then `npm run deploy`');
  }
} catch { problems.push(...await tileZoomProblems(path.join(ROOT, 'public/tiles'))); }
problems.push(...await pmtilesProblems(path.join(ROOT, 'public/tiles')));
// What Cloudflare Pages takes: 20,000 files a site on its free plan (developers.cloudflare.com/pages/platform/limits).
const count = async (dir) => (await readdir(dir, { withFileTypes: true, recursive: true })).filter((d) => d.isFile()).length;
const files = await count(path.join(ROOT, 'public'));
if (files > 20000) problems.push(`public/ has ${files} files, more than the 20,000 Cloudflare Pages takes`);
else if (!problems.length) console.log(`${files} files to publish`);

if (problems.length) {
  console.error('Not publishing; the live site stays as it is:');
  for (const p of problems) console.error(`  - ${p}`);
  process.exit(1);
}
console.log(`Publishing the data built ${meta.built} (GTFS ${meta.sources?.gtfs?.version ?? meta.sources?.gtfs?.sha256?.slice(0, 12) ?? 'unknown'})`);
