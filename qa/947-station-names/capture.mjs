// #947 station-name views: 390x844 phone, light and dark, settled through the
// page's own address fragment, with the names that are actually drawn recorded.
// Run against a server of this build: node qa/947-station-names/capture.mjs --out after
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { goTo } from '../screen/inpage.mjs';
import { stubAnalytics } from '../lib/analytics.mjs';

const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? fallback : process.argv[i + 1]; };
const base = (arg('base', process.env.RTD_SITE_URL || 'http://localhost:8788')).replace(/\/$/, '');
const out = arg('out', 'after');
const only = arg('only')?.split(',');
const themes = arg('themes', 'light,dark').split(',');
const here = (p) => fileURLToPath(new URL(p, import.meta.url));

// The scorecard-1219 cameras (qa/606-rubric/set.json) of the views #947 names.
const VIEWS = [
  { id: 'z12-hub', zoom: 12, lat: 39.754289, lon: -105.001789, note: 'v05/v06: Ball Arena unlabelled at z12' },
  { id: 'z14-hub', zoom: 14, lat: 39.754289, lon: -105.001789, note: 'v07/v08: no station names at the z14 hub' },
  { id: 'z14-sample59', zoom: 14, lat: 39.741672, lon: -105.010795, note: 'v15/v16: Empower Field unlabelled' },
  { id: 'z14-sample125', zoom: 14, lat: 39.62771, lon: -104.904511, note: 'v25/v26: T chip covers Belleview' },
  { id: 'z14-sample121', zoom: 14, lat: 39.545363, lon: -104.869547, note: 'v37/v38: Sky Ridge dark only' },
];
const picked = VIEWS.filter((v) => !only || only.some((o) => v.id.startsWith(o)));

await mkdir(here(`${out}/`), { recursive: true });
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
      const seen = await page.evaluate(() => {
        const map = window.sheetsMap;
        const names = [];
        for (const l of map.getStyle().layers) {
          if (!/^name-\d/.test(l.id)) continue;
          for (const f of map.queryRenderedFeatures({ layers: [l.id] })) names.push(f.properties?.text ?? f.properties?.name);
        }
        const transit = map.queryRenderedFeatures().filter((f) => f.properties?.kind === 'rail' || f.properties?.kind === 'bus' || f.properties?.kind === 'station').length;
        return { names: [...new Set(names)].sort(), transit };
      });
      // The capture is only evidence if the transit drawing really drew.
      if (!seen.transit) throw new Error(`${v.id} ${theme}: no transit features rendered`);
      const file = `${out}/${v.id}-${theme}.png`;
      await page.screenshot({ path: here(file) });
      manifest.push({ id: `${v.id}-${theme}`, file, note: v.note, camera: v, actual, ...seen, errors: errors.length });
      console.log(`${v.id} ${theme}: z${actual.zoom} ${actual.lat.toFixed(5)},${actual.lon.toFixed(5)} transit=${seen.transit} names=${seen.names.join(' | ')} errors=${errors.length}`);
    }
    await context.close();
  }
} finally {
  await browser.close();
}
await writeFile(here(`${out}/manifest.json`), `${JSON.stringify(manifest, null, 1)}\n`);
