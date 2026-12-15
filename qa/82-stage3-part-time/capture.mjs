// #82 stage 3, part-time excursions: before/after phone captures at the
// places the snap changes. Before is main's live map (the rule absent);
// after is the local build of this branch. Chromium, light and dark.
// node qa/82-stage3-part-time/capture.mjs <before-url> <after-url> [outdir] [routes.geojson]
// routes.geojson is the unsnapped input (the places come from what the rule changes).
import { chromium } from '@playwright/test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { partsOf, projection, segmentDistance } from '../../scripts/lib/geom.mjs';
import { snapPartTime } from '../../scripts/lib/parttime.mjs';

const BEFORE = (process.argv[2] ?? 'https://drawn-map.rtd-system-map.pages.dev').replace(/\/$/, '');
const AFTER = (process.argv[3] ?? 'http://127.0.0.1:8788').replace(/\/$/, '');
const OUT = process.argv[4] ?? path.dirname(new URL(import.meta.url).pathname);
const ROUTES = process.argv[5] ?? new URL('../../public/data/routes.geojson', import.meta.url);
const VIEWPORT = { width: 390, height: 844 };
const ALL_DAY = new Set(['frequent', 'every30', 'hourly', 'infrequent']);

// The places the rule changes, from the data: each excursion's farthest
// point off the all-day line it comes back to, clustered within 800 m.
const routes = JSON.parse(await readFile(ROUTES, 'utf8'));
const bus = routes.features.filter((f) => f.properties.mode === 'bus');
const snapped = snapPartTime(bus, { precision: 5 });
const first = bus.find((f) => partsOf(f.geometry).some((p) => p.length >= 2));
const { project } = projection(partsOf(first.geometry).find((p) => p.length >= 2)[0], 5);
const offPoints = [];
bus.forEach((f, i) => {
  if (JSON.stringify(f.geometry) === JSON.stringify(snapped[i].geometry)) return;
  const after = partsOf(snapped[i].geometry).map((line) => line.map(project));
  let best = null;
  for (const part of partsOf(f.geometry)) for (const p of part) {
    const q = project(p);
    let d = Infinity;
    for (const line of after) for (let k = 1; k < line.length; k++) d = Math.min(d, segmentDistance(q, line[k - 1], line[k]));
    if (d > 12 && (!best || d > best.d)) best = { d, p };
  }
  if (best) offPoints.push({ route: f.properties.route, at: best.p, d: Math.round(best.d) });
});
offPoints.sort((a, b) => b.d - a.d);
const places = [];
for (const o of offPoints) {
  if (places.some((p) => Math.hypot((p.at[0] - o.at[0]) * 84000, (p.at[1] - o.at[1]) * 110540) < 800)) continue;
  places.push(o);
  if (places.length >= 6) break;
}
console.log(`places: ${places.map((p) => `${p.route} ${p.at[0].toFixed(5)},${p.at[1].toFixed(5)} (${p.d} m)`).join('; ')}`);

await mkdir(OUT, { recursive: true });
const browser = await chromium.launch({ browserName: 'chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const manifest = { before: BEFORE, after: AFTER, viewport: VIEWPORT, places, shots: [] };
try {
  for (const theme of ['light', 'dark']) {
    const context = await browser.newContext({
      viewport: VIEWPORT, deviceScaleFactor: 2, hasTouch: true, isMobile: true,
      colorScheme: theme, serviceWorkers: 'block',
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    let visits = 0;
    for (const place of places) {
      for (const [phase, base] of [['before', BEFORE], ['after', AFTER]]) {
        const hash = `#16/${place.at[1].toFixed(5)}/${place.at[0].toFixed(5)}`;
        await page.goto(`${base}/?theme=${theme}&qa=${++visits}${hash}`);
        await page.waitForFunction(() => window.sheetsReady && window.sheetsAll && window.sheetsMap
          && !window.sheetsMap.isMoving() && window.sheetsMap.loaded()
          && window.sheetsMap.isStyleLoaded() && window.sheetsMap.areTilesLoaded(), null, { timeout: 60_000 });
        await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))));
        await page.waitForTimeout(500);
        const file = `${place.route}-${place.at[0].toFixed(5)}_${place.at[1].toFixed(5)}-${theme}-${phase}.png`;
        await page.screenshot({ path: path.join(OUT, file) });
        manifest.shots.push({ ...place, theme, phase, file });
        console.log(`${theme} ${phase} ${file}`);
      }
    }
    if (errors.length) console.log('PAGE ERRORS', theme, [...new Set(errors)]);
    await context.close();
  }
} finally { await browser.close(); }
await writeFile(path.join(OUT, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
console.log('wrote manifest');
