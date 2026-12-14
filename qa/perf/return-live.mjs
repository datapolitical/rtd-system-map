// Return visits with Live restored, throttled (load speed): does Live's data work
// hold the first frame back?
//   node qa/perf/return-live.mjs <site url> [pairs=5] [out.json] [shot-dir]
// Each pair uses a fresh browser context: a seed visit with Live on (unthrottled,
// waits for vehicles, lingers so the service worker saves what it fetched), then a
// measured return visit to the same #live address — 9 Mbit/s, 150 ms RTT, 4x CPU —
// in the same context, so routes.geojson and the departures files come from the
// service worker. Per return visit: first frame by pixels (CDP screencast frames
// of the map centre; the fraction of pixels changed from the loading poster
// crossing 15% — the poster's own sketch animation moves only a few percent, the
// drawn map far more), the page's rtd:load mark, map idle, blocking time between
// load and idle (long tasks over 50 ms, excess counted, as in first-visit.mjs),
// when Live's vehicles are first ready internally and when they are first drawn
// on the map (the live-vehicles source holds features), and when the
// routes/departures fetches started. Medians over the pairs. A measurement, not a check.
import { chromium } from 'playwright';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { writeFileSync, mkdirSync } from 'node:fs';
import { chromiumArgs } from './browser-args.mjs';

const [url, pairsArg = '5', out, shotDir] = process.argv.slice(2);
if (!url) throw new Error('usage: return-live.mjs <url> [pairs] [out.json] [shot-dir]');
const liveUrl = url.replace(/\/$/, '') + '/#14/39.74230/-104.99210?mode=live';
const median = (a) => { const s = a.filter((x) => x != null).sort((x, y) => x - y); return s.length ? s[Math.floor((s.length - 1) / 2)] : null; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// The map centre at DSF 2, in the screencast's half-width coordinates (maxWidth 195 of 390 CSS px).
const CLIP = { x: 55, y: 170, width: 85, height: 110 };

async function pixelsOf(png) {
  const img = await loadImage(png);
  const canvas = createCanvas(img.width, img.height);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0);
  return { data: ctx.getImageData(0, 0, img.width, img.height).data, width: img.width, height: img.height };
}
function changedFraction(a, b, aW, clip) {
  let changed = 0, n = 0;
  const x0 = Math.max(0, Math.floor(clip.x)), y0 = Math.max(0, Math.floor(clip.y));
  const x1 = Math.min(aW, x0 + Math.ceil(clip.width)), row = aW * 4;
  const h = (a.length / row) | 0, y1 = Math.min(h, y0 + Math.ceil(clip.height));
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const i = y * row + x * 4; n++;
    if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 30) changed++;
  }
  return n ? changed / n : 0;
}

const browser = await chromium.launch({ args: chromiumArgs() });
const results = [];
for (let pair = 1; pair <= Number(pairsArg); pair++) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  // Seed: Live on, unthrottled, long enough for the worker to save its files.
  const seed = await ctx.newPage();
  await seed.goto(liveUrl, { waitUntil: 'commit', timeout: 90000 });
  const seedVehiclesAt = await seed.waitForFunction(() => (window.sheetsLive?.go?.vehicles()?.length ?? 0) > 0, null, { timeout: 90000, polling: 200 })
    .then(() => seed.evaluate(() => Math.round(performance.now()))).catch(() => null);
  await seed.waitForFunction(() => window.sheetsAll === true, null, { timeout: 90000, polling: 100 }).catch(() => {});
  await seed.waitForTimeout(2500);
  await seed.close();

  // Return: same context (same service worker), throttled before navigation.
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 9e6 / 8, uploadThroughput: 3e6 / 8 });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.addInitScript(() => {
    window.__m = { lt: [] };
    new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__m.lt.push([e.startTime, e.duration]))).observe({ type: 'longtask', buffered: true });
  });
  // Screencast from before navigation: frames as the compositor presents them;
  // each is timed against the navigation's own clock (performance.timeOrigin).
  await cdp.send('Page.enable');
  await cdp.send('Page.startScreencast', { format: 'png', maxWidth: 195, maxHeight: 422, everyNthFrame: 2 });
  let navStartWall = null, baseline = null, baselineW = 0, firstFrame = null, lastFrac = 0, frameCount = 0;
  const frameChain = [];
  cdp.on('Page.screencastFrame', (e) => {
    const arrived = Date.now();
    frameChain.push((async () => {
      try {
        await cdp.send('Page.screencastFrameAck', { sessionId: e.sessionId });
        if (firstFrame != null || navStartWall == null) return;
        const frame = await pixelsOf(Buffer.from(e.data, 'base64'));
        const data = frame.data;
        frameCount++;
        if (!baseline) { baseline = data; baselineW = frame.width; return; }
        const frac = changedFraction(baseline, data, baselineW, CLIP);
        lastFrac = frac;
        if (frac > 0.15) firstFrame = Math.round(arrived - navStartWall);
      } catch { /* a frame lost to a stop: the next one says the same */ }
    })());
  });
  const t0wall = Date.now();
  await page.goto(liveUrl, { waitUntil: 'commit', timeout: 90000 });
  navStartWall = await page.evaluate(() => performance.timeOrigin).catch(() => t0wall);
  let vehiclesAt = null, vehiclesVisibleAt = null;
  const deadline = Date.now() + 90000;
  while (Date.now() < deadline) {
    const snap = await page.evaluate(async () => {
      const src = window.sheetsMap?.getSource('live-vehicles');
      let drawn = 0;
      if (src) { try { drawn = (await src.getData())?.features?.length ?? 0; } catch { drawn = 0; } }
      return {
        now: performance.now(),
        vehicles: window.sheetsLive?.go?.vehicles()?.length ?? 0,
        drawn,
      };
    }).catch(() => null);
    if (snap && vehiclesAt == null && snap.vehicles > 0) vehiclesAt = Math.round(snap.now);
    if (snap && vehiclesVisibleAt == null && snap.drawn > 0) vehiclesVisibleAt = Math.round(snap.now);
    if (firstFrame != null && vehiclesVisibleAt != null) break;
    if (firstFrame != null) { try { await cdp.send('Page.stopScreencast'); } catch {} }
    await sleep(100);
  }
  try { await cdp.send('Page.stopScreencast'); } catch {}
  await page.waitForFunction(() => window.sheetsIdleAt != null, null, { timeout: 30000, polling: 100 }).catch(() => {});
  const m = await page.evaluate(() => {
    const load = performance.getEntriesByName('rtd:load')[0]?.startTime ?? null;
    const res = performance.getEntriesByType('resource');
    const startOf = (needle) => { const e = res.find((x) => x.name.includes(needle)); return e?.startTime ?? null; };
    return {
      load: load == null ? null : Math.round(load),
      idleAt: window.sheetsIdleAt == null ? null : Math.round(window.sheetsIdleAt),
      lt: window.__m?.lt ?? [],
      routesStart: startOf('routes.geojson'),
      departuresStart: startOf('departures/index.json'),
      controlled: Boolean(navigator.serviceWorker?.controller),
      vehiclesFinal: window.sheetsLive?.go?.vehicles()?.length ?? 0,
    };
  }).catch(() => ({}));
  const inWindow = (m.lt ?? []).filter(([s]) => m.load != null && s >= m.load && (m.idleAt == null || s <= m.idleAt));
  const row = {
    pair,
    seedVehiclesAt,
    firstFramePx: firstFrame,
    rtdLoad: m.load,
    idleAt: m.idleAt,
    idleAfterLoad: m.load != null && m.idleAt != null ? m.idleAt - m.load : null,
    blockingToIdle: Math.round(inWindow.reduce((a, [, d]) => a + Math.max(0, d - 50), 0)),
    vehiclesAt,
    vehiclesVisibleAt,
    vehiclesFinal: m.vehiclesFinal,
    routesFetchStart: m.routesStart == null ? null : Math.round(m.routesStart),
    departuresFetchStart: m.departuresStart == null ? null : Math.round(m.departuresStart),
    controlled: m.controlled,
    fracAtDetect: Math.round(lastFrac * 1000) / 1000,
    frames: frameCount,
    wallMs: Date.now() - t0wall,
  };
  results.push(row);
  console.log(JSON.stringify(row));
  if (shotDir) {
    const png = await page.screenshot().catch(() => null);
    if (png) { mkdirSync(shotDir, { recursive: true }); writeFileSync(`${shotDir}/pair-${pair}.png`, png); }
  }
  await page.close();
  await ctx.close();
}
await browser.close();
const keys = ['seedVehiclesAt', 'firstFramePx', 'rtdLoad', 'idleAt', 'idleAfterLoad', 'blockingToIdle', 'vehiclesAt', 'vehiclesVisibleAt', 'routesFetchStart', 'departuresFetchStart'];
const summary = { url: liveUrl, pairs: results.length, medians: Object.fromEntries(keys.map((k) => [k, median(results.map((r) => r[k]))])), rows: results };
console.log('MEDIANS ' + JSON.stringify(summary.medians));
if (out) writeFileSync(out, JSON.stringify(summary, null, 1));
