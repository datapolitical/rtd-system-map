// Fresh phone captures of the live site for the 2026-12-18 scorecard.
// 390x844 Chromium (iPhone 14 profile, Chromium engine), light and dark,
// at the views DESIGN.md's "Design review rubric" names.
// Run: node qa/scorecard-1218/capture.mjs [--only id,id] [--base URL]
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium, devices } from '@playwright/test';
import { quietFaults } from '../lib/faults.mjs';

const BASE = process.env.RTD_SITE_URL || 'https://map.chrisfnicholson.com/';
const OUT = new URL('./', import.meta.url);
const VIEWS = [
  { id: 'opening' },
  { id: 'regional', zoom: 9, lat: 39.74, lon: -104.99 },
  { id: 'district', zoom: 11, lat: 39.745, lon: -104.995 },
  { id: 'downtown-union', zoom: 12, lat: 39.7529, lon: -105.0002 },
  { id: 'rail-close', zoom: 14, lat: 39.7529, lon: -105.0002 },
  { id: 'bus-close', zoom: 14, lat: 39.7406, lon: -104.9878 },
  { id: 'live', zoom: 12, lat: 39.749, lon: -104.995, mode: 'live' },
];
const THEMES = ['light', 'dark'];

const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const only = opt('--only')?.split(',');
const base = opt('--base') ?? BASE;
const views = VIEWS.filter((v) => !only || only.includes(v.id));

const phone = { ...devices['iPhone 14'] };
delete phone.defaultBrowserType;

await mkdir(new URL('./shots/', OUT), { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const manifest = [];
for (const theme of THEMES) {
  for (const v of views) {
    const context = await browser.newContext({ ...phone, colorScheme: theme });
    const page = await context.newPage();
    await quietFaults(page);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route(/^https:\/\/static\.cloudflareinsights\.com\//, (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: '' }));
    await page.route(/^https:\/\/cloudflareinsights\.com\//, (r) => r.fulfill({ status: 204, body: '' }));
    const url = v.zoom === undefined ? base : `${base}#${v.zoom}/${v.lat}/${v.lon}${v.mode ? `?mode=${v.mode}` : ''}`;
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean(window.sheetsMap), null, { timeout: 90_000 });
    await page.waitForFunction(() => Boolean(window.sheetsReady), null, { timeout: 90_000 }).catch(() => {});
    await page.waitForFunction(() => window.sheetsMap.loaded(), null, { timeout: 90_000 }).catch(() => {});
    if (v.mode === 'live') {
      await page.waitForFunction(() => document.querySelector('#live-button')?.getAttribute('aria-pressed') === 'true', null, { timeout: 60_000 }).catch(() => {});
      await page.waitForFunction(() => (window.sheetsMap?.querySourceFeatures('live-vehicles')?.length ?? 0) > 0, null, { timeout: 60_000 }).catch(() => {});
    }
    await page.waitForTimeout(2500);
    const camera = await page.evaluate(() => ({ zoom: window.sheetsMap.getZoom(), center: window.sheetsMap.getCenter().toArray() }));
    const liveOn = await page.evaluate(() => document.querySelector('#live-button')?.getAttribute('aria-pressed') ?? null);
    const vehicles = await page.evaluate(() => (window.sheetsMap?.querySourceFeatures('live-vehicles')?.length ?? null));
    const file = `shots/${v.id}-${theme}.png`;
    await page.screenshot({ path: new URL(file, OUT).pathname });
    manifest.push({ id: v.id, theme, url, camera, liveOn, vehicles, errors, file });
    console.log(`${v.id} ${theme}: z${camera.zoom.toFixed(2)} ${camera.center.map((n) => n.toFixed(5)).join(',')} live=${liveOn} vehicles=${vehicles} errors=${errors.length}`);
    await context.close();
  }
}
await browser.close();
const prior = await readFile(new URL('./manifest.json', OUT), 'utf8').then(JSON.parse).catch(() => []);
const merged = [...prior.filter((p) => !manifest.some((m) => m.id === p.id && m.theme === p.theme)), ...manifest]
  .sort((a, b) => (a.id === b.id ? a.theme.localeCompare(b.theme) : a.id.localeCompare(b.id)));
await writeFile(new URL('./manifest.json', OUT), JSON.stringify(merged, null, 2) + '\n');
