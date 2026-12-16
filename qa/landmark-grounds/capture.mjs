// #243 landmark-grounds captures: 390x844@2x Chromium, light+dark, Live off,
// tiles settled. Reads the map's own source and rendered features so the
// pictures come with numbers: landmark `landuse`/`aeroway` areas drawn,
// buildings drawn, and the building source features they were picked from
// (render_height >= 24 m kept, the rest dropped). Own-build: after
// job-prepare, a tile recut and a dev server on PORT (default 8788).
// Run: PORT=8788 node qa/landmark-grounds/capture.mjs [outdir]
import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const BASE = (process.env.BASE || `http://127.0.0.1:${process.env.PORT || 8788}`).replace(/\/$/, '');
const OUT = process.argv[2] ?? 'qa/landmark-grounds';
await mkdir(path.join(OUT, 'png'), { recursive: true });

// Named places from OpenStreetMap coordinates, not from RTD data: a stadium,
// the amusement park, a lake-side suburb, downtown, the Anschutz hospital and
// campus, and the airport.
const VIEWS = [
  { id: 'empower', name: 'Empower Field at Mile High', lat: 39.7439, lon: -105.0201 },
  { id: 'elitch', name: 'Elitch Gardens', lat: 39.7517, lon: -105.0102 },
  { id: 'sloans', name: "Sloan's Lake", lat: 39.7493, lon: -105.0424 },
  { id: 'downtown', name: 'Downtown / Union Station', lat: 39.7530, lon: -105.0000 },
  { id: 'anschutz', name: 'Anschutz Medical Campus', lat: 39.7467, lon: -104.8385 },
  { id: 'airport', name: 'Denver International Airport', lat: 39.8561, lon: -104.6737 },
];
const ZOOMS = [14, 16];
const MAJOR = 24;

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const results = [];
try {
  for (const theme of ['light', 'dark']) {
    for (const v of VIEWS) {
      for (const zoom of ZOOMS) {
        const ctx = await browser.newContext({
          viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true,
          deviceScaleFactor: 2, colorScheme: theme, serviceWorkers: 'block', browserName: 'chromium',
        });
        const page = await ctx.newPage();
        const errors = [];
        const failed = [];
        page.on('pageerror', (e) => errors.push(`pageerror: ${e.message} ${e.stack ?? ''}`.trim().slice(0, 500)));
        page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`.slice(0, 500)); });
        page.on('requestfailed', (r) => failed.push(`${r.failure()?.errorText} ${r.url()}`));
        page.on('response', (r) => { if (r.status() >= 400) failed.push(`${r.status()} ${r.url()}`); });
        await page.addInitScript(() => localStorage.setItem('live', 'off'));
        // ?tiles=loose: the dev server answers static files but ignores Range, which the
        // PMTiles loader needs; loose tiles need no range reads.
        await page.goto(`${BASE}/?theme=${theme}&tiles=loose#${zoom}/${v.lat}/${v.lon}`, { waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => !!window.sheetsMap, null, { timeout: 90000 });
        await page.waitForFunction(() => window.sheetsReady && !window.sheetsMap.isMoving() && window.sheetsMap.areTilesLoaded(), null, { timeout: 120000 }).catch(() => {});
        await page.waitForTimeout(1500);
        await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))));
        const info = await page.evaluate((major) => {
          const m = window.sheetsMap;
          const layerIds = m.getStyle().layers.map((l) => l.id);
          const queryErrors = [];
          const box = [[0, 0], [390, 844]];
          const query = (ids, ...rest) => {
            const list = ids.filter((id) => layerIds.includes(id));
            if (!list.length) return [];
            try { return m.queryRenderedFeatures(...rest, { layers: list }); } catch (e) { queryErrors.push(String(e).slice(0, 200)); return []; }
          };
          const rendered = (ids) => query(ids, box).length;
          const source = (source, sourceLayer) => {
            try { return m.querySourceFeatures(source, sourceLayer ? { sourceLayer } : undefined).length; } catch (e) { queryErrors.push(`${source}/${sourceLayer}: ${String(e).slice(0, 120)}`); return null; }
          };
          const landmark = query(['landmark', 'landmark-airport'], box).map((f) => ({ layer: f.layer.id, class: f.properties?.class }));
          const buildings = query(['buildings-4'], box);
          const transit = rendered(layerIds.filter((id) => /^(rail|bus|pair|stop|station|letter|hall)/.test(id)));
          const ground = {
            water: rendered(['water']), park: rendered(['park']),
            roads: rendered(layerIds.filter((id) => /^roads-/.test(id))),
          };
          const sourceCounts = {};
          for (const [layer, sl] of [['water', 'water'], ['park', 'park'], ['landuse', 'landuse'], ['aeroway', 'aeroway'], ['building', 'building'], ['transportation', 'transportation']]) sourceCounts[layer] = source('ground', sl);
          const srcBuildings = (() => {
            try { return m.querySourceFeatures('ground', { sourceLayer: 'building' }).map((f) => Number(f.properties?.render_height) || 0); } catch { return []; }
          })();
          return {
            zoom: m.getZoom(), center: m.getCenter().toArray(), hash: location.hash,
            moving: m.isMoving(), tilesLoaded: m.areTilesLoaded(), styleLoaded: m.isStyleLoaded(),
            theme: document.documentElement.dataset.theme, canvas: [m.getCanvas().width, m.getCanvas().height],
            landmark, landmarkCount: landmark.length, buildingsDrawn: buildings.length,
            buildingHeights: {
              source: srcBuildings.length,
              atOrAbove: srcBuildings.filter((h) => h >= major).length,
              below: srcBuildings.filter((h) => h < major).length,
              max: srcBuildings.length ? Math.max(...srcBuildings) : null,
            },
            transitDrawn: transit, groundDrawn: ground, sourceCounts,
            sources: Object.fromEntries(['ground', 'sheet-0', 'sheet-4'].map((id) => { try { return [id, m.getSource(id) ? m.isSourceLoaded(id) : 'missing']; } catch { return [id, 'error']; } })),
            queryErrors: [...new Set(queryErrors)].slice(0, 5),
            tileResponses: (() => { const c = {}; for (const e of performance.getEntriesByType('resource')) if (e.name.includes('/tiles/')) { const k = String(e.responseStatus ?? 'n/a'); c[k] = (c[k] || 0) + 1; } return c; })(),
          };
        }, MAJOR);
        const file = `${OUT}/png/${v.id}-z${zoom}-${theme}.png`;
        await page.screenshot({ path: file });
        results.push({ theme, ...v, zoom, file, errors, failed, ...info });
        console.log(theme, v.id, `z${zoom}`, 'landmark', info.landmarkCount, 'buildings', info.buildingsDrawn,
          'transit', info.transitDrawn, 'water', info.groundDrawn.water, 'src-water', info.sourceCounts.water, info.queryErrors[0] ?? '');
        await ctx.close();
      }
    }
  }
} finally {
  await browser.close();
}
await writeFile(`${OUT}/info.json`, JSON.stringify(results, null, 2));
const bad = results.filter((r) => r.errors.length || !r.tilesLoaded || !r.transitDrawn || r.queryErrors.length);
if (bad.length) {
  console.error('captures with errors or no transit:', bad.map((r) => `${r.theme}-${r.id}-z${r.zoom}`));
  process.exitCode = 1;
}
console.log('done', results.length, 'captures');
