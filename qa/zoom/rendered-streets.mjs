// Compare explicitly chosen, same-camera capture pairs; never infer that an
// absent baseline or multiple instances is a clean continuity result.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { compareCapturedStreets } from './rendered-visibility.mjs';
const [capturePath, casesPath, output] = process.argv.slice(2);
if (!capturePath || !casesPath || !output) throw new Error('Usage: node qa/zoom/rendered-streets.mjs <captures.json> <cases.json> <report.json>');
const capture = JSON.parse(await readFile(capturePath, 'utf8'));
const cases = JSON.parse(await readFile(casesPath, 'utf8'));
const results = compareCapturedStreets(capture, cases);
await mkdir(path.dirname(output), { recursive: true });
await writeFile(output, JSON.stringify({ commit: capture.commit, environment: capture.environment, results }, null, 2) + '\n');
const counts = Object.groupBy(results, (r) => r.result);
console.log(Object.entries(counts).map(([key, rows]) => `${key}: ${rows.length}`).join(', '));
if (results.some((r) => r.result !== 'visible-in-both')) process.exitCode = 1;
