// Saved records for the `pins` set, both themes, so detect and score run without a browser (CI, tests).
//   node qa/screen/fixtures.mjs save RUN_DIR      write fixtures/pins-records.json.gz from a run of `--set pins --theme both`
import { gzipSync, gunzipSync } from 'node:zlib';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { loadConfig, loadRecords } from './inputs.mjs';
import { CONFIG } from './config.mjs';

export const FIXTURE = new URL('./fixtures/pins-records.json.gz', import.meta.url);

/** Keep what the detectors and score read; drop line geometry, strays and the full feature lists. */
export function trim(rec) {
  const { dir, lines, unmatchedFeatures, strays, env, ...rest } = rec;
  return { ...rest, env: env && { engine: env.engine, version: env.version, renderer: env.renderer }, labels: rec.labels.map(({ _gbox, ...l }) => l) };
}
export async function saveFixture(runDir) {
  const records = (await loadRecords(runDir)).map(trim);
  // The build's own tables the name detectors read, so a test needs no public/data.
  const cfg = await loadConfig();
  const tables = { plan: Object.fromEntries(Object.entries(cfg.plan).map(([k, v]) => [k, [...v]])), stations: cfg.stations };
  const buf = gzipSync(JSON.stringify({ records, tables }), { level: 9 });
  await writeFile(FIXTURE, buf);
  return { records: records.length, bytes: buf.length };
}
/** { records, config }: the records and the config with the saved tables. */
export async function loadFixture() {
  const { records, tables } = JSON.parse(gunzipSync(await readFile(FIXTURE)).toString('utf8'));
  return { records, config: { ...CONFIG, plan: Object.fromEntries(Object.entries(tables.plan).map(([k, v]) => [k, new Set(v)])), stations: tables.stations } };
}

if (process.argv[1] === fileURLToPath(import.meta.url) && process.argv[2] === 'save') saveFixture(process.argv[3]).then((r) => console.log(r));
