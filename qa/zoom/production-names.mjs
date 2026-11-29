// Diagnostic for the production drawing's fixed, unpicked station names.
// These are tile candidates, not proof of MapLibre's rendered visibility.
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { DRAWINGS, drawingAt } from '../../public/js/sheets/style.js';
import { fixedStationCandidates } from './production-labels.mjs';
import { continuityFindings, sampleZooms } from './rules.mjs';

const [input = 'public/data', output = 'qa/.scratch/zoom/production-names.json'] = process.argv.slice(2);
const drawings = new Map(await Promise.all(DRAWINGS.map(async (d) => [d.id, { ...d,
  features: JSON.parse(await readFile(path.join(input, `sheet-${d.id}.geojson`), 'utf8')).features }])));
const zooms = sampleZooms(DRAWINGS.slice(1).map(({ zoom }) => ({ kind: 'handover', zoom })));
let previous = null;
const results = [];
for (const zoom of zooms) {
  const drawing = drawings.get(drawingAt(zoom).id);
  const labels = fixedStationCandidates(drawing.features, drawing.zoom, zoom);
  const groups = new Map();
  for (const label of labels) {
    const station = label.id.split(':')[1];
    if (!groups.has(station)) groups.set(station, []);
    groups.get(station).push(label);
  }
  const before = [], after = [];
  if (previous) for (const [station, current] of groups) {
    const old = previous.get(station);
    // Multiple placements of the same station cannot safely be paired by ID.
    if (current.length !== 1 || old?.length !== 1) continue;
    before.push({ ...old[0], id: station });
    after.push({ ...current[0], id: station });
  }
  results.push({ zoom, labels: labels.length, ambiguous: [...groups.values()].filter((g) => g.length > 1).length,
    findings: continuityFindings(before, after, zoom) });
  previous = groups;
}
const commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
await mkdir(path.dirname(output), { recursive: true });
await writeFile(output, JSON.stringify({ commit, input: path.resolve(input), zooms, results }, null, 2) + '\n');
const count = results.reduce((sum, row) => sum + row.findings.length, 0);
console.log(`${commit}: ${zooms.length} zooms, ${count} fixed-name movement candidates; report ${output}`);
console.log('These are drawing candidates; rendered visibility and ambiguous identities need separate evidence.');
