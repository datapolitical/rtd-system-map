// Live baseline captures (2026-12-15) against https://map.chrisfnicholson.com.
// Opening view 390x844 light+dark, Sunday via the Key, and a South Platte
// River closeup at zoom 15. Follows qa/694-live/check.mjs (live URL, wait for
// sheetsReady / poster gone / tiles loaded), qa/589-measure/measure.mjs
// (chromiumArgs, browserName:'chromium' context) and qa/journeys/harness.mjs
// (transit>0 gate via qa/journeys/prototype.mjs: a blank map never counts as
// a baseline). No local server is started: the base is the live site.
// Fetches deploy-manifest.json and parses data-ranges / data-early stamp
// lengths from the live HTML, recording all of it in results.json.
// Run: node qa/live-baseline-1215/capture.mjs
import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { stubAnalytics } from '../lib/analytics.mjs';
import { chromiumArgs } from '../perf/browser-args.mjs';
import { assertTransitDrawn } from '../journeys/prototype.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const BASE = (process.env.LIVE_BASE || 'https://map.chrisfnicholson.com').replace(/\/$/, '');
const VIEWPORT = { width: 390, height: 844 };

async function fetchText(url) {
  const r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/130 Safari/537.36' } });
  if (!r.ok) throw new Error(`${url} -> HTTP ${r.status}`);
  return r.text();
}

function stampInfo(html, name) {
  const m = html.match(new RegExp(`data-${name}="([^"]*)"`));
  if (!m) return { attr: name, present: false };
  const raw = m[1];
  const decoded = raw.replaceAll('&quot;', '"').replaceAll('&amp;', '&');
  let entries = null;
  let parsed = null;
  try {
    parsed = JSON.parse(decoded);
    entries = Array.isArray(parsed) ? parsed.length : Object.keys(parsed).length;
  } catch {}
  return {
    attr: name,
    present: true,
    attrLengthChars: raw.length,
    decodedLengthChars: decoded.length,
    entryCount: entries,
    ...(name === 'early' ? { decoded } : {}),
  };
}

// South Platte River closeup point from qa/242-rivers/after/index.json
// (longest waterway segment nearest the centre; live build is the same
// lineage, and the script verifies the name actually draws there).
const RIVER = { name: 'South Platte River', lon: -104.99690651893616, lat: 39.762531613505104, zoom: 15 };

const settled = (page) => page.waitForFunction(() => {
  const m = window.sheetsMap;
  return window.sheetsReady && m && !m.isMoving() && m.isStyleLoaded() && m.areTilesLoaded();
}, null, { timeout: 120_000 });

async function transitCount(page) {
  return page.evaluate(() => {
    const map = window.sheetsMap;
    if (!map) return 0;
    const ids = map.getStyle().layers.map((l) => l.id)
      .filter((id) => /^(route-|rail-|bus-|transit-|sheet-|line-|stop-)/.test(id) && map.getLayer(id));
    return ids.length ? map.queryRenderedFeatures({ layers: ids }).length : 0;
  }).catch(() => 0);
}

async function waitTransit(page) {
  let n = await transitCount(page);
  for (let waited = 0; n === 0 && waited < 30_000; waited += 1_000) {
    await page.waitForTimeout(1_000);
    n = await transitCount(page);
  }
  return assertTransitDrawn(n);
}

async function opening(browser, theme, file) {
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
  await settled(page);
  const transit = await waitTransit(page);
  await page.waitForTimeout(1200);
  const camera = await page.evaluate(() => {
    const m = window.sheetsMap;
    const c = m.getCenter();
    return { zoom: m.getZoom(), center: [c.lng, c.lat], hash: location.hash, theme: document.documentElement.dataset.theme };
  });
  const shot = path.join(here, file);
  await page.screenshot({ path: shot });
  const rec = { capture: file, theme, url: page.url(), transitRendered: transit, camera, ms: Date.now() - t0, errors };
  await ctx.close().catch(() => {});
  console.log(`${file}: transit=${transit} zoom=${camera.zoom.toFixed(2)} centre=${camera.center.map((n) => n.toFixed(5)).join(',')} ${Date.now() - t0}ms errors=${errors.length}`);
  return { rec, page };
}

async function main() {
  await mkdir(here, { recursive: true });
  let manifest = null;
  let stamps = {};
  let manifestError = null;
  try {
    manifest = JSON.parse(await fetchText(`${BASE}/deploy-manifest.json`));
  } catch (e) { manifestError = String(e?.message ?? e); }
  try {
    const html = await fetchText(`${BASE}/`);
    stamps = {
      'data-ranges': stampInfo(html, 'ranges'),
      'data-early': stampInfo(html, 'early'),
      'data-archives': stampInfo(html, 'archives'),
      htmlLengthChars: html.length,
    };
  } catch (e) { stamps = { error: String(e?.message ?? e) }; }
  console.log(`manifest: ${JSON.stringify(manifest)}`);
  console.log(`stamps: ${JSON.stringify(stamps)}`);

  const browser = await chromium.launch({ args: chromiumArgs() });
  const results = { base: BASE, capturedAt: new Date().toISOString(), manifest, manifestError, stamps, captures: [] };
  try {
    // Opening, light then dark (fresh contexts).
    for (const theme of ['light', 'dark']) {
      const { rec } = await opening(browser, theme, `opening-${theme}.png`);
      results.captures.push(rec);
    }

    // Sunday Key view (light): open the Key, pick Sunday, leave the Key open
    // in the shot, as in qa/journeys/harness.mjs driveR1 step 1.
    {
      const ctx = await browser.newContext({
        viewport: VIEWPORT, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
        browserName: 'chromium', colorScheme: 'light', serviceWorkers: 'allow',
      });
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(String(e?.message ?? e)));
      await stubAnalytics(page);
      const t0 = Date.now();
      await page.goto(`${BASE}/?theme=light`, { waitUntil: 'domcontentloaded', timeout: 120_000 });
      await page.waitForFunction(() => window.sheetsReady && Boolean(window.sheetsMap), null, { timeout: 120_000, polling: 100 });
      await settled(page);
      const transitBefore = await waitTransit(page);
      await page.locator('#key-toggle').click();
      await page.waitForSelector('#key-times button[data-time="sunday"]', { timeout: 15_000 });
      await page.locator('#key-times button[data-time="sunday"]').click();
      await page.waitForTimeout(1500);
      await settled(page).catch(() => {});
      const transitAfter = await transitCount(page);
      assertTransitDrawn(transitAfter);
      const keyTimeNow = await page.locator('#key-time-now').innerText().catch(() => '');
      const camera = await page.evaluate(() => {
        const m = window.sheetsMap;
        const c = m.getCenter();
        return { zoom: m.getZoom(), center: [c.lng, c.lat], hash: location.hash };
      });
      await page.screenshot({ path: path.join(here, 'sunday-key-light.png') });
      const rec = {
        capture: 'sunday-key-light.png', theme: 'light', url: page.url(),
        transitRenderedBefore: transitBefore, transitRendered: transitAfter,
        keyTimeNow, camera, ms: Date.now() - t0, errors,
      };
      results.captures.push(rec);
      console.log(`sunday-key-light.png: transit=${transitAfter} key="${keyTimeNow}" errors=${errors.length}`);
      await ctx.close().catch(() => {});
    }

    // South Platte River closeup, light and dark (fresh contexts).
    for (const theme of ['light', 'dark']) {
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
      await settled(page);
      const transitAtOpening = await waitTransit(page);
      await page.evaluate(({ lon, lat, zoom }) => { window.sheetsMap.jumpTo({ center: [lon, lat], zoom }); }, RIVER);
      await settled(page).catch(() => {});
      await page.waitForTimeout(1200);
      const drawn = await page.evaluate((name) => {
        const m = window.sheetsMap;
        const res = {};
        const ids = m.getStyle().layers.filter((l) => l.type === 'symbol' && /^water-(name|lake)/.test(l.id)).map((l) => l.id);
        for (const id of ids) {
          const fs = m.queryRenderedFeatures({ layers: [id] }).filter((f) => f.properties.name === name);
          if (fs.length) res[id] = fs.length;
        }
        return res;
      }, RIVER.name).catch(() => ({}));
      const transitAtRiver = await transitCount(page);
      const camera = await page.evaluate(() => {
        const m = window.sheetsMap;
        const c = m.getCenter();
        return { zoom: m.getZoom(), center: [c.lng, c.lat], hash: location.hash };
      });
      const file = `south-platte-z15-${theme}.png`;
      await page.screenshot({ path: path.join(here, file) });
      const rec = {
        capture: file, theme, url: page.url(), target: RIVER,
        transitRenderedAtOpening: transitAtOpening, transitRenderedAtRiver: transitAtRiver,
        waterDrawn: drawn, placed: Object.keys(drawn).length > 0,
        camera, ms: Date.now() - t0, errors,
      };
      results.captures.push(rec);
      console.log(`${file}: placed=${rec.placed} drawn=${JSON.stringify(drawn)} transitAtRiver=${transitAtRiver} errors=${errors.length}`);
      await ctx.close().catch(() => {});
    }
  } finally {
    await browser.close().catch(() => {});
  }
  await writeFile(path.join(here, 'results.json'), JSON.stringify(results, null, 2) + '\n');
  console.log(`wrote ${path.join(here, 'results.json')}`);
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
