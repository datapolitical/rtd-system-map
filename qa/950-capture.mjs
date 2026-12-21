// Before/after captures for #950: the hub station's line letters at z10, z12 and z16,
// light and dark, with two other multi-line stations as controls. Every camera and
// name comes from the built data: the hub from sheets.json and the hub's own name
// features, the controls from the sheet's station names and their rail lines, so
// nothing about RTD's network is written here. Each shot is taken only once transit
// is actually drawn (the screen checks' guard), and the label geometry is written
// beside the shots for a numeric reading.
//   node qa/950-capture.mjs before|after [url]
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { launch } from './screen/capture.mjs';
import { goTo } from './screen/inpage.mjs';
import { bands, bandAt } from './screen/grid.mjs';
import { assertTransitRendered, countTransitFeatures } from './lib/transit-guard.mjs';
import { stubAnalytics } from './lib/analytics.mjs';

const label = process.argv[2];
if (!['before', 'after'].includes(label)) { console.error('usage: node qa/950-capture.mjs before|after [url]'); process.exit(64); }
const url = (process.argv[3] ?? 'http://127.0.0.1:8788').replace(/\/$/, '');
const root = path.resolve('public');
const out = `qa/950-captures/${label}`;
await mkdir(out, { recursive: true });

const sheets = JSON.parse(await readFile(path.join(root, 'data/sheets.json'), 'utf8'));
if (!Array.isArray(sheets.hub)) throw new Error('sheets.json has no hub: cannot frame the hub station');
const hubLonLat = sheets.hub;

// The two control stations: other names carrying the most rail lines, preferring
// those drawn on every sheet the captures visit so each zoom shows the station.
const ZOOMS = [10, 12, 16];
const SHEET_OF = { 10: 1, 12: 2, 16: 4 };
const controlData = new Map();
const sheetGeo = new Map();
for (const sid of new Set(Object.values(SHEET_OF))) {
  const gj = JSON.parse(await readFile(path.join(root, `data/sheet-${sid}.geojson`), 'utf8'));
  sheetGeo.set(sid, gj);
  for (const f of gj.features) {
    const p = f.properties;
    if (p.kind !== 'station' || p.shape !== 'name' || p.alt || p.railAlt || p.hub) continue;
    const lines = String(p.lines ?? '').split(' ').filter(Boolean);
    if (lines.length < 2) continue;
    const cur = controlData.get(p.name) ?? { name: p.name, lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1], lines: lines.length, sheets: new Set() };
    cur.sheets.add(sid); cur.lines = Math.max(cur.lines, lines.length);
    controlData.set(p.name, cur);
  }
}
const controls = [...controlData.values()]
  .sort((a, b) => b.lines - a.lines || b.sheets.size - a.sheets.size || a.name.localeCompare(b.name))
  .slice(0, 2);
if (controls.length < 2) throw new Error(`found ${controls.length} multi-line control stations, need 2`);
// The hub's name is the station name nearest the hub point on the view sheet,
// never written here. Union Station is two platforms (two marks), each with its
// own name and letters; at z16 one label's chip group can fall off a phone's edge
// when centred between them, so also frame each hub name mark that is not at the
// hub point (the extra shots only at z16).
const nameFeatures = (sid) => (sheetGeo.get(sid)?.features ?? []).filter((f) => {
  const p = f.properties;
  return p.kind === 'station' && p.shape === 'name' && !p.alt && !p.railAlt && p.name;
});
const nearestName = (sid, lon, lat) => {
  let best = null, bestD = Infinity;
  for (const f of nameFeatures(sid)) {
    const [x, y] = f.geometry.coordinates;
    const d = Math.hypot(x - lon, y - lat);
    if (d < bestD) { best = f; bestD = d; }
  }
  return { best, bestD };
};
const hubPick = nearestName(1, hubLonLat[0], hubLonLat[1]);
if (!hubPick.best || hubPick.bestD > 0.02) {
  throw new Error(`no station name near the hub on sheet 1 (nearest ${hubPick.best ? `${hubPick.best.properties.name} at ${hubPick.bestD.toFixed(4)} deg` : 'none'})`);
}
const hubName = hubPick.best.properties.name;
const hubMarks = [];
for (const f of nameFeatures(4)) {
  if (f.properties.name !== hubName) continue;
  const [lon, lat] = f.geometry.coordinates;
  if (!hubMarks.some((m) => Math.hypot(m.lon - lon, m.lat - lat) < 1e-5)) hubMarks.push({ lon, lat });
}
const extraHub = hubMarks.filter((m) => Math.hypot(m.lon - hubLonLat[0], m.lat - hubLonLat[1]) > 1e-4);
const places = [
  { id: 'union', name: hubName, lat: hubLonLat[1], lon: hubLonLat[0] },
  ...extraHub.map((m, i) => ({ id: `union-${i + 2}`, name: hubName, lat: m.lat, lon: m.lon, zooms: [16], extra: true })),
  ...controls.map((c, i) => ({ id: `control-${i + 1}`, name: c.name, lat: c.lat, lon: c.lon, lines: c.lines })),
];
console.log(`places: ${places.map((p) => `${p.id}=${p.name} (${p.lat.toFixed(5)},${p.lon.toFixed(5)})`).join('; ')}`);

const browser = await launch('chromium', { software: true });
try {
  for (const theme of ['light', 'dark']) {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
      colorScheme: theme, serviceWorkers: 'block',
    });
    const page = await context.newPage();
    await stubAnalytics(page);
    await page.goto(`${url}/?theme=${theme}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.sheetsReady && Boolean(window.sheetsMap), null, { timeout: 120_000 });
    await page.waitForFunction(() => !document.querySelector('#poster'), null, { timeout: 120_000 });
    await page.waitForFunction(() => { const m = window.sheetsMap; return !m.isMoving() && m.isStyleLoaded() && m.areTilesLoaded(); }, null, { timeout: 120_000 });
    const zooms = await page.evaluate(() => ({ ...window.sheetsZooms, max: window.sheetsMap.getMaxZoom(), min: window.sheetsMap.getMinZoom() }));
    const bs = bands(zooms, zooms.max);
    for (const zoom of ZOOMS) {
      const target = Math.min(zoom, zooms.max);
      const band = bandAt(bs, target);
      for (const place of places) {
        if (place.zooms && !place.zooms.includes(zoom)) continue;
        const actual = await page.evaluate(goTo, { zoom: target, lat: place.lat, lon: place.lon, expectId: band?.id ?? null });
        let n = await page.evaluate(countTransitFeatures);
        for (let tries = 0; n < 1 && tries < 10; tries++) {
          await page.evaluate(() => { window.sheetsMap.triggerRepaint(); });
          await page.waitForTimeout(1000);
          n = await page.evaluate(countTransitFeatures);
        }
        const rendered = await assertTransitRendered(page, { label: `${place.id} z${zoom} ${theme} ${label}` });
        await page.mouse.move(2, 840);
        await page.screenshot({ path: `${out}/${place.id}-z${zoom}-${theme}.png` });
        console.log(`${place.id} z${zoom} ${theme}: ${rendered} transit features at z${actual.zoom.toFixed(2)} ${actual.lat.toFixed(5)},${actual.lon.toFixed(5)}${actual.timedOut ? ' TIMED OUT' : ''}`);
      }
    }
    await context.close();
  }
} finally {
  await browser.close();
}

// Label geometry from the built drawings: where each name's letter chips stand
// relative to its station point, their spacing, and the rows they form.
const geometry = {};
for (const zoom of ZOOMS) {
  const sid = SHEET_OF[zoom];
  const gj = sheetGeo.get(sid);
  const reading = (name) => {
    const letters = gj.features.filter((f) => f.properties.kind === 'letter' && f.properties.small && f.properties.nid === name.properties.nid && !f.properties.railAlt);
    const chips = letters.map((f) => ({ route: f.properties.route, px: f.properties.px ?? null }));
    const at = chips.filter((c) => c.px).map((c) => c.px);
    let minApart = null;
    for (let i = 0; i < at.length; i++) for (let j = i + 1; j < at.length; j++) {
      const d = Math.hypot(at[i][0] - at[j][0], at[i][1] - at[j][1]);
      if (minApart === null || d < minApart) minApart = d;
    }
    const rows = [...new Set(at.map((p) => Math.round(p[1] * 10) / 10))].map((y) => at.filter((p) => Math.round(p[1] * 10) / 10 === y).length).sort((a, b) => b - a);
    return {
      nid: name.properties.nid, name: name.properties.name, text: name.properties.text,
      anchor: name.properties.anchor, bx: name.properties.bx, tx: name.properties.tx,
      lines: name.properties.lines, hub: !!name.properties.hub,
      letters: chips.map((c) => c.route), chips, minApart: minApart === null ? null : Math.round(minApart * 10) / 10, rows,
    };
  };
  for (const place of places) {
    if (place.extra) continue;
    const names = gj.features.filter((f) => f.properties.kind === 'station' && f.properties.shape === 'name' && f.properties.name === place.name && !f.properties.alt && !f.properties.railAlt);
    if (!names.length) { geometry[`${place.id}-z${zoom}`] = { named: false }; continue; }
    const readings = names.map(reading);
    geometry[`${place.id}-z${zoom}`] = readings.length === 1 ? readings[0] : { name: place.name, names: readings };
  }
}
await writeFile(`${out}/geometry.json`, JSON.stringify(geometry, null, 1));
console.log(`wrote ${out}/geometry.json`);
