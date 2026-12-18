// Union Station in Live, phone size, both themes, against the local dev servers.
// Saves the capture, the camera and every drawn vehicle's route, position, screen
// point and capsule size, so a pile can be counted from the data as well as read
// from the picture.
// Run: node qa/920-live-badges/capture.mjs [--tag before] [--view 12/39.7543/-105.0018]
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium, devices } from '@playwright/test';

const BASE = process.env.RTD_DEV_URL || 'http://localhost:8792/';
const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const tag = opt('--tag') ?? 'run';
const views = (opt('--view') ?? '12/39.7543/-105.0018,12/39.749/-104.995').split(',');
const OUT = new URL('./', import.meta.url);
const phone = { ...devices['iPhone 14'] };
delete phone.defaultBrowserType;

await mkdir(new URL('./shots/', OUT), { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const manifest = [];
for (const theme of ['light', 'dark']) {
  for (const view of views) {
    const context = await browser.newContext({ ...phone, browserName: 'chromium', colorScheme: theme });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${BASE}#${view}?mode=live`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean(window.sheetsMap), null, { timeout: 90_000 });
    await page.waitForFunction(() => window.sheetsMap.loaded(), null, { timeout: 90_000 }).catch(() => {});
    await page.waitForFunction(() => document.querySelector('#live-button')?.getAttribute('aria-pressed') === 'true', null, { timeout: 60_000 });
    await page.waitForFunction(() => (window.sheetsMap?.querySourceFeatures('live-vehicles')?.length ?? 0) > 0, null, { timeout: 60_000 });
    await page.waitForTimeout(3000);
    const data = await page.evaluate(() => {
      const map = window.sheetsMap;
      const feats = map.querySourceFeatures('live-vehicles').map((f) => {
        const { x, y } = map.project(f.geometry.coordinates);
        return { route: f.properties.route, mode: f.properties.mode, id: f.properties.id, at: f.geometry.coordinates, x: Math.round(x), y: Math.round(y), pill: f.properties.pill ?? null, plain: f.properties.plain ?? null };
      });
      return { zoom: map.getZoom(), center: map.getCenter().toArray(), features: feats };
    });
    const id = view.replaceAll('/', '_').replaceAll('.', 'p');
    const file = `shots/${tag}-${id}-${theme}.png`;
    await page.screenshot({ path: new URL(file, OUT).pathname });
    manifest.push({ tag, view, theme, file, errors, ...data });
    console.log(`${tag} ${view} ${theme}: z${data.zoom.toFixed(2)} vehicles=${data.features.length} errors=${errors.length}`);
    await context.close();
  }
}
await browser.close();
await writeFile(new URL(`./${tag}-manifest.json`, OUT), JSON.stringify(manifest, null, 2) + '\n');
