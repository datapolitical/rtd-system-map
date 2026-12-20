// Capture the #947 station-name views (390x844 phone, light and dark) against
// a running site, settled through the page's own address fragment.
// Run: node qa/947-confirm/capture.mjs [--base URL] [--out DIR] [--only id,id] [--themes light,dark]
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { goTo } from '../screen/inpage.mjs';
import { stubAnalytics } from '../lib/analytics.mjs';

const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? fallback : process.argv[i + 1]; };
const base = (arg('base', process.env.RTD_SITE_URL || 'http://localhost:8788')).replace(/\/$/, '');
const out = arg('out', 'qa/.scratch/947');
const only = arg('only')?.split(',');
const themes = arg('themes', 'light,dark').split(',');

// The scorecard-1219 views named by #947, with the camera the card used
// (qa/606-rubric/set.json).
const VIEWS = [
  { id: 'z12-hub', zoom: 12, lat: 39.754289, lon: -105.001789, note: 'Ball Arena unlabelled at z12 (v05/v06)' },
  { id: 'z14-hub', zoom: 14, lat: 39.754289, lon: -105.001789, note: 'no station names at the z14 hub (v07/v08)' },
  { id: 'z14-sample59', zoom: 14, lat: 39.741672, lon: -105.010795, note: 'Empower Field unlabelled (v15/v16)' },
  { id: 'z14-sample125', zoom: 14, lat: 39.62771, lon: -104.904511, note: 'T chip covers Belleview (v25/v26)' },
  { id: 'z14-sample121', zoom: 14, lat: 39.545363, lon: -104.869547, note: 'Sky Ridge dark only (v37/v38)' },
];
const picked = VIEWS.filter((v) => !only || only.some((o) => v.id.startsWith(o)));

await mkdir(fileURLToPath(new URL(`../../${out}/`, import.meta.url)), { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const manifest = [];
try {
  for (const theme of themes) {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true,
      serviceWorkers: 'block', colorScheme: theme,
    });
    const page = await context.newPage();
    await stubAnalytics(page);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${base}/?theme=${theme}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.sheetsReady && Boolean(window.sheetsMap), null, { timeout: 120_000 });
    await page.waitForFunction(() => !document.querySelector('#poster'), null, { timeout: 120_000 });
    await page.waitForFunction(() => { const m = window.sheetsMap; return !m.isMoving() && m.isStyleLoaded() && m.areTilesLoaded(); }, null, { timeout: 120_000 });
    for (const v of picked) {
      const actual = await page.evaluate(goTo, { ...v, expectId: null });
      await page.mouse.move(2, 840);
      const drawing = await page.evaluate(() => window.sheetsMap.getLayer('name-3')?.minzoom < 24 ? 3
        : window.sheetsMap.getLayer('name-4')?.minzoom < 24 ? 4 : null);
      // What the style says is drawn at this camera: every station-name feature
      // and the layer it lives on, read from the sources, not guessed.
      const names = await page.evaluate(() => {
        const map = window.sheetsMap;
        const box = map.getBounds();
        const out = [];
        for (const layer of map.getStyle().layers) {
          if (layer.type !== 'symbol' || !/^name-\d/.test(layer.id) || map.getLayer(layer.id).minzoom >= 24) continue;
          for (const f of map.querySourceFeatures(layer.source, { filter: layer.filter })) {
            const p = f.properties ?? {};
            if (p.shape !== 'name' && p.shape !== 'station-name') continue;
            const g = f.geometry;
            if (g?.type !== 'Point' || !box.contains(g.coordinates)) continue;
            out.push({ layer: layer.id, id: p.id, text: p.text ?? p.name, station: p.station });
          }
        }
        return out;
      });
      const file = `${out}/${v.id}-${theme}.png`;
      await page.screenshot({ path: fileURLToPath(new URL(`../../${file}`, import.meta.url)) });
      manifest.push({ id: `${v.id}-${theme}`, file, note: v.note, camera: v, actual, drawing, names, errors: errors.length });
      console.log(`${v.id} ${theme}: z${actual.zoom} ${actual.lat.toFixed(5)},${actual.lon.toFixed(5)} drawing=${drawing} names=${names.map((n) => n.text).join(' | ')} errors=${errors.length}`);
    }
    await context.close();
  }
} finally {
  await browser.close();
}
await writeFile(fileURLToPath(new URL(`../../${out}/manifest.json`, import.meta.url)), `${JSON.stringify(manifest, null, 1)}\n`);
