// Probe 2 (#160 z16+): are bus-stacks in tiles but dropped by placement?
import { chromium } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
const BASE = (process.env.BASE || `http://127.0.0.1:${process.env.PORT || 8792}`).replace(/\/$/, '');
const OUT = new URL('.', import.meta.url).pathname;
const views = [
  { name: 'aurora-z14', lat: 39.75, lon: -104.819, z: 14 },
  { name: 'aurora-z15', lat: 39.70874, lon: -104.819113, z: 15 },
  { name: 'aurora-z16', lat: 39.70874, lon: -104.819113, z: 16 },
  { name: 'aurora-z16.6', lat: 39.70874, lon: -104.819113, z: 16.6 },
  { name: 'civic-z14', lat: 39.745, lon: -104.987, z: 14 },
  { name: 'civic-z16.6', lat: 39.74106, lon: -104.9868, z: 16.6 },
  { name: 'union-z14', lat: 39.7543, lon: -105.0018, z: 14 },
  { name: 'union-z16.6', lat: 39.7536, lon: -105.00067, z: 16.6 },
];
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const out = [];
try {
  for (const v of views) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2, colorScheme: 'light', serviceWorkers: 'block', browserName: 'chromium' });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(() => localStorage.setItem('live', 'off'));
    await page.goto(`${BASE}/?theme=light#${v.z}/${v.lat}/${v.lon}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => { return !!window.sheetsMap; }, null, { timeout: 90000 });
    await page.waitForFunction(() => window.sheetsReady && !window.sheetsMap.isMoving() && window.sheetsMap.areTilesLoaded(), null, { timeout: 90000 }).catch(() => {});
    await page.waitForTimeout(1500);
    const info = await page.evaluate(() => {
      const m = window.sheetsMap;
      const n = m.getZoom() >= 16 ? 4 : m.getZoom() >= 15 ? '3.5' : 3;
      const layers = m.getLayersOrder();
      const stackLayers = layers.filter((l) => l.includes('bus-stack'));
      const stackFilter = {};
      for (const l of stackLayers) { try { stackFilter[l] = m.getFilter(l); } catch (e) { stackFilter[l] = String(e); } }
      let sourceStacks = [];
      try {
        const src = m.getSource(`sheet-${n}`);
        sourceStacks = src ? m.querySourceFeatures(`sheet-${n}`, { sourceLayer: 'sheet', filter: ['==', ['get', 'kind'], 'bus-stack'] })
          .map((f) => ({ label: f.properties.label, homeless: f.properties.homeless, at: f.geometry.coordinates, px: [Math.round(m.project(f.geometry.coordinates).x), Math.round(m.project(f.geometry.coordinates).y)] })) : [];
      } catch (e) { sourceStacks = [{ error: e.message }]; }
      let renderedStacks = [];
      try {
        renderedStacks = m.queryRenderedFeatures({ layers: stackLayers.filter((l) => m.getLayer(l)) })
          .map((f) => ({ layer: f.layer.id, label: f.properties.label, px: [Math.round(m.project(f.geometry.coordinates).x), Math.round(m.project(f.geometry.coordinates).y)] }));
      } catch (e) { renderedStacks = [{ error: e.message }]; }
      let renderedNumbers = [];
      const numLayers = layers.filter((l) => /bus-number|bus-street/.test(l));
      try {
        renderedNumbers = m.queryRenderedFeatures({ layers: numLayers.filter((l) => m.getLayer(l)) })
          .map((f) => ({ layer: f.layer.id, label: f.properties.label || f.properties.street, px: [Math.round(m.project(f.geometry.coordinates).x), Math.round(m.project(f.geometry.coordinates).y)] }))
          .slice(0, 30);
      } catch (e) { renderedNumbers = [{ error: e.message }]; }
      return { zoom: m.getZoom(), drawing: n, stackLayers, stackFilter, sourceStacks, renderedStacks, renderedNumbers };
    });
    out.push({ ...v, errors, ...info });
    console.log(`\n== ${v.name} z=${info.zoom} drawing=${info.drawing}`);
    console.log(' stackLayers:', info.stackLayers.join(','));
    console.log(' sourceStacks:', info.sourceStacks.length, info.sourceStacks.slice(0, 6).map((s) => `${JSON.stringify(s.label)}@${s.px} homeless=${s.homeless}`).join(' | '));
    console.log(' renderedStacks:', info.renderedStacks.length, info.renderedStacks.slice(0, 6).map((s) => `${JSON.stringify(s.label)}@${s.px}`).join(' | '));
    console.log(' renderedNumbers:', info.renderedNumbers.length, info.renderedNumbers.slice(0, 8).map((s) => `${s.layer}:${JSON.stringify(s.label)}`).join(' | '));
    await page.screenshot({ path: path.join(OUT, `png/probe2-${v.name}.png`) });
    await ctx.close();
  }
} finally {
  await browser.close();
  await writeFile(path.join(OUT, 'probe2.json'), JSON.stringify(out, null, 2));
}
