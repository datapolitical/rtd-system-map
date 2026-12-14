// #581 landmark strike-through check: real-data 390x844@2x Chromium captures,
// light+dark, Live off, tiles settled. Centre = the landmark's own coordinates
// from public/data/landmarks.geojson.
// Run: node qa/581-landmarks/capture.mjs   (dev server must be on PORT, default 8792)
import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const BASE = (process.env.BASE || `http://127.0.0.1:${process.env.PORT || 8792}`).replace(/\/$/, '');
const OUT = new URL('.', import.meta.url).pathname;
await mkdir(path.join(OUT, 'png'), { recursive: true });

// [place, zoom, file-stem, tier-note] — tier 1 opens z15; task fixes z16 here.
// Tier 3 opens at the deepest sheet (16); z16.6 is HIGHEST.
const shots = [
  { place: 'Denver International Airport', tier: 1, c: [39.84952, -104.67487], z: 16, stem: 'airport' },
  { place: 'Elitch Gardens', tier: 3, c: [39.75171, -105.01023], z: 16.6, stem: 'elitch' },
  { place: 'West High School', tier: 3, c: [39.73174, -104.99527], z: 16.6, stem: 'westhigh' },
  // Held-out: tier 3, dense downtown ground by the rail yard.
  { place: 'Sports Authority Field', tier: 3, c: [39.74353, -105.01725], z: 16.6, stem: 'sportsauthority' },
];

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const manifest = [];
try {
  for (const s of shots) {
    for (const theme of ['light', 'dark']) {
      const t0 = Date.now();
      const ctx = await browser.newContext({
        viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true,
        deviceScaleFactor: 2, colorScheme: theme, serviceWorkers: 'block', browserName: 'chromium',
      });
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
      await page.addInitScript(() => localStorage.setItem('live', 'off'));
      const hash = `#${s.z}/${s.c[0]}/${s.c[1]}`;
      await page.goto(`${BASE}/?theme=${theme}${hash}`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => { return !!window.sheetsMap; }, null, { timeout: 90000 });
      await page.waitForFunction(() => window.sheetsReady && !window.sheetsMap.isMoving() && window.sheetsMap.areTilesLoaded(), null, { timeout: 90000 }).catch(() => {});
      await page.waitForTimeout(1500);
      await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))));
      const info = await page.evaluate((place) => {
        const m = window.sheetsMap;
        const style = m.getStyle();
        const landmarkHits = (m.queryRenderedFeatures([[0, 0], [390, 844]], { layers: style.layers.filter((l) => /^landmark-\d+-\d/.test(l.id)).map((l) => l.id) }) || [])
          .map((f) => ({ layer: null, name: f.properties?.name, tier: f.properties?.tier }));
        // Re-query per layer to attribute each hit.
        const hits = [];
        for (const l of style.layers.filter((x) => /^landmark-\d+-\d/.test(x.id))) {
          const fs = m.queryRenderedFeatures([[0, 0], [390, 844]], { layers: [l.id] }) || [];
          for (const f of fs) hits.push({ layer: l.id, name: f.properties?.name, tier: f.properties?.tier });
        }
        const named = hits.filter((h) => h.name === place);
        return {
          zoom: m.getZoom(), center: m.getCenter().toArray(), hash: location.hash,
          moving: m.isMoving(), tilesLoaded: m.areTilesLoaded(), styleLoaded: m.isStyleLoaded(),
          landmarkHits: hits, targetHits: named,
          live: localStorage.getItem('live'),
        };
      }, s.place).catch((e) => ({ error: e.message }));
      const file = `png/${s.stem}-${theme}-z${s.z}.png`;
      await page.screenshot({ path: path.join(OUT, file) });
      manifest.push({
        place: s.place, tier: s.tier, zoom: s.z, theme, file,
        center: s.c, ms: Date.now() - t0, errors: errors.slice(0, 5), ...info,
      });
      console.log(`${s.stem}-${theme}-z${s.z} zoom=${info.zoom} hits=${JSON.stringify(info.targetHits)} err=${errors.length} ${Date.now() - t0}ms`);
      await ctx.close();
    }
  }
} finally {
  await browser.close();
  await writeFile(path.join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2));
}
const bad = manifest.filter((m) => m.errors?.length || m.error || !m.targetHits?.length);
console.log(`shots=${manifest.length} flagged=${bad.length}`);
for (const b of bad) console.log('FLAG', b.place, b.theme, b.error || b.errors || 'no rendered landmark hit');
