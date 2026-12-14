// Probe (one-off, #160 z16+): at zoom 16..16.6 centred on each hub, what does
// MapLibre's placement say vs pixels? Records rendered name/chip features.
// Run: PORT=8792 node qa/160-z16plus/probe.mjs
import { chromium } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
const BASE = (process.env.BASE || `http://127.0.0.1:${process.env.PORT || 8792}`).replace(/\/$/, '');
const OUT = new URL('.', import.meta.url).pathname;
const views = [
  { name: 'union-z16', lat: 39.7536, lon: -105.00067, z: 16 },
  { name: 'union-z16.6', lat: 39.7536, lon: -105.00067, z: 16.6 },
  { name: 'union-nw-z16.6', lat: 39.754886, lon: -105.003437, z: 16.6 },
  { name: 'aurora-z16.6', lat: 39.70874, lon: -104.819113, z: 16.6 },
  { name: 'aurora-stack-z16.6', lat: 39.707805, lon: -104.81841, z: 16.6 },
  { name: 'civic-z16.6', lat: 39.74106, lon: -104.9868, z: 16.6 },
  { name: 'boulder-z16.6', lat: 40.01703, lon: -105.27653, z: 16.6 },
  { name: 'airport-z16.6', lat: 39.847176, lon: -104.673861, z: 16.6 },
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
      const grab = (layers) => {
        try { return m.queryRenderedFeatures({ layers: layers.filter((l) => m.getLayer(l)) }).map((f) => ({
          layer: f.layer.id, kind: f.properties.kind, text: f.properties.text, route: f.properties.route,
          nid: f.properties.nid, small: f.properties.small, held: f.properties.held,
          label: f.properties.label, lines: f.properties.lines,
          at: f.geometry.coordinates, px: (() => { const p = m.project(f.geometry.coordinates); return [Math.round(p.x), Math.round(p.y)]; })(),
        })); } catch (e) { return [{ layerError: e.message }]; }
      };
      const layers = m.getLayersOrder();
      const names = grab(layers.filter((l) => /^(name|letter)-/.test(l) || l.includes('letter-chip')));
      const stacks = grab(layers.filter((l) => l.includes('bus-stack') || l.includes('bus-number')));
      return {
        zoom: m.getZoom(), center: m.getCenter().toArray(), hash: location.hash,
        filterChip4: m.getLayer('letter-chip-4') ? m.getFilter('letter-chip-4') : null,
        filterName4: m.getLayer('name-4') ? m.getFilter('name-4') : null,
        names: names.filter((n) => n.layer && (n.text || n.route)),
        stacks: stacks.filter((n) => n.label),
      };
    });
    await page.screenshot({ path: path.join(OUT, `png/probe-${v.name}.png`) });
    out.push({ ...v, errors, ...info });
    console.log(v.name, 'zoom', info.zoom, 'names', info.names.length, 'stacks', info.stacks.length, 'errors', errors.length);
    for (const n of info.names) console.log('  ', n.layer, n.text || n.route, 'nid=' + n.nid, 'small=' + n.small, 'px=' + n.px.join(','));
    for (const s of info.stacks) console.log('  STACK', s.layer, JSON.stringify(s.label), 'px=' + s.px.join(','));
    await ctx.close();
  }
} finally {
  await browser.close();
  await writeFile(path.join(OUT, 'probe.json'), JSON.stringify(out, null, 2));
}
