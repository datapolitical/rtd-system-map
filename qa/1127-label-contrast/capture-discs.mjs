// Capture every rail line's disc letter in both themes at z11 and z14 (#1127).
// node qa/1127-label-contrast/capture-discs.mjs <base-url> [out-dir]
// Each capture is centred on a mid-route station, clipped around the disc, and
// refused if the map drew no transit (qa/lib/transit-guard.mjs). Contact sheets
// gather one theme and zoom so every letter can be read at once.
import { chromium } from '@playwright/test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { assertTransitRendered } from '../lib/transit-guard.mjs';

const BASE = process.argv[2] ?? 'http://127.0.0.1:8788/';
const OUT = process.argv[3] ?? 'qa/1127-label-contrast/verify';
const W = 260, H = 180;
await mkdir(OUT, { recursive: true });

const browser = await chromium.launch();
const summary = [];
try {
  for (const theme of ['light', 'dark']) {
    const context = await browser.newContext({ viewport: { width: 393, height: 760 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true, colorScheme: theme, serviceWorkers: 'block' });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${BASE}?theme=${theme}&qa=1`);
    await page.waitForFunction(() => window.sheetsReady && window.sheetsAll && !window.sheetsMap.isMoving() && window.sheetsMap.isStyleLoaded() && window.sheetsMap.areTilesLoaded(), null, { timeout: 90000 });
    const routes = await page.evaluate(async () => (await (await fetch('/data/directory.json')).json()).routes.filter((r) => r.mode === 'rail').map((r) => r.route).sort());
    for (const zoom of [11, 14]) {
      for (const route of routes) {
        const info = await page.evaluate(async ({ route, zoom }) => {
          const dir = await (await fetch('/data/directory.json')).json();
          const stations = (await (await fetch('/data/stations.geojson')).json()).features;
          const r = dir.routes.find((x) => x.route === route && x.mode === 'rail');
          const station = stations.find((f) => f.properties.id === r.stations[Math.floor(r.stations.length / 2)])
            ?? stations.find((f) => r.stations.includes(f.properties.id));
          const [lon, lat] = station.geometry.coordinates;
          const map = window.sheetsMap;
          map.jumpTo({ center: [lon, lat], zoom });
          await new Promise((ok) => { const t = setTimeout(ok, 8000); map.once('idle', () => { clearTimeout(t); ok(); }); map.triggerRepaint(); });
          await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
          return { route, zoom, lon, lat, station: station.properties.name };
        }, { route, zoom });
        const n = await assertTransitRendered(page, { label: `${theme} z${zoom} ${route}` });
        const pt = await page.evaluate(({ lon, lat }) => { const p = window.sheetsMap.project([lon, lat]); return { x: p.x, y: p.y }; }, info);
        const clip = { x: Math.max(0, Math.min(393 - W, Math.round(pt.x - W / 2))), y: Math.max(0, Math.min(760 - H, Math.round(pt.y - H / 2))), width: W, height: H };
        const file = path.join(OUT, `${theme}-z${zoom}-${route}.png`);
        await page.screenshot({ path: file, clip });
        summary.push({ theme, zoom, route, station: info.station, renderedTransit: n, file });
        console.log(`ok ${theme} z${zoom} ${route} at ${info.station}: ${n} transit features`);
      }
    }
    await context.close();
    if (errors.length) throw new Error(`${theme}: page errors: ${errors.join('; ')}`);
  }
  for (const theme of ['light', 'dark']) {
    for (const zoom of [11, 14]) {
      const items = summary.filter((s) => s.theme === theme && s.zoom === zoom);
      const cells = await Promise.all(items.map(async (s) => `<figure><img src="data:image/png;base64,${(await readFile(s.file)).toString('base64')}"><figcaption>${s.route} &middot; ${s.station}</figcaption></figure>`));
      const sheet = await browser.newPage({ viewport: { width: 900, height: 400 } });
      await sheet.setContent(`<style>body{margin:0;background:#fff;font:14px system-ui;color:#111}h1{font-size:16px;margin:10px}.gallery{display:grid;grid-template-columns:repeat(3,${W}px);gap:10px;padding:0 10px 10px}figure{margin:0}img{display:block;width:${W}px;height:${H}px;border:1px solid #ccc}figcaption{font-size:12px;padding-top:2px}</style><h1>${theme} theme &middot; z${zoom} &middot; every rail line's disc letter</h1><div class="gallery">${cells.join('')}</div>`);
      await sheet.screenshot({ path: path.join(OUT, `contact-${theme}-z${zoom}.png`), fullPage: true });
      await sheet.close();
    }
  }
  await writeFile(path.join(OUT, 'summary.json'), JSON.stringify(summary, null, 2));
  console.log(`wrote ${summary.length} captures to ${OUT}`);
} finally {
  await browser.close();
}
