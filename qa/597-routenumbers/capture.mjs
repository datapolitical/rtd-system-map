// Issue #597, route numbers on bends and halls: real built RTD data (public/data),
// 390x844 Chromium, z15 and z16, light and dark, Live off.
// Run: PORT=8788 node qa/597-routenumbers/capture.mjs [before|after]
// `tiles=loose`: wrangler pages dev answers partial requests with the whole file, so
// PMTiles' range reads abort locally; the loose tiles are cut from the same build.
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium, devices } from '@playwright/test';

const base = `http://127.0.0.1:${process.env.PORT ?? 8788}`;
const out = new URL('.', import.meta.url);
const label = process.argv[2] ?? 'before';
await mkdir(new URL(`shots-${label}/`, out), { recursive: true });

const PLACES = {
  civic: { lat: 39.74106, lon: -104.9868 },
  westminster: { lat: 39.822968, lon: -105.029517 },
  union: { lat: 39.7536, lon: -105.00067 },
  boulder: { lat: 40.01703, lon: -105.27653 },
};
const shots = [];
for (const place of Object.keys(PLACES)) for (const zoom of [15, 16]) for (const theme of ['light', 'dark']) shots.push({ place, zoom, theme });

const phone = { ...devices['iPhone 14'] };
delete phone.defaultBrowserType;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const settled = (page) => page.waitForFunction(() => {
  const m = window.sheetsMap;
  return window.sheetsReady && m && !m.isMoving() && m.isStyleLoaded() && m.areTilesLoaded();
}, null, { timeout: 90_000 });
const results = [];
for (const theme of ['light', 'dark']) {
  const ctx = await browser.newContext({ ...phone, viewport: { width: 390, height: 844 }, colorScheme: theme });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript((theme) => { localStorage.setItem('live', 'off'); localStorage.setItem('theme', theme); }, theme);
  const first = shots.find((s) => s.theme === theme);
  await page.goto(`${base}/?theme=${theme}&tiles=loose#${first.zoom}/${PLACES[first.place].lat}/${PLACES[first.place].lon}`, { waitUntil: 'domcontentloaded' });
  await settled(page);
  for (const s of shots.filter((x) => x.theme === theme)) {
    const p = PLACES[s.place];
    await page.evaluate(({ lat, lon, zoom }) => {
      window.sheetsMap.jumpTo({ center: [lon, lat], zoom });
      location.hash = `${zoom}/${lat}/${lon}`;
    }, { lat: p.lat, lon: p.lon, zoom: s.zoom });
    await settled(page).catch(() => {});
    await page.waitForTimeout(900);
    const name = `${s.place}-z${s.zoom}-${theme}.png`;
    await page.screenshot({ path: new URL(`shots-${label}/${name}`, out).pathname });
    const info = await page.evaluate(() => ({ zoom: window.sheetsMap.getZoom() }));
    results.push({ name, ...s, ...info });
    console.log(name, JSON.stringify(info));
  }
  console.log(theme, 'pageerrors:', errors.slice(0, 5));
  await ctx.close();
}
await browser.close();
await writeFile(new URL(`shots-${label}/index.json`, out), JSON.stringify({ label, results }, null, 2));
console.log('done', results.length);
