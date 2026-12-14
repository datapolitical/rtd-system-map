// Issue #160, zoom 14-16 band captures on real built RTD data (public/data on disk).
// Run: PORT=8790 node qa/160-z14-16/capture.mjs [label]
// Writes PNGs here. Live off. Viewport 390x844, Chromium (software GL).
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium, devices } from '@playwright/test';

const base = `http://127.0.0.1:${process.env.PORT ?? 8790}`;
const out = new URL('.', import.meta.url);
const label = process.argv[2] ?? 'before';
await mkdir(new URL(`shots-${label}/`, out), { recursive: true });

const PLACES = {
  union:     { lat: 39.7536,  lon: -105.00067 },
  civic:     { lat: 39.74106, lon: -104.9868 },
  boulder:   { lat: 40.01703, lon: -105.27653 },
  aurora:    { lat: 39.70886, lon: -104.8188 },
  airport:   { lat: 39.847176, lon: -104.673861 },
  westminster:{ lat: 39.822968, lon: -105.029517 },
  ridgegate: { lat: 39.520012, lon: -104.865803 },
  jeffco:    { lat: 39.726729, lon: -105.201847 },
};
const shots = [];
const add = (theme, place, zoom, route) => shots.push({ theme, place, zoom, route });
for (const z of [13.9, 14, 14.5, 14.9, 15, 15.5, 15.9, 16]) add('light', 'union', z);
for (const z of [14, 15, 16]) { add('light', 'civic', z); add('light', 'boulder', z); add('light', 'aurora', z); }
for (const z of [14, 15, 16]) add('light', 'airport', z);
for (const z of [15, 16]) { add('light', 'westminster', z); add('light', 'ridgegate', z); add('light', 'jeffco', z); }
add('light', 'union', 14.5, 'rail/A'); add('light', 'union', 15.5, 'rail/A'); add('light', 'union', 16, 'rail/A');
add('light', 'union', 15, 'bus/15L'); add('light', 'union', 16, 'bus/15L');
add('light', 'boulder', 15, 'bus/AB');
for (const z of [14, 14.9, 15, 15.9, 16]) add('dark', 'union', z);
for (const z of [15, 16]) { add('dark', 'civic', z); add('dark', 'boulder', z); add('dark', 'aurora', z); }
add('dark', 'airport', 16); add('dark', 'union', 15, 'rail/A'); add('dark', 'union', 15, 'bus/15L');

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
  await page.addInitScript(() => { localStorage.setItem('live', 'off'); localStorage.setItem('theme', location.search?.includes('dark') ? 'dark' : 'light'); });
  const first = shots.find((s) => s.theme === theme && !s.route);
  await page.goto(`${base}/?theme=${theme}#${first.zoom}/${PLACES[first.place].lat}/${PLACES[first.place].lon}`, { waitUntil: 'domcontentloaded' });
  await settled(page);
  for (const s of shots.filter((x) => x.theme === theme)) {
    const p = PLACES[s.place];
    const hash = `${s.zoom}/${p.lat}/${p.lon}${s.route ? `/${s.route}` : ''}`;
    await page.evaluate(({ hash, lat, lon, zoom }) => {
      location.hash = hash;
      window.sheetsMap.jumpTo({ center: [lon, lat], zoom });
    }, { hash, lat: p.lat, lon: p.lon, zoom: s.zoom });
    await settled(page).catch(() => {});
    await page.waitForTimeout(900);
    const name = `${s.place}-z${s.zoom}${s.route ? '-' + s.route.replace('/', '') : ''}-${theme}.png`;
    await page.screenshot({ path: new URL(`shots-${label}/${name}`, out).pathname });
    const info = await page.evaluate(() => {
      const m = window.sheetsMap;
      const srcs = [...new Set(m.getStyle().layers.filter((l) => (l.source ?? '').startsWith('sheet-')).map((l) => l.source))];
      const vis = srcs.filter((src) => m.getStyle().layers.some((l) => l.source === src && !m.getLayer(l.id).isHidden?.(m.getZoom())));
      return { zoom: m.getZoom(), pick: window.sheetsPick?.route ?? null, sources: vis };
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
