// Lettering audit F6 (route-number crowding at street zooms): before/after captures.
// Downtown places from the audit at z14/15/16, light and dark, 390x844.
// Each shot must render some transit (the transit gate: an empty frame is a capture
// failure, not a quiet map). Run: PORT=8790 LABEL=after node qa/f6-crowding/capture.mjs
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const base = `http://127.0.0.1:${process.env.PORT ?? 8790}`;
const out = new URL('.', import.meta.url);
const label = process.env.LABEL ?? process.argv[2] ?? 'after';
await mkdir(new URL(`shots-${label}/`, out), { recursive: true });

const PLACES = {
  union: { lat: 39.7536, lon: -105.00067 },
  civic: { lat: 39.74106, lon: -104.9868 },
  colfax: { lat: 39.7404, lon: -104.9779 },
};
const shots = [];
for (const theme of ['light', 'dark']) for (const place of Object.keys(PLACES)) for (const zoom of [14, 15, 16]) shots.push({ theme, place, zoom });

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const settled = (page) => page.waitForFunction(() => {
  const m = window.sheetsMap;
  return window.sheetsReady && m && !m.isMoving() && m.isStyleLoaded() && m.areTilesLoaded();
}, null, { timeout: 120_000 });
const results = [];
try {
  for (const theme of ['light', 'dark']) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1, colorScheme: theme, serviceWorkers: 'block' });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(() => localStorage.setItem('live', 'off'));
    const first = shots.find((s) => s.theme === theme);
    await page.goto(`${base}/?theme=${theme}#${first.zoom}/${PLACES[first.place].lat}/${PLACES[first.place].lon}`, { waitUntil: 'domcontentloaded' });
    await settled(page);
    for (const s of shots.filter((x) => x.theme === theme)) {
      const p = PLACES[s.place];
      await page.evaluate(({ hash, lat, lon, zoom }) => {
        location.hash = hash;
        window.sheetsMap.jumpTo({ center: [lon, lat], zoom });
      }, { hash: `${s.zoom}/${p.lat}/${p.lon}`, lat: p.lat, lon: p.lon, zoom: s.zoom });
      await settled(page);
      await page.waitForTimeout(900);
      const name = `${s.place}-z${s.zoom}-${theme}.png`;
      await page.screenshot({ path: new URL(`shots-${label}/${name}`, out).pathname });
      const info = await page.evaluate(() => {
        const m = window.sheetsMap;
        const ids = m.getStyle().layers.filter((l) => /^(bus-number|bus-stack|bus-street|bus-label|letter|station|rail|stop|picked-number|picked-stack)/.test(l.id) && !m.getLayer(l.id).isHidden?.(m.getZoom())).map((l) => l.id);
        const counts = {};
        let transit = 0;
        for (const id of ids) {
          const n = m.queryRenderedFeatures({ layers: [id] }).length;
          if (n) counts[id] = n;
          if (/^(bus-number|bus-stack|letter|station|rail)/.test(id)) transit += n;
        }
        return { zoom: m.getZoom(), transit, counts };
      });
      if (!info.transit) throw new Error(`${name}: transit gate failed (no bus number, letter, station or rail rendered)`);
      results.push({ name, ...info });
      console.log(name, JSON.stringify(info));
    }
    console.log(theme, 'pageerrors:', errors.slice(0, 5));
    await ctx.close();
  }
} finally {
  await browser.close();
}
await writeFile(new URL(`shots-${label}/index.json`, out), JSON.stringify({ label, results }, null, 2));
console.log('done', results.length);
