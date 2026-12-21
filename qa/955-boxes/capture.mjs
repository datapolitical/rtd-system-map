// Before/after phone captures for #955 (boxy bus jogs, hooks and U-loops).
// 390x844 Chromium, light and dark, at the scorecard's own cameras, from a
// local dev server (or --base URL). Every capture asserts that transit drew.
// Run: node qa/955-boxes/capture.mjs --out qa/955-boxes/after
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import { trackPageErrors } from '../lib/page-errors.mjs';

const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const only = opt('--only')?.split(',');
const base = opt('--base') ?? process.env.RTD_SITE_URL ?? 'http://127.0.0.1:8788/';
const out = new URL(`./${opt('--out') ?? 'after'}/`, import.meta.url);
// The tile delivery to read: the default archives need HTTP byte ranges, which
// the plain dev server does not serve, so a local run reads the loose tiles.
const tiles = opt('--tiles');
const query = tiles ? `?tiles=${tiles}` : '';
// The scorecard's cameras (qa/scorecard-1219/manifest.json), one per pair of views.
const VIEWS = [
  { id: 'union-z16', zoom: 16, lat: 39.754289, lon: -105.001789 },
  { id: 'broadway-z14', zoom: 14, lat: 39.708681, lon: -104.993167 },
  { id: 'eastlake-z14', zoom: 14, lat: 39.923304, lon: -104.962311 },
  { id: 'ninemile-z14', zoom: 14, lat: 39.657589, lon: -104.845125 },
  { id: 'du-z14', zoom: 14, lat: 39.685239, lon: -104.964701 },
  { id: 'belleview-z14', zoom: 14, lat: 39.62771, lon: -104.904511 },
  { id: 'federal-z14', zoom: 14, lat: 39.719931, lon: -105.12896 },
  { id: 'perry-z14', zoom: 14, lat: 39.73472, lon: -105.039901 },
];
const THEMES = ['light', 'dark'];
const views = VIEWS.filter((v) => !only || only.includes(v.id));

await mkdir(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const manifest = [];
for (const theme of THEMES) {
  for (const v of views) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, colorScheme: theme, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
    const page = await context.newPage();
    const tracker = await trackPageErrors(page);
    const errors = [];
    const url = `${base}${query}#${v.zoom}/${v.lat}/${v.lon}`;
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean(window.sheetsMap), null, { timeout: 120_000 });
    await page.waitForFunction(() => Boolean(window.sheetsReady), null, { timeout: 120_000 }).catch(() => {});
    await page.waitForFunction(() => window.sheetsMap.loaded(), null, { timeout: 120_000 }).catch(() => {});
    await page.waitForFunction(() => ['sheet-0', 'sheet-1', 'sheet-2', 'sheet-3', 'sheet-4']
      .some((id) => (window.sheetsMap?.querySourceFeatures(id)?.length ?? 0) > 0), null, { timeout: 120_000 }).catch(() => {});
    await page.waitForTimeout(2500);
    const facts = await page.evaluate(() => {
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
    const transit = Object.values(facts.counts).reduce((n, x) => n + x, 0);
    const file = `${v.id}-${theme}.png`;
    await page.screenshot({ path: new URL(file, out).pathname });
    const allErrors = [...errors, ...await tracker.list()];
    const consoleErrors = await tracker.full();
    if (allErrors.length || consoleErrors.length) console.log(`${v.id} ${theme} errors: ${JSON.stringify({ events: allErrors, console: consoleErrors }, null, 1)}`);
    if (!(transit > 0)) throw new Error(`${v.id} ${theme}: no transit drawn (${JSON.stringify(facts.counts)}) errors=${JSON.stringify({ events: allErrors, console: consoleErrors })}`);
    manifest.push({ id: v.id, theme, url, ...facts, transit, errors: allErrors, consoleErrors, file });
    console.log(`${v.id} ${theme}: z${facts.camera.zoom.toFixed(2)} transit=${transit} errors=${errors.length}`);
    await context.close();
  }
}
await browser.close();
await writeFile(new URL('manifest.json', out), JSON.stringify(manifest, null, 2) + '\n');
