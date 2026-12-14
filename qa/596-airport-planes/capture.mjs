// Issue #596: airport plane marks, Denver Airport and Downtown Boulder at z14-16, light and dark,
// plus a held-out airport route stretch. Run: PORT=8788 node qa/596-airport-planes/capture.mjs [label]
// The before set was taken with public/js/sheets/style.js from c76cd1d; swap it in for that label.
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium, devices } from '@playwright/test';

const base = `http://127.0.0.1:${process.env.PORT ?? 8788}`;
const out = new URL('.', import.meta.url);
const label = process.argv[2] ?? 'after';
await mkdir(new URL(`shots-${label}/`, out), { recursive: true });

const PLACES = {
  airport: { lat: 39.847176, lon: -104.673861 },
  boulder: { lat: 40.01703, lon: -105.27653 },
  arapahoe: { lat: 39.600793, lon: -104.88649 },
};
const shots = [];
for (const place of ['airport', 'boulder', 'arapahoe']) for (const zoom of [14, 15, 16]) for (const theme of ['light', 'dark']) shots.push({ place, zoom, theme });

const phone = { ...devices['iPhone 14'] }; delete phone.defaultBrowserType;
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
  await page.goto(`${base}/?tiles=loose&theme=${theme}#${first.zoom}/${PLACES[first.place].lat}/${PLACES[first.place].lon}`, { waitUntil: 'domcontentloaded' });
  await settled(page);
  for (const s of shots.filter((x) => x.theme === theme)) {
    const p = PLACES[s.place];
    await page.evaluate(({ lat, lon, zoom }) => {
      location.hash = `${zoom}/${lat}/${lon}`;
      window.sheetsMap.jumpTo({ center: [lon, lat], zoom });
    }, { ...p, zoom: s.zoom });
    await settled(page).catch(() => {});
    await page.waitForTimeout(900);
    const name = `${s.place}-z${s.zoom}-${theme}.png`;
    await page.screenshot({ path: new URL(`shots-${label}/${name}`, out).pathname });
    const info = await page.evaluate(() => {
      const m = window.sheetsMap;
      const layers = m.getStyle().layers.filter((l) => /^(airport-plane|pair-plane)(-[\d.]+)?$/.test(l.id)).map((l) => l.id);
      const planes = layers.length ? m.queryRenderedFeatures({ layers }).filter((f) => f.properties.kind === 'airport-plane').map((f) => f.properties.routes) : [];
      return { zoom: m.getZoom(), planes };
    }).catch((e) => ({ error: String(e) }));
    results.push({ name, ...info });
    console.log(name, JSON.stringify(info));
  }
  console.log(theme, 'pageerrors:', errors.slice(0, 5));
  await ctx.close();
}
await browser.close();
await writeFile(new URL(`shots-${label}/index.json`, out), JSON.stringify({ label, results }, null, 2));
console.log('done', results.length);
