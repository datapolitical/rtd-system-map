// #242 point-named lakes: captures of water_name point lettering on the continuous
// sheet map, 390x844 phone, light and dark. Each target (a river or a lake) is found in
// the loaded ground tiles' own water features (querySourceFeatures, so it need not be
// in view), the longest segment of it nearest the city centre is taken, and the camera
// flies there at each zoom and screenshots it. It records what placed at that point:
// the water layer, the font, size and placement it carries, and how many of its
// features rendered. Nothing rendered for the target means no name is drawn there.
// PHASE names the output folder so before/after runs sit side by side.
// Run: PORT=8788 PHASE=after node qa/242-rivers/capture.mjs
import { chromium, devices } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
// The sheet's own tables, read when the style has them: a run against a build
// before the water lettering (the "before" phase) has no WATER_* to read.
const { WATER_LETTER_SPACING = 0, WATER_SIZE = {}, WATER_SPACING = {}, drawingAt, sample } = await import('../../public/js/sheets/style.js');

const base = (process.env.BASE || `http://127.0.0.1:${process.env.PORT || 8788}`).replace(/\/$/, '');
const out = new URL('.', import.meta.url).pathname;
const phase = process.env.PHASE || 'after';
const TARGETS = (process.env.TARGETS ? process.env.TARGETS.split(',') : ["Sloan's Lake", 'Smith Lake', 'Ferril Lake', 'South Platte River']).map((s) => s.trim());
const ZOOMS = (process.env.ZOOMS ? process.env.ZOOMS.split(',') : ['15']).map(Number);
// The place layer fades between drawings; a short wait can query the outgoing one.
const WAIT = Number(process.env.WAIT ?? 900);
// The views searched for a target's features: the central city and around it.
const SEARCH = [[39.7392, -104.9903], [39.78, -104.99], [39.70, -105.0], [39.74, -105.05], [39.74, -104.93], [39.76, -105.22], [39.64, -104.86], [39.695, -104.965], [39.743, -104.955], [39.748, -105.045]];
// Where the map opens: a target's segment nearest here is the one captured.
const CENTRE = { lat: 39.7193, lon: -105.0018 };

await mkdir(path.join(out, phase), { recursive: true });
const phone = { ...devices['iPhone 14'] };
delete phone.defaultBrowserType;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const settled = (page) => page.waitForFunction(() => {
  const m = window.sheetsMap;
  return window.sheetsReady && m && !m.isMoving() && m.isStyleLoaded() && m.areTilesLoaded();
}, null, { timeout: 120_000 });

// Every named water feature the loaded ground tiles hold, with its path's middle and length.
const sourceWater = (page) => page.evaluate(() => {
  const m = window.sheetsMap;
  const out = [];
  for (const layer of ['waterway', 'water_name']) {
    for (const f of m.querySourceFeatures('ground', { sourceLayer: layer })) {
      const p = f.properties || {};
      const g = f.geometry;
      if (!p.name || !g) continue;
      const path = g.type === 'LineString' ? g.coordinates
        : g.type === 'MultiLineString' ? g.coordinates[0]
        : g.type === 'Point' ? [g.coordinates] : null;
      if (!path?.length || typeof path[0]?.[0] !== 'number') continue;
      let len = 0;
      for (let i = 1; i < path.length; i++) len += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
      out.push({ layer, name: p.name, cls: p.class, intermittent: p.intermittent, type: g.type, len, at: path[Math.floor(path.length / 2)] });
    }
  }
  return out;
});

// The water-name layers drawn at this view, and what placed for `name`.
const drawnAs = (page, name) => page.evaluate((name) => {
  const m = window.sheetsMap;
  const res = {};
  const ids = m.getStyle().layers.filter((l) => l.type === 'symbol' && /^water-(name|lake|point)/.test(l.id)).map((l) => l.id);
  for (const id of ids) {
    const fs = m.queryRenderedFeatures({ layers: [id] }).filter((f) => f.properties.name === name);
    if (!fs.length) continue;
    const prop = (k) => JSON.stringify(m.getLayoutProperty(id, k));
    res[id] = { count: fs.length, font: prop('text-font'), size: prop('text-size'), spacing: prop('symbol-spacing'),
      placement: prop('symbol-placement'), letterSpacing: prop('text-letter-spacing') };
  }
  return res;
}, name);

const results = [];
for (const theme of ['light', 'dark']) {
  const ctx = await browser.newContext({ ...phone, viewport: { width: 390, height: 844 }, colorScheme: theme, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => localStorage.setItem('live', 'off'));
  await page.goto(`${base}/?theme=${theme}#14/39.7392/-104.9903`, { waitUntil: 'domcontentloaded' });
  await settled(page).catch(() => {});
  const found = new Map();
  for (const [lat, lon] of SEARCH) {
    await page.evaluate(({ lat, lon }) => { window.sheetsMap.jumpTo({ center: [lon, lat], zoom: 14 }); }, { lat, lon });
    await settled(page).catch(() => {});
    for (const f of await sourceWater(page).catch(() => [])) {
      const d = Math.hypot((f.at[0] - CENTRE.lon) * Math.cos((CENTRE.lat * Math.PI) / 180), f.at[1] - CENTRE.lat);
      if (!found.has(f.name)) found.set(f.name, []);
      found.get(f.name).push({ ...f, d });
    }
  }
  // A named line: its longest stretch within reach of the centre, so a 2-point tile
  // sliver does not win over the river's real run; a point (a small lake): the nearest.
  const pick = (target) => {
    const all = found.get(target) ?? [];
    if (!all.length) return null;
    const lines = all.filter((f) => f.len > 0).sort((a, b) => b.len - a.len);
    const near = lines.filter((f) => f.d < 0.12);
    return near[0] ?? lines[0] ?? [...all].sort((a, b) => a.d - b.d)[0];
  };
  for (const target of TARGETS) {
    const hit = pick(target);
    if (!hit) { results.push({ theme, target, placed: false, why: 'name not in the source tiles' }); continue; }
    for (const zoom of ZOOMS) {
      const file = `${target.replace(/[^A-Za-z0-9]+/g, '-')}-z${zoom}-${theme}.png`;
      const started = Date.now();
      await page.evaluate(({ lon, lat, zoom }) => { window.sheetsMap.jumpTo({ center: [lon, lat], zoom }); }, { lon: hit.at[0], lat: hit.at[1], zoom });
      await settled(page).catch(() => {});
      const settleMs = Date.now() - started;
      await page.waitForTimeout(WAIT);
      const drawn = await drawnAs(page, target).catch(() => ({}));
      const camera = await page.evaluate(() => {
        const m = window.sheetsMap;
        const counts = {};
        for (const l of m.getStyle().layers.filter((l) => /^water-(name|lake|point)/.test(l.id))) counts[l.id] = m.queryRenderedFeatures({ layers: [l.id] }).length;
        return { zoom: m.getZoom(), counts };
      }).catch(() => ({}));
      await page.screenshot({ path: path.join(out, phase, file) });
      const placed = Object.keys(drawn).length > 0;
      results.push({ theme, target, zoom, placed, file, settleMs, camera, source: { layer: hit.layer, cls: hit.cls, len: Number(hit.len.toFixed(5)), at: hit.at }, drawn,
        expected: { size: sample(WATER_SIZE, drawingAt(zoom).id), spacing: sample(WATER_SPACING, drawingAt(zoom).id), letterSpacing: WATER_LETTER_SPACING } });
      console.log(file, placed ? `placed ${Object.keys(drawn).join(',')}` : 'NOT placed', `(${settleMs} ms to settle)`);
    }
  }
  console.log(theme, 'pageerrors:', errors.slice(0, 5), 'count', errors.length);
  await ctx.close();
}
await browser.close();
await writeFile(path.join(out, phase, 'index.json'), JSON.stringify({ phase, base, results }, null, 2));
console.log('done', results.length);
