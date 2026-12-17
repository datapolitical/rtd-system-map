// Live wide-zoom captures (2026-12-17, #847): the opening centre at z10 and
// z8.75, light and dark, 390x844. Adapted from qa/live-baseline-1215/capture.mjs
// (live URL, wait for sheetsReady / poster gone / tiles loaded) with the
// transit>0 gate of qa/journeys/prototype.mjs: a blank map never counts.
// Also records which of the five place names (#847) the place layers draw.
// Run: node qa/wide-names-1217/capture.mjs
import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { stubAnalytics } from '../lib/analytics.mjs';
import { chromiumArgs } from '../perf/browser-args.mjs';
import { assertTransitDrawn, TRANSIT_LAYER_PREFIXES } from '../journeys/prototype.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const BASE = (process.env.LIVE_BASE || 'https://map.chrisfnicholson.com').replace(/\/$/, '');
const VIEWPORT = { width: 390, height: 844 };
const ZOOMS = [10, 8.75];
const PLACES = ['Boulder', 'Arvada', 'Englewood', 'Northglenn', 'Sheridan'];

const settled = (page) => page.waitForFunction(() => {
  const m = window.sheetsMap;
  return window.sheetsReady && m && !m.isMoving() && m.isStyleLoaded() && m.areTilesLoaded();
}, null, { timeout: 120_000 });

const waitHeld = (page) => page.waitForFunction(() => !window.sheetsHeld, null, { timeout: 60_000 }).catch(() => {});

async function transitCount(page) {
  return page.evaluate((prefixes) => {
    const map = window.sheetsMap;
    if (!map) return 0;
    const ids = map.getStyle().layers.map((l) => l.id)
      .filter((id) => prefixes.some((pre) => id.startsWith(pre)) && map.getLayer(id));
    return ids.length ? map.queryRenderedFeatures({ layers: ids }).length : 0;
  }, TRANSIT_LAYER_PREFIXES).catch(() => 0);
}

async function waitTransit(page) {
  let n = await transitCount(page);
  for (let waited = 0; n === 0 && waited < 30_000; waited += 1_000) {
    await page.waitForTimeout(1_000);
    n = await transitCount(page);
  }
  return assertTransitDrawn(n);
}

async function placeNames(page) {
  return page.evaluate(() => {
    const m = window.sheetsMap;
    const ids = m.getStyle().layers.map((l) => l.id).filter((id) => /^place-/.test(id) && m.getLayer(id));
    const names = new Set();
    for (const id of ids) {
      try { for (const f of m.queryRenderedFeatures({ layers: [id] })) if (f.properties?.name) names.add(String(f.properties.name)); } catch {}
    }
    return [...names].sort();
  }).catch(() => []);
}

async function runTheme(browser, theme) {
  const ctx = await browser.newContext({
    viewport: VIEWPORT, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
    browserName: 'chromium', colorScheme: theme, serviceWorkers: 'allow',
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e?.message ?? e)));
  await stubAnalytics(page);
  const t0 = Date.now();
  await page.goto(`${BASE}/?theme=${theme}`, { waitUntil: 'domcontentloaded', timeout: 120_000 });
  await page.waitForFunction(() => window.sheetsReady && Boolean(window.sheetsMap), null, { timeout: 120_000, polling: 100 });
  await page.waitForFunction(() => !document.querySelector('#poster'), null, { timeout: 120_000, polling: 100 }).catch(() => {});
  await waitHeld(page);
  await settled(page);
  const transitAtOpening = await waitTransit(page);
  const opening = await page.evaluate(() => {
    const m = window.sheetsMap, c = m.getCenter();
    return { zoom: m.getZoom(), center: [c.lng, c.lat], hash: location.hash };
  });
  const captures = [];
  for (const zoom of ZOOMS) {
    await page.evaluate(({ center, zoom }) => { window.sheetsMap.jumpTo({ center, zoom }); }, { center: opening.center, zoom });
    await waitHeld(page);
    await settled(page);
    await page.waitForTimeout(1200);
    const transit = await transitCount(page);
    assertTransitDrawn(transit);
    const names = await placeNames(page);
    const camera = await page.evaluate(() => {
      const m = window.sheetsMap, c = m.getCenter();
      return { zoom: m.getZoom(), center: [c.lng, c.lat], hash: location.hash, theme: document.documentElement.dataset.theme };
    });
    const file = `z${String(zoom).replace('.', '_')}-${theme}.png`;
    await page.screenshot({ path: path.join(here, file) });
    const placesDrawn = PLACES.filter((p) => names.includes(p));
    captures.push({ capture: file, theme, zoom, transitRendered: transit, camera, placesDrawn, placesMissing: PLACES.filter((p) => !names.includes(p)), placeNamesRendered: names.length, placeNames: names });
    console.log(`${file}: transit=${transit} zoom=${camera.zoom.toFixed(2)} centre=${camera.center.map((n) => n.toFixed(5)).join(',')} places=${placesDrawn.join('|') || '-'} of ${names.length}`);
  }
  const rec = { theme, url: `${BASE}/?theme=${theme}`, opening, transitAtOpening, ms: Date.now() - t0, errors, captures };
  await ctx.close().catch(() => {});
  return rec;
}

async function main() {
  await mkdir(here, { recursive: true });
  let manifest = null, manifestError = null;
  try {
    const r = await fetch(`${BASE}/deploy-manifest.json`);
    if (!r.ok) throw new Error(`deploy-manifest.json -> HTTP ${r.status}`);
    manifest = await r.json();
  } catch (e) { manifestError = String(e?.message ?? e); }
  console.log(`manifest: ${JSON.stringify(manifest)}`);

  const browser = await chromium.launch({ args: chromiumArgs() });
  const results = { base: BASE, capturedAt: new Date().toISOString(), viewport: VIEWPORT, zooms: ZOOMS, manifest, manifestError, themes: [] };
  try {
    for (const theme of ['light', 'dark']) results.themes.push(await runTheme(browser, theme));
  } finally {
    await browser.close().catch(() => {});
  }
  await writeFile(path.join(here, 'results.json'), JSON.stringify(results, null, 2) + '\n');
  console.log(`wrote ${path.join(here, 'results.json')}`);
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
