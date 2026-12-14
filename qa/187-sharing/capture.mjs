// #187 sharing kit: phone-sized screenshots of the live map, light and dark.
// Real built data on disk (public/data); nothing about RTD's network is written
// here. The whole-district view is the page's own opening view. The detail view
// centres the one hub in the built station data at a zoom where bus route lists
// are drawn. The detail view is shifted a little west of the hub so the
// neighbouring station names at the screen's left edge stay whole. 390 x 844
// CSS px, Chromium, deviceScaleFactor 2.
//   PORT=8788 node qa/187-sharing/capture.mjs [--out docs/sharing]
import { chromium } from '@playwright/test';
import { mkdir, readFile, writeFile, copyFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { goTo } from '../screen/inpage.mjs';
import { stubAnalytics } from '../lib/analytics.mjs';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? fallback : process.argv[i + 1]; };
const url = arg('url', `http://127.0.0.1:${process.env.PORT ?? 8788}`).replace(/\/$/, '');
const out = arg('out', 'docs/sharing');
const stations = JSON.parse(await readFile(here('../../public/data/stations.geojson'), 'utf8'));
const hub = stations.features.find((f) => f.properties.hub)?.geometry.coordinates;
if (!hub) throw new Error('no hub station in public/data/stations.geojson');
const [lon, lat] = hub;

await mkdir(here(`../../${out}`), { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const manifest = [];
try {
  for (const theme of ['light', 'dark']) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block', colorScheme: theme });
    const page = await context.newPage();
    await stubAnalytics(page);
    await page.goto(`${url}/?theme=${theme}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.sheetsReady && Boolean(window.sheetsMap), null, { timeout: 120_000 });
    await page.waitForFunction(() => !document.querySelector('#poster'), null, { timeout: 120_000 });
    await page.waitForFunction(() => { const m = window.sheetsMap; return !m.isMoving() && m.isStyleLoaded() && m.areTilesLoaded(); }, null, { timeout: 120_000 });
    const settle = async () => {
      await page.mouse.move(2, 840);
      await page.waitForFunction(() => { const m = window.sheetsMap; return !m.isMoving() && m.isStyleLoaded() && m.areTilesLoaded() && m.loaded(); }, null, { timeout: 120_000 });
      await page.waitForTimeout(600);
    };
    await settle();
    const opening = `${out}/opening-${theme}.png`;
    await page.screenshot({ path: here(`../../${opening}`) });
    const c0 = await page.evaluate(() => { const m = window.sheetsMap; const c = m.getCenter(); return { zoom: m.getZoom(), lat: c.lat, lon: c.lng }; });
    manifest.push({ view: 'opening', theme, file: opening, camera: c0 });
    console.log(`${opening} <- opening ${c0.zoom} ${c0.lat.toFixed(5)},${c0.lon.toFixed(5)}`);

    const actual = await page.evaluate(goTo, { zoom: 12, lat: lat - 0.001, lon: lon - 0.008, expectId: null });
    await settle();
    const downtown = `${out}/downtown-${theme}.png`;
    await page.screenshot({ path: here(`../../${downtown}`) });
    manifest.push({ view: 'downtown', theme, file: downtown, camera: { zoom: actual.zoom, lat: actual.lat, lon: actual.lon }, timedOut: actual.timedOut });
    console.log(`${downtown} <- downtown ${actual.zoom} ${actual.lat.toFixed(5)},${actual.lon.toFixed(5)}${actual.timedOut ? ' TIMED OUT' : ''}`);
    await context.close();
  }
} finally {
  await browser.close();
}
await writeFile(here('./manifest.json'), JSON.stringify(manifest, null, 1));
for (const item of manifest) await copyFile(here(`../../${item.file}`), here(`./${item.file.split('/').pop()}`));
console.log(`captured ${manifest.length} sharing images into ${out}`);
