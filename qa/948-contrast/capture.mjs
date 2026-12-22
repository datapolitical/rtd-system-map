// qa/948-contrast/capture.mjs — fresh phone captures for #948 (place words
// and the BUS CONCOURSE label contrast, Legible gate).
//
// Real RTD data only: the view cameras are the scorecard's named places and
// zooms (iPhone 14 profile, Chromium, light and dark; 390x844 screen, 390x664
// CSS viewport at DPR 3, so PNGs are 1170x1992 as in qa/scorecard-1218). The
// script waits for the map's tiles and transit to draw, asserts transit is
// rendered, and saves full-view PNGs plus diagnostics in a manifest.
//
// Usage: PHASE=before node qa/948-contrast/capture.mjs
//        PHASE=after  node qa/948-contrast/capture.mjs
// Env: CAPTURE_URL (default http://127.0.0.1:8788)
import { chromium, devices } from '@playwright/test';
import { quietFaults } from '../lib/faults.mjs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertTransitRendered, countTransitFeatures } from '../lib/transit-guard.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PHASE = process.env.PHASE === 'before' ? 'before' : 'after';
const BASE = (process.env.CAPTURE_URL || 'http://127.0.0.1:8788').replace(/\/$/, '');
const VIEWS = [
  { id: 'opening' },
  { id: 'regional', zoom: 8.75, lat: 39.745, lon: -104.975 },
  { id: 'z10', zoom: 10, lat: 39.745, lon: -105.0 },
  { id: 'downtown', zoom: 12, lat: 39.7529, lon: -105.0002 },
  { id: 'auraria', zoom: 14, lat: 39.7425, lon: -105.012 },
  { id: 'west-colfax', zoom: 14, lat: 39.74, lon: -105.037 },
  { id: 'villa-park', zoom: 13, lat: 39.742, lon: -105.035 },
  { id: 'yale', zoom: 14, lat: 39.667761, lon: -104.838173 },
  { id: 'bus-close', zoom: 14, lat: 39.7406, lon: -104.9878 },
  { id: 'hall', zoom: 16, lat: 39.7543, lon: -105.00158 },
  { id: 'street-level', zoom: 16, lat: 39.7406, lon: -104.9878 },
];
const THEMES = ['light', 'dark'];
const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const only = opt('--only')?.split(',');
const views = VIEWS.filter((v) => !only || only.includes(v.id));
const themes = opt('--theme') ? [opt('--theme')] : THEMES;

const phone = { ...devices['iPhone 14'] };
delete phone.defaultBrowserType;

const outDir = path.join(HERE, PHASE);
await mkdir(outDir, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const manifest = [];
for (const theme of themes) {
  for (const v of views) {
    const context = await browser.newContext({ ...phone, colorScheme: theme });
    const page = await context.newPage();
    await quietFaults(page);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route(/^https:\/\/static\.cloudflareinsights\.com\//, (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: '' }));
    await page.route(/^https:\/\/cloudflareinsights\.com\//, (r) => r.fulfill({ status: 204, body: '' }));
    const url = v.zoom === undefined ? `${BASE}/` : `${BASE}/#${v.zoom}/${v.lat}/${v.lon}`;
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean(window.sheetsMap), null, { timeout: 90_000 });
    await page.waitForFunction(() => Boolean(window.sheetsReady), null, { timeout: 90_000 }).catch(() => {});
    await page.waitForFunction(() => window.sheetsMap.loaded(), null, { timeout: 90_000 }).catch(() => {});
    await page.waitForFunction(() => {
      const m = window.sheetsMap;
      return m && !m.isMoving() && m.isStyleLoaded() && m.areTilesLoaded();
    }, null, { timeout: 120_000 }).catch(() => {});
    await page.waitForTimeout(2500);
    const transit = await assertTransitRendered(page, { label: `${v.id} ${theme}` });
    const camera = await page.evaluate(() => ({ zoom: window.sheetsMap.getZoom(), center: window.sheetsMap.getCenter().toArray() }));
    const file = `${v.id}-${theme}.png`;
    await page.screenshot({ path: path.join(outDir, file) });
    manifest.push({ id: v.id, theme, url, camera, transit, errors, file });
    console.log(`${v.id} ${theme}: z${camera.zoom.toFixed(2)} ${camera.center.map((n) => n.toFixed(5)).join(',')} transit=${transit} errors=${errors.length}`);
    await context.close();
  }
}
await browser.close();
const prior = await readFile(path.join(outDir, 'manifest.json'), 'utf8').then(JSON.parse).catch(() => []);
const merged = [...prior.filter((p) => !manifest.some((m) => m.id === p.id && m.theme === p.theme)), ...manifest]
  .sort((a, b) => (a.id === b.id ? a.theme.localeCompare(b.theme) : a.id.localeCompare(b.id)));
await writeFile(path.join(outDir, 'manifest.json'), JSON.stringify(merged, null, 2) + '\n');
