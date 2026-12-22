// #1173: Jefferson CO Govt-Golden at the wide view. The nightly's camera
// (z8.9, 39.8, -104.97) with the station near the left edge, and the same
// zoom with the station centred, in both themes. 390x844, Chromium, dpr 2.
// Run: node qa/1173-wide-view/capture.mjs
import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { stubAnalytics } from '../lib/analytics.mjs';
import { chromiumArgs } from '../perf/browser-args.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const BASE = (process.env.LIVE_BASE || 'http://localhost:8790').replace(/\/$/, '');
const VIEWPORT = { width: 390, height: 844 };
const STATION = [-105.201847, 39.726729];
const VIEWS = [
  { id: 'pin-8.9', center: [-104.97, 39.8], zoom: 8.9 },
  { id: 'station-centred', center: STATION, zoom: 8.9 },
];

const settled = (page) => page.waitForFunction(() => {
  const m = window.sheetsMap;
  return window.sheetsReady && m && !m.isMoving() && m.isStyleLoaded() && m.areTilesLoaded();
}, null, { timeout: 120_000 });

async function runTheme(browser, theme, results) {
  const ctx = await browser.newContext({
    viewport: VIEWPORT, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
    browserName: 'chromium', colorScheme: theme, serviceWorkers: 'allow',
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e?.message ?? e)));
  await stubAnalytics(page);
  await page.goto(`${BASE}/?theme=${theme}`, { waitUntil: 'domcontentloaded', timeout: 120_000 });
  await page.waitForFunction(() => window.sheetsReady && Boolean(window.sheetsMap), null, { timeout: 120_000, polling: 100 });
  await page.waitForFunction(() => !document.querySelector('#poster'), null, { timeout: 120_000 }).catch(() => {});
  await page.waitForFunction(() => !window.sheetsHeld, null, { timeout: 60_000 }).catch(() => {});
  for (const view of VIEWS) {
    await page.evaluate(({ center, zoom }) => { window.sheetsMap.jumpTo({ center, zoom }); }, view);
    await page.waitForFunction(() => !window.sheetsHeld, null, { timeout: 60_000 }).catch(() => {});
    await settled(page);
    await page.waitForTimeout(1200);
    const file = `${view.id}-${theme}.png`;
    await page.screenshot({ path: path.join(here, file) });
    const label = await page.evaluate(() => {
      const m = window.sheetsMap;
      const out = [];
      for (const id of ['name-0', 'name-1']) {
        if (!m.getLayer(id)) continue;
        for (const f of m.queryRenderedFeatures({ layers: [id] })) {
          if (!/Jefferson/.test(String(f.properties?.text ?? ''))) continue;
          out.push({ layer: id, text: String(f.properties.text), bx: f.properties.bx, anchor: f.properties.anchor, offset: f.properties.offset, at: m.project(f.geometry.coordinates) });
        }
      }
      return out;
    });
    results.push({ file, theme, view: view.id, camera: view, drawing: await page.evaluate(() => window.sheetsDrawing), labels: label });
    console.log(`${file}: drawing ${results.at(-1).drawing}, ${label.length} Jefferson label(s)`);
  }
  results.errors = [...(results.errors ?? []), ...errors];
  await ctx.close().catch(() => {});
}

const browser = await chromium.launch({ args: chromiumArgs() });
const results = [];
try {
  for (const theme of ['dark', 'light']) await runTheme(browser, theme, results);
} finally {
  await browser.close().catch(() => {});
}
await mkdir(here, { recursive: true });
await writeFile(path.join(here, 'results.json'), JSON.stringify({ base: BASE, viewport: VIEWPORT, views: results }, null, 2) + '\n');
