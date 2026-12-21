// Before/after phone captures for #955 across z13-16 at the eight scorecard
// places, plus the six #1003 bus-direction places at the zoom their drawing is
// judged at. 390x844 Chromium, light and dark, from a local dev server. Every
// capture asserts that transit drew (the #1015 rule) before it is saved.
//
//   node qa/955-boxes/capture-zooms.mjs --out qa/955-boxes/zooms/after
// Options: --only id,id  --themes light,dark  --base URL
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import { trackPageErrors } from '../lib/page-errors.mjs';

const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const only = opt('--only')?.split(',');
const base = opt('--base') ?? process.env.RTD_SITE_URL ?? 'http://127.0.0.1:8788/';
const out = new URL(`./${opt('--out') ?? 'zooms/after'}/`, import.meta.url);
const THEMES = (opt('--themes') ?? 'light,dark').split(',');

// The scorecard's eight places (qa/scorecard-1219/manifest.json), each across
// the whole z13-16 range so the loop, jog or hook is seen at every drawing.
const PLACES = [
  { id: 'union', lat: 39.754289, lon: -105.001789 },
  { id: 'broadway', lat: 39.708681, lon: -104.993167 },
  { id: 'eastlake', lat: 39.923304, lon: -104.962311 },
  { id: 'ninemile', lat: 39.657589, lon: -104.845125 },
  { id: 'du', lat: 39.685239, lon: -104.964701 },
  { id: 'belleview', lat: 39.62771, lon: -104.904511 },
  { id: 'federal', lat: 39.719931, lon: -105.12896 },
  { id: 'perry', lat: 39.73472, lon: -105.039901 },
];
// #1003's six bus-direction places (qa/1003-capture.mjs), at the band zoom.
const DIRECTION = [
  { id: 'broomfield-1.5', zoom: 11.9, lat: 39.93665, lon: -105.12690 },
  { id: 'broomfield-1', zoom: 10.9, lat: 39.93029, lon: -105.13481 },
  { id: 'commerce-1', zoom: 10.9, lat: 39.78819, lon: -104.94291 },
  { id: 'downtown-1', zoom: 10.9, lat: 39.74577, lon: -104.99811 },
  { id: 'downtown-1.5a', zoom: 11.9, lat: 39.75991, lon: -104.99811 },
  { id: 'downtown-1.5b', zoom: 11.9, lat: 39.74556, lon: -105.00538 },
];
const VIEWS = [
  ...PLACES.flatMap((p) => [13, 14, 15, 16].map((zoom) => ({ id: `${p.id}-z${zoom}`, zoom, lat: p.lat, lon: p.lon }))),
  ...DIRECTION.map((d) => ({ id: `dir-${d.id}`, zoom: d.zoom, lat: d.lat, lon: d.lon })),
].filter((v) => !only || only.includes(v.id));

await mkdir(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const manifest = [];
for (const theme of THEMES) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, colorScheme: theme, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
  const page = await context.newPage();
  const tracker = await trackPageErrors(page);
  const errors = [];
  page.on('requestfailed', (r) => errors.push(`requestfailed: ${r.url()} ${r.failure()?.errorText}`));
  page.on('response', (r) => { if (r.status() >= 400) errors.push(`HTTP ${r.status()} ${r.url()}`); });
  for (const v of VIEWS) {
    errors.length = 0;
    await tracker.reset();
    const url = `${base}#${v.zoom}/${v.lat}/${v.lon}`;
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean(window.sheetsMap), null, { timeout: 120_000 });
    await page.waitForFunction(() => Boolean(window.sheetsReady), null, { timeout: 120_000 }).catch(() => {});
    await page.waitForFunction(() => window.sheetsMap.loaded(), null, { timeout: 120_000 }).catch(() => {});
    await page.waitForFunction(() => ['sheet-0', 'sheet-1', 'sheet-2', 'sheet-3', 'sheet-4']
      .some((id) => (window.sheetsMap?.querySourceFeatures(id)?.length ?? 0) > 0), null, { timeout: 120_000 }).catch(() => {});
    await page.waitForTimeout(2500);
    const measure = () => page.evaluate(() => {
      const m = window.sheetsMap;
      const counts = {};
      for (const l of m.getStyle().layers) {
        const base = l.id.replace(/-\d+(\.\d+)?$/, '');
        if (!/^(rail|bus|station|letter|name|pointer)/.test(base)) continue;
        let n = 0;
        try { n = m.queryRenderedFeatures({ layers: [l.id] }).length; } catch { n = -1; }
        counts[base] = (counts[base] ?? 0) + Math.max(0, n);
      }
      return { camera: { zoom: m.getZoom(), center: m.getCenter().toArray() }, counts };
    });
    let facts = await measure();
    let transit = Object.values(facts.counts).reduce((n, x) => n + x, 0);
    // Let the map paint again if the first frame after settling was still empty.
    for (let tries = 0; transit === 0 && tries < 10; tries++) {
      await page.evaluate(() => { window.sheetsMap.triggerRepaint(); });
      await page.waitForTimeout(1000);
      facts = await measure();
      transit = Object.values(facts.counts).reduce((n, x) => n + x, 0);
    }
    const file = `${v.id}-${theme}.png`;
    await page.screenshot({ path: new URL(file, out).pathname });
    const allErrors = [...errors, ...await tracker.list()];
    const consoleErrors = await tracker.full();
    if (allErrors.length || consoleErrors.length) console.log(`${v.id} ${theme} errors: ${JSON.stringify({ events: allErrors, console: consoleErrors }, null, 1)}`);
    if (!(transit > 0)) throw new Error(`${v.id} ${theme}: no transit drawn (${JSON.stringify(facts.counts)}) errors=${JSON.stringify({ events: allErrors, console: consoleErrors })}`);
    manifest.push({ id: v.id, theme, url, ...facts, transit, errors: allErrors, consoleErrors, file });
    console.log(`${v.id} ${theme}: z${facts.camera.zoom.toFixed(2)} transit=${transit} errors=${errors.length}`);
  }
  await context.close();
}
await browser.close();
await writeFile(new URL('manifest.json', out), JSON.stringify(manifest, null, 2) + '\n');
