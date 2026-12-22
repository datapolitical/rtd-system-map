// The numbers behind the #998 decision brief, from this build's data, so none of them are
// hand-typed: node qa/998-share-links/numbers.mjs writes numbers.json beside this file.
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { previewOf, shareOf, writeShare, fold } from './preview.mjs';

const read = async (name) => JSON.parse(await readFile(new URL(`../../public/data/${name}`, import.meta.url), 'utf8'));
const [directory, sheets, stations, stops] = await Promise.all([
  read('directory.json'), read('sheets.json'), read('stations.geojson'), read('stops.geojson'),
]);
const { size: ogBytes } = await import('node:fs/promises').then((fs) => fs.stat(new URL('../../public/og.png', import.meta.url)));

const slug = (s) => fold(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const labels = directory.stations.map((s) => s.label ?? s.name);
const slugs = new Map();
for (const [i, label] of labels.entries()) slugs.set(slug(label), [...(slugs.get(slug(label)) ?? []), labels[i]]);
const sheetNames = sheets.stations;
const geoNames = new Set(stations.features.map((f) => f.properties.name));
const sample = { station: 'Union Station', route: '15L', mode: 'bus' };
const samplePreviews = {
  station: previewOf(shareOf(`/?${writeShare({ station: sample.station })}`), directory),
  route: previewOf(shareOf(`/?${writeShare({ route: sample.route, mode: sample.mode })}`), directory),
  unknownStation: previewOf(shareOf('/?station=Nowhere'), directory),
  unknownRoute: previewOf(shareOf('/?route=999'), directory),
};
const allPreviews = [
  ...directory.stations.map((s) => previewOf({ station: s.label }, directory)),
  ...directory.routes.map((r) => previewOf({ route: r.route, mode: r.mode }, directory)),
];
const address = (p) => `https://map.chrisfnicholson.com/?${p}`;
const numbers = {
  builtFrom: { drawing: sheets.drawing, code: sheets.code },
  stations: {
    inDirectory: directory.stations.length,
    uniqueLabels: new Set(labels).size,
    namedOnSheets: sheetNames.length,
    sheetNamesAlsoInStationLayerExactly: sheetNames.filter((n) => geoNames.has(n)).length,
    labelsWithMoreThanLettersAndDigits: labels.filter((l) => /[^A-Za-z0-9]/.test(l)).length,
    longestLabel: labels.reduce((a, b) => (b.length > a.length ? b : a)),
    slugCollisions: [...slugs].filter(([, v]) => v.length > 1),
  },
  routes: {
    total: directory.routes.length,
    rail: directory.routes.filter((r) => r.mode === 'rail').length,
    bus: directory.routes.filter((r) => r.mode === 'bus').length,
    codesSharedBetweenModes: [...directory.routes.reduce((m, r) => m.set(r.route, new Set([...(m.get(r.route) ?? []), r.mode])), new Map())]
      .filter(([, modes]) => modes.size > 1).map(([code]) => code),
  },
  stops: stops.features.length,
  namedViews: directory.stations.length + directory.routes.length,
  preview: {
    longestTitle: allPreviews.reduce((a, p) => (p.title.length > a.length ? p.title : a), ''),
    longestDescription: allPreviews.reduce((a, p) => (p.description.length > a.length ? p.description : a), ''),
    descriptionsOver160: allPreviews.filter((p) => p.description.length > 160).length,
    descriptionsOver200: allPreviews.filter((p) => p.description.length > 200).length,
  },
  addresses: {
    longestStation: address(writeShare({ station: labels.reduce((a, b) => (b.length > a.length ? b : a)) })),
    sampleStation: address(writeShare({ station: sample.station })),
    sampleRoute: address(writeShare({ route: sample.route, mode: sample.mode })),
  },
  pictures: {
    ogBytes,
    allNamedViewsAtOgSizeBytes: ogBytes * (directory.stations.length + directory.routes.length),
    note: 'A per-view picture at the current og.png quality; measured, not a file that exists yet.',
  },
  samplePreviews,
};

await writeFile(fileURLToPath(new URL('./numbers.json', import.meta.url)), `${JSON.stringify(numbers, null, 2)}\n`);
console.log(JSON.stringify(numbers, null, 2));
