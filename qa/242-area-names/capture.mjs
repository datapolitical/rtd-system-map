// #242 area-lettering visual pass: captures of neighbourhood/district names on the
// continuous sheet map, 390x844 phone, light and dark, at the drawings that letter
// areas (z12 spacing 0.22, z14 0.5, z16 0.65). Each area's drawn point is found once
// at z12 (where all are in view), then the camera flies to it at each zoom and
// screenshots it. It records what placed at that point: text, class, the layout
// expressions the layer carries, and the expected spacing for the zoom. Nothing
// rendered at the name's point means a collision hid it. PHASE names the output
// folder so before/after runs (the caller swaps style.js or checks out an older
// commit) sit side by side.
// Run: PORT=8788 PHASE=before node qa/242-area-names/capture.mjs
import { chromium, devices } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { AREA_SPACING, AREA_MAX_WIDTH, sample } from '../../public/js/sheets/style.js';

const base = (process.env.BASE || `http://127.0.0.1:${process.env.PORT || 8788}`).replace(/\/$/, '');
const out = new URL('.', import.meta.url).pathname;
const phase = process.env.PHASE || 'after';
const AREAS = ['Downtown', 'Sunnyside', 'Five Points', 'Baker'];
const ZOOMS = [12, 14, 16];

await mkdir(path.join(out, phase), { recursive: true });
const phone = { ...devices['iPhone 14'] };
delete phone.defaultBrowserType;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const settled = (page) => page.waitForFunction(() => {
  const m = window.sheetsMap;
  return window.sheetsReady && m && !m.isMoving() && m.isStyleLoaded() && m.areTilesLoaded();
}, null, { timeout: 120_000 });

// Every named place drawn in the viewport, once per name, with its drawn point.
const placesInView = (page) => page.evaluate(() => {
  const m = window.sheetsMap;
  const layers = m.getStyle().layers.filter((l) => /^place-/.test(l.id) && !m.getLayer(l.id).isHidden(m.getZoom())).map((l) => l.id);
  const feats = layers.flatMap((id) => m.queryRenderedFeatures({ layers: [id] }).map((f) => ({
    layer: id, name: f.properties.name, cls: f.properties.class,
    x: f.geometry?.coordinates?.[0], y: f.geometry?.coordinates?.[1],
  }))).filter((f) => f.name);
  const seen = new Map();
  for (const f of feats) if (!seen.has(f.name)) seen.set(f.name, f);
  return [...seen.values()];
});

// What the place layers draw for this name at the current view, and their layout.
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
  await page.goto(`${base}/?theme=${theme}#12/39.7392/-104.9903`, { waitUntil: 'domcontentloaded' });
  await settled(page).catch(() => {});
  // Where each area's point is, found once where all are in view.
  const points = {};
  for (const f of await placesInView(page).catch(() => [])) points[f.name] = { lon: f.x, lat: f.y };
  for (const zoom of ZOOMS) {
    for (const area of AREAS) {
      const pt = points[area];
      const file = `${area.replace(/\s+/g, '-')}-z${zoom}-${theme}.png`;
      if (!pt) { results.push({ theme, zoom, area, placed: false, why: 'name not drawn at z12' }); continue; }
      await page.evaluate(({ lon, lat, zoom }) => window.sheetsMap.jumpTo({ center: [lon, lat], zoom }), { ...pt, zoom });
      await settled(page).catch(() => {});
      await page.waitForTimeout(900);
      const drawn = await drawnAs(page, area).catch(() => ({}));
      await page.screenshot({ path: path.join(out, phase, file) });
      const placed = Object.keys(drawn).length > 0;
      results.push({ theme, zoom, area, placed, file, expectedSpacing: sample(AREA_SPACING, zoom), maxWidth: AREA_MAX_WIDTH, drawn });
      console.log(file, placed ? 'placed' : 'NOT placed (collision?)');
    }
  }
  console.log(theme, 'pageerrors:', errors.slice(0, 5), 'count', errors.length);
  await ctx.close();
}
await browser.close();
await writeFile(path.join(out, phase, 'index.json'), JSON.stringify({ phase, base, results }, null, 2));
console.log('done', results.length);
