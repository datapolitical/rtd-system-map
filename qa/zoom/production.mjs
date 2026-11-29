// Diagnostic adapter for production drawing candidates. MapLibre still decides
// line/variable-anchor symbol placement; pack/junction matching needs calibration.
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { DRAWINGS, BUS_WIDTH, drawingAt } from '../../public/js/sheets/style.js';
import { letteringPlan } from '../../scripts/lib/lettering-plan.mjs';
import { planAt } from './plan.mjs';
import { fixedStationCandidates, scaledLineCandidate } from './production-labels.mjs';
import { productionRail, productionTracks, productionPackCandidates, renderedPack, productionBars, productionEnds } from './production-rail.mjs';

const dir = path.resolve(process.env.ZOOM_DATA_DIR ?? 'public/data');
const read = async (name) => JSON.parse(await readFile(path.join(dir, name), 'utf8'));
const drawings = await Promise.all(DRAWINGS.map(async (d) => ({ ...d, features: (await read(`sheet-${d.id}.geojson`)).features })));
const data = new Map(drawings.map((d) => [d.id, { ...d, tracks: productionTracks(d.features, d.zoom), packs: productionPackCandidates(d.features, d.zoom) }]));
const plan = letteringPlan(drawings);
const railLabels = new Map();
const stationLabels = new Map();
for (const label of plan.labels) {
  if (label.kind === 'line-letter') {
    if (!railLabels.has(label.text)) railLabels.set(label.text, []);
    railLabels.get(label.text).push(label.id);
  }
  if (label.kind === 'station-letter') {
    const station = label.key.split(':')[2];
    if (!stationLabels.has(station)) stationLabels.set(station, []);
    stationLabels.get(station).push(label.id);
  }
}
const metadata = await read('meta.json');
const center = (await read('sheets.json')).hub;
const commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();

function busWidth(cls, zoom) {
  const upper = DRAWINGS.findIndex((d) => d.zoom >= zoom);
  const hi = upper < 0 ? DRAWINGS.length - 1 : upper;
  const lo = Math.max(0, hi - 1);
  const widthAt = (id) => {
    const low = Math.floor(id), high = Math.ceil(id);
    if (!(cls in BUS_WIDTH[low]) || !(cls in BUS_WIDTH[high])) throw new Error(`Unknown bus class ${cls}`);
    return BUS_WIDTH[low][cls] + (BUS_WIDTH[high][cls] - BUS_WIDTH[low][cls]) * (id - low);
  };
  if (lo === hi) return widthAt(DRAWINGS[lo].id);
  const a = DRAWINGS[lo], b = DRAWINGS[hi], t = (zoom - a.zoom) / (b.zoom - a.zoom);
  return widthAt(a.id) + (widthAt(b.id) - widthAt(a.id)) * t;
}

export default {
  commit, minZoom: DRAWINGS[0].zoom, maxZoom: DRAWINGS.at(-1).zoom, center, plan,
  evidence: { mode: 'candidate', dataBuilt: metadata.built, dataCode: metadata.code,
    limitations: ['Symbol visibility and placement require MapLibre corroboration', 'Rail pack and junction candidates require calibration', 'Label boxes use drawing-scale approximations'] },
  events: DRAWINGS.slice(1).map(({ zoom }) => ({ kind: 'handover', zoom, at: center })),
  frameAt(zoom) {
    const d = data.get(drawingAt(zoom).id);
    const bars = productionBars(d.features, d.zoom, zoom).map((bar) => ({ ...bar, labelOwns: stationLabels.get(String(bar.station)) ?? [] }));
    const rails = productionRail(d.features, zoom).map((rail) => ({ ...rail, labelOwns: railLabels.get(rail.route) ?? [] }));
    const buses = d.features.flatMap((f, i) => f.properties.kind !== 'bus' ? [] : [{ id: `bus:${i}`, kind: 'bus',
      path: f.geometry.coordinates, width: busWidth(f.properties.cls, zoom) }]);
    const labels = planAt(plan, zoom);
    const fixed = new Map();
    for (const name of fixedStationCandidates(d.features, d.zoom, zoom)) {
      const station = name.id.split(':')[1];
      if (!fixed.has(station)) fixed.set(station, []);
      fixed.get(station).push(name);
    }
    const planned = new Map();
    for (const label of labels.filter((l) => l.kind === 'station-name')) {
      const station = label.id.split(':')[1];
      if (!planned.has(station)) planned.set(station, []);
      planned.get(station).push(label);
    }
    const names = labels.map((label) => {
      if (label.kind !== 'station-name') return scaledLineCandidate(label, d.zoom, zoom);
      const station = label.id.split(':')[1], candidate = fixed.get(station);
      if (candidate?.length !== 1 || planned.get(station)?.length !== 1) return label;
      return { ...label, ...candidate[0], id: label.id };
    });
    return { labels: names, strokes: [...bars, ...rails, ...buses], packs: d.packs.map((p) => renderedPack(p, d.zoom, zoom)),
      ends: productionEnds(d.tracks, bars, d.zoom, zoom) };
  },
};
