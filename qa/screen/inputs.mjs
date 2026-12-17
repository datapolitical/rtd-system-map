// Reading what the later stages need: records from a run folder, and the build's own tables for the config.
import { readFile, readdir } from 'node:fs/promises';
import { CONFIG } from './config.mjs';
import { planIndex, stationIndex } from './detect/name-missing.mjs';

const DATA = new URL('../../public/data/', import.meta.url);

/** Every record.json under <dir>/<theme>/<view>/, each with its folder. */
export async function loadRecords(dir) {
  const out = [];
  for (const theme of await readdir(dir).catch(() => [])) {
    const td = `${dir}/${theme}`;
    let views;
    try { views = await readdir(td); } catch { continue; }
    for (const v of views) {
      try { const rec = JSON.parse(await readFile(`${td}/${v}/record.json`, 'utf8')); rec.dir = `${td}/${v}`; out.push(rec); } catch { /* not a view folder */ }
    }
  }
  return out;
}

/** CONFIG plus the lettering plan, the stations and the drawing crossfades, read from the build (never written here). */
export async function loadConfig(overrides = {}) {
  const plan = JSON.parse(await readFile(new URL('lettering-plan.json', DATA), 'utf8'));
  const stations = JSON.parse(await readFile(new URL('stations.geojson', DATA), 'utf8')).features;
  const { DRAWINGS, LETTER_FADE } = await import('../../public/js/sheets/style.js');
  return { ...CONFIG, plan: planIndex(plan), stations: stationIndex(stations), crossfade: { drawings: DRAWINGS.map((d) => d.zoom), fade: LETTER_FADE }, ...overrides };
}
