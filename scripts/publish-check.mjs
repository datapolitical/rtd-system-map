// What `npm run deploy` runs first (and `npm run build`): it builds nothing, it
// checks that the built site on disk is whole and current, and fails the deploy
// if not, so the live site stays as it was (DESIGN.md, "Zero maintenance",
// Rule 2). The data is built on our own machine with `npm run build:data` and
// uploaded by `npm run deploy`, not committed; this only makes sure what is
// about to go live is what that build made with the code going live beside it.
//
//   node scripts/publish-check.mjs
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DRAWINGS, drawingTileZooms } from '../public/js/sheets/style.js';
import { dataCode, sheetsCode } from './lib/fingerprint.mjs';
import { drawingFingerprint } from './sheets.mjs';
import { groundNeeds, readPack } from './lib/basemap.mjs';
import { sketch } from './sketch.mjs';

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
// What a stop's or a station's card loads for its next departures (scripts/lib/departures.mjs).
await json('departures/index.json');
const drawn = {};
for (const sheet of DRAWINGS) drawn[sheet.id] = await json(`sheet-${sheet.id}.geojson`);

if (meta && meta.code !== (await dataCode())) {
  problems.push('the data build\'s code (scripts/build-data.mjs and what it imports) changed since public/data was built: run `npm run build:data`, then `npm run deploy`');
}
if (sheets && sheets.code !== (await sheetsCode())) {
  problems.push('the sheets\' code (scripts/sheets.mjs and what it imports) changed since they were drawn: run `npm run build:sheets`, then `npm run deploy` (commit public/index.html if the build changed it)');
}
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
  for (const [layer, fields] of Object.entries(groundNeeds())) {
    const missing = fields.filter((f) => !pack.layers?.[layer]?.includes(f));
    if (!pack.layers?.[layer] || missing.length) problems.push(`the style reads the ground's ${layer}${missing.length ? ` (${missing.join(', ')})` : ''}, which basemap/ left out: run \`npm run build:basemap\` and commit basemap/`);
  }
  const shows = html.match(/<div id="poster"[^>]*\sdata-ground="([^"]*)"/)?.[1];
  if (shows !== pack.planet) problems.push(`the opening view in public/index.html was recorded on another ground (${shows || 'none'}, basemap/ is ${pack.planet}): run \`node scripts/poster-build.mjs\`, commit public/index.html, then \`npm run deploy\``);
}
// The tiles the page reads (scripts/tiles.mjs; git ignores them): each sheet, its route lines,
// and the ground. Without them the site would upload with no map drawn.
const tileRoot = path.join(ROOT, 'public/tiles');
const entries = (dir) => readdir(dir, { withFileTypes: true, recursive: true }).catch((err) => {
  if (err.code === 'ENOENT') return [];
  throw err;
});
const rebuildTiles = 'run `node scripts/tiles.mjs`, then `npm run deploy`';
if (!(await entries(path.join(tileRoot, 'ground'))).some((entry) => entry.isFile() && entry.name.endsWith('.pbf'))) {
  problems.push(`public/tiles/ground is missing or empty: ${rebuildTiles}`);
}
for (const drawing of DRAWINGS) {
  const { minzoom, maxzoom } = drawingTileZooms(drawing);
  const expected = Array.from({ length: maxzoom - minzoom + 1 }, (_, i) => String(minzoom + i));
  for (const set of ['sheet', 'routes']) {
    const name = `${set}-${drawing.id}`;
    const dir = path.join(tileRoot, name);
    const files = await entries(dir);
    const folders = new Set(files.filter((entry) => entry.isDirectory() && entry.parentPath === dir).map((entry) => entry.name));
    const zooms = new Set(files.flatMap((entry) => {
      if (!entry.isFile() || !/^\d+\.pbf$/.test(entry.name)) return [];
      const [z, x, ...rest] = path.relative(dir, entry.parentPath).split(path.sep);
      return /^\d+$/.test(z) && /^\d+$/.test(x ?? '') && !rest.length ? [z] : [];
    }));
    if (folders.size !== expected.length || zooms.size !== expected.length || expected.some((z) => !zooms.has(z) || !folders.has(z))) {
      problems.push(`public/tiles/${name} needs tile zooms [${expected.join(', ')}], found [${[...zooms].sort((a, b) => a - b).join(', ')}] in folders [${[...folders].sort((a, b) => a - b).join(', ')}]: ${rebuildTiles}`);
    }
  }
}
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
