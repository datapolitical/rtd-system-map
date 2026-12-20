#!/usr/bin/env node
// Writes live/src/trip-inference.json, the index the Live relay bundles for its
// route inference (scripts/lib/trip-inference-index.mjs says what is in it).
// `npm run build:data` writes it too; run this alone to refresh the relay's
// copy without redrawing anything:
//   RTD_GTFS_ZIP=/path/to/google_transit.zip node scripts/trip-inference-index.mjs
// Deploy the relay afterwards: npx wrangler deploy --config live/wrangler.toml

import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadGtfs } from './lib/gtfs.mjs';
import { buildTripInferenceIndex } from './lib/trip-inference-index.mjs';

export const GTFS_URL = 'https://www.rtd-denver.com/files/gtfs/google_transit.zip';
export const INDEX_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'live', 'src', 'trip-inference.json');

export async function writeTripInferenceIndex(text, file = INDEX_FILE) {
  const index = buildTripInferenceIndex(text);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(index));
  return { file, trips: Object.keys(index.trips).length, shapes: Object.keys(index.shapes).length };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const gtfs = await loadGtfs(GTFS_URL, process.env.RTD_GTFS_ZIP ? path.resolve(process.env.RTD_GTFS_ZIP) : null);
  console.log('wrote', await writeTripInferenceIndex(gtfs.text));
}
