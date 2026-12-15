// #242 area-lettering visual pass: captures of neighbourhood/district names on the
// continuous sheet map, 390x844 phone, light and dark, at the drawings that letter
// areas (z14 spacing 0.5, z15 between, z16 0.65; areas are only drawn from sizing
// 2.5, so z12 shows none). Each area's point comes from the loaded ground tiles'
// place source features (querySourceFeatures, so a name need not be in view yet),
// then the camera flies there at each zoom and screenshots it. It records what
// placed at that point: the layer, its class, and the layout expressions it carries.
// Nothing rendered at the name's point means a collision hid it. PHASE names the
// output folder so before/after runs sit side by side.
// Run: PORT=8788 PHASE=after node qa/242-area-names/capture.mjs
import { chromium, devices } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { AREA_SPACING, AREA_MAX_WIDTH, sample } from '../../public/js/sheets/style.js';

const base = (process.env.BASE || `http://127.0.0.1:${process.env.PORT || 8788}`).replace(/\/$/, '');
const out = new URL('.', import.meta.url).pathname;
const phase = process.env.PHASE || 'after';
const AREAS = (process.env.AREAS ? process.env.AREAS.split(',') : ['Downtown', 'Sunnyside', 'Five Points', 'Baker', 'Highland', 'Capitol Hill']).map((s) => s.trim());
const ZOOMS = (process.env.ZOOMS ? process.env.ZOOMS.split(',') : ['14', '15', '16']).map(Number);
// The place layer fades between drawings; a short wait can query the outgoing one.
const WAIT = Number(process.env.WAIT ?? 900);

await mkdir(path.join(out, phase), { recursive: true });
const phone = { ...devices['iPhone 14'] };
delete phone.defaultBrowserType;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const settled = (page) => page.waitForFunction(() => {
  const m = window.sheetsMap;
  return window.sheetsReady && m && !m.isMoving() && m.isStyleLoaded() && m.areTilesLoaded();
}, null, { timeout: 120_000 });

// Named place features in the loaded ground tiles, with their points. Source
// features include names not currently rendered (collision only affects drawing).
const sourcePlaces = (page) => page.evaluate(() => {
  const m = window.sheetsMap;
  const feats = m.querySourceFeatures('ground', { sourceLayer: 'place' });
  const out = {};
  for (const f of feats) {
    const p = f.properties || {};
    const c = f.geometry?.type === 'Point' ? f.geometry.coordinates : null;
    if (p.name && c && !out[p.name]) out[p.name] = { lon: c[0], lat: c[1], cls: p.class };
  }
  return out;
});

// What the place layers draw for this name in the current view, and their layout.
const drawnAs = (page, name) => page.evaluate((name) => {
  const m = window.sheetsMap;
  const res = {};
  for (const l of m.getStyle().layers.filter((l) => /^place-/.test(l.id) && !m.getLayer(l.id).isHidden(m.getZoom()))) {
    const fs = m.queryRenderedFeatures({ layers: [l.id] }).filter((f) => f.properties.name === name);
    if (!fs.length) continue;
    const prop = (k) => JSON.stringify(m.getLayoutProperty(l.id, k));
    res[l.id] = { count: fs.length, cls: fs[0].properties.class,
      field: prop('text-field'), spacing: prop('text-letter-spacing'), maxWidth: prop('text-max-width'),
      anchor: prop('text-anchor'), variable: prop('text-variable-anchor'), offset: prop('text-radial-offset') };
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
  // Start at z14 downtown, where every area is drawn, then gather names from a
  // few views across the central city (querySourceFeatures sees loaded tiles only).
  await page.goto(`${base}/?theme=${theme}#14/39.7392/-104.9903`, { waitUntil: 'domcontentloaded' });
  await settled(page).catch(() => {});
  const places = {};
  for (const [lat, lon] of [[39.7392, -104.9903], [39.78, -104.99], [39.70, -105.0], [39.74, -105.05], [39.74, -104.93]]) {
    await page.evaluate(({ lat, lon }) => { window.sheetsMap.jumpTo({ center: [lon, lat], zoom: 14 }); }, { lat, lon });
    await settled(page).catch(() => {});
    Object.assign(places, await sourcePlaces(page).catch(() => ({})));
  }
  console.log('source place names found:', Object.keys(places).length, AREAS.filter((a) => places[a]).join(', '));
  for (const zoom of ZOOMS) {
    for (const area of AREAS) {
      const pt = places[area];
      const file = `${area.replace(/\s+/g, '-')}-z${zoom}-${theme}.png`;
      if (!pt) { results.push({ theme, zoom, area, placed: false, why: 'name not in the source tiles' }); continue; }
      await page.evaluate(({ lon, lat, zoom }) => { window.sheetsMap.jumpTo({ center: [lon, lat], zoom }); }, { ...pt, zoom });
      await settled(page).catch(() => {});
      await page.waitForTimeout(WAIT);
      const drawn = await drawnAs(page, area).catch(() => ({}));
      const camera = await page.evaluate(() => {
        const m = window.sheetsMap; const counts = {};
        for (const l of m.getStyle().layers.filter((l) => /^place-/.test(l.id))) counts[l.id] = m.queryRenderedFeatures({ layers: [l.id] }).length;
        return { zoom: m.getZoom(), counts };
      }).catch(() => ({}));
      await page.screenshot({ path: path.join(out, phase, file) });
      const placed = Object.keys(drawn).length > 0;
      results.push({ theme, zoom, area, placed, file, camera, expectedSpacing: sample(AREA_SPACING, zoom), maxWidth: AREA_MAX_WIDTH, drawn });
      console.log(file, placed ? `placed ${Object.keys(drawn).join(',')}` : 'NOT placed (collision?)');
    }
  }
  console.log(theme, 'pageerrors:', errors.slice(0, 5), 'count', errors.length);
  await ctx.close();
}
await browser.close();
await writeFile(path.join(out, phase, 'index.json'), JSON.stringify({ phase, base, results }, null, 2));
console.log('done', results.length);
