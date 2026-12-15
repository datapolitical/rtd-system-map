// Issue #13 captures: route card (alerts), vehicle panel, stop card —
// 390x844 Chromium, light and dark, real RTD data and real live feeds.
//   PORT=8792 LIVE_PORT=8793 npm run dev & npm run dev:live, then:
//   node qa/13-alerts-vehicle/capture.mjs --before | --after
// Targets come from RTD's live Alerts feed and the site's own built data:
// an alerted route/stop when one is in effect, else a busy downtown route/stop.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { decodeFeed } from '../../live/src/gtfsrt.mjs';
import { alertsFrom, routeOf } from '../../public/js/realtime.js';
import { chromiumArgs } from '../perf/browser-args.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BASE = (process.env.CHECK_URL || `http://127.0.0.1:${process.env.PORT || 8792}`).replace(/\/$/, '');
const WHEN = process.argv.includes('--after') ? 'after' : 'before';
const downtown = { lat: 39.745, lon: -104.99 };

const directory = JSON.parse(fs.readFileSync(new URL('../../public/data/directory.json', import.meta.url), 'utf8'));
const meta = JSON.parse(fs.readFileSync(new URL('../../public/data/meta.json', import.meta.url), 'utf8'));
const stopsGeo = JSON.parse(fs.readFileSync(new URL('../../public/data/stops.geojson', import.meta.url), 'utf8'));
const known = new Set(directory.routes.map((r) => r.route));
const stopById = new Map(stopsGeo.features.map((f) => [String(f.properties.id), f]));

// What RTD says right now: pick the capture targets from the live alerts.
let liveAlerts = [];
try {
  const res = await fetch('https://open-data.rtd-denver.com/files/gtfs-rt/rtd/Alerts.pb');
  liveAlerts = alertsFrom(decodeFeed(new Uint8Array(await res.arrayBuffer())), Math.floor(Date.now() / 1000)).list;
} catch (e) { console.log('alerts feed unavailable:', e.message); }
const alertedRoute = liveAlerts.map((a) => (a.routes ?? []).map((raw) => routeOf(raw, meta.live?.routes ?? {}, (r) => known.has(r)))).flat().find(Boolean);
const routeTarget = alertedRoute ?? (known.has('15') ? '15' : directory.routes.find((r) => r.mode === 'bus')?.route);
const alertedStopIds = new Set(liveAlerts.flatMap((a) => a.stops ?? []).map(String));
// A stop a rider can open: not itself alerted (its mark's popup would take the tap),
// nearest the centre. Its card still shows any alert on a route serving it.
const stopFeature = stopsGeo.features.filter((f) => !alertedStopIds.has(String(f.properties.id))).reduce((best, f) => {
  const [lon, lat] = f.geometry.coordinates;
  const d = (lon - downtown.lon) ** 2 + (lat - downtown.lat) ** 2;
  return !best || d < best.d ? { f, d } : best;
}, null)?.f;
const alertedStopId = alertedStopIds.has(String(stopFeature?.properties.id)) ? String(stopFeature?.properties.id) : null;
console.log(JSON.stringify({ when: WHEN, alertsInEffect: liveAlerts.length, routeTarget, alertedRoute: alertedRoute ?? null, stopTarget: String(stopFeature?.properties.id), stopName: stopFeature?.properties.name, alertedStopId: alertedStopId ?? null }));

async function shoot(page, name) {
  const file = path.join(HERE, `${WHEN}-${name}.png`);
  await page.screenshot({ path: file, scale: 'css' });
  console.log('shot', file);
}

async function openLive(page, theme) {
  page.on('pageerror', (e) => console.log('pageerror:', e.message));
  await page.goto(`${BASE}/?qa=1&theme=${theme}#15/${downtown.lat}/${downtown.lon}?mode=live`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.sheetsReady && window.sheetsMap?.loaded(), null, { timeout: 120_000 }).catch(() => {});
  await page.waitForFunction(() => (window.sheetsLive?.go?.vehicles()?.length ?? 0) > 0, null, { timeout: 120_000 })
    .then(() => console.log(`live vehicles ready (${theme})`))
    .catch(() => console.log(`WARN no live vehicles yet (${theme})`));
  await page.waitForTimeout(800);
}

async function tapAt(page, lonLat, zoom) {
  await page.evaluate(([lon, lat, z]) => {
    window.sheetsMap.jumpTo({ center: [lon, lat], zoom: z });
  }, [...lonLat, zoom]);
  await page.waitForFunction(() => { const m = window.sheetsMap; return m && !m.isMoving() && m.loaded(); }, null, { timeout: 60_000 }).catch(() => {});
  // A zoom jump crosses a drawing handoff: wait until the new drawing's stop
  // and vehicle layers actually render, not just until tiles report loaded.
  await page.waitForFunction(() => {
    const m = window.sheetsMap;
    if (!m?.loaded() || m.isMoving()) return false;
    const layers = (m.getStyle()?.layers ?? []).map((l) => l.id)
      .filter((id) => /^(stop|group-stop|pick-stop|station|live-bus|live-train|live-go)/.test(id) && m.getLayer(id));
    return layers.length > 0 && m.queryRenderedFeatures({ layers }).length > 0;
  }, null, { timeout: 30_000 }).catch(() => console.log('WARN tap layers never rendered'));
  await page.waitForTimeout(600);
  const pt = await page.evaluate(([lon, lat]) => {
    const p = window.sheetsMap.project([lon, lat]);
    return { x: p.x, y: p.y };
  }, lonLat);
  console.log('tap', lonLat, 'at', pt);
  await page.mouse.click(pt.x, pt.y);
  await page.waitForTimeout(1200);
}

const browser = await chromium.launch({ args: chromiumArgs() });
try {
  for (const theme of ['light', 'dark']) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: theme, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    await openLive(page, theme);

    const onlyStop = process.env.ONLY_STOP === '1';
    // Route card (picked by the address, as a shared link opens it).
    if (!onlyStop) {
    await page.goto(`${BASE}/?qa=1&theme=${theme}#14.5/${downtown.lat}/${downtown.lon}/bus/${routeTarget}?mode=live`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.sheetsReady, null, { timeout: 120_000 }).catch(() => {});
    await page.waitForFunction(() => (window.sheetsLive?.go?.vehicles()?.length ?? 0) > 0, null, { timeout: 120_000 }).catch(() => {});
    await page.waitForSelector('#card:not([hidden])', { timeout: 60_000 }).catch(() => console.log('WARN route card never showed'));
    if (WHEN === 'after') {
      await page.waitForSelector('.card-alerts li, .route-alerts li', { timeout: 45_000 })
        .then(() => console.log('panel alerts visible'))
        .catch(() => console.log('no panel alerts (none in effect for this route/stop, or feed quiet)'));
    }
    await page.waitForTimeout(600);
    const cardText = await page.evaluate(() => document.querySelector('#card')?.innerText?.slice(0, 300));
    console.log('route card:', JSON.stringify(cardText));
    await shoot(page, `route-${theme}`);
    await page.click('#card .close').catch(() => {});
    await page.waitForTimeout(400);

    // Vehicle panel: tap a real vehicle.
    const vehicle = await page.evaluate(() => {
      const vs = window.sheetsLive?.go?.vehicles?.() ?? [];
      return vs.find((v) => v.bearing != null) ?? vs[0] ?? null;
    });
    console.log('vehicle target:', JSON.stringify(vehicle));
    if (vehicle) {
      await tapAt(page, vehicle.at, 15);
      const after = await page.evaluate(() => document.querySelector('#card')?.innerText?.slice(0, 300));
      console.log('after vehicle tap:', JSON.stringify(after));
      await shoot(page, `vehicle-${theme}`);
      await page.click('#card .close').catch(() => {});
      await page.waitForTimeout(400);
    } else {
      console.log('WARN no vehicle to tap');
    }

    // Stop card with next departures, reached as a rider reaches it: search
    // by stop number (a lettered stop's glyph sits off its survey point, so a
    // blind map tap on the coordinates is not the honest path).
    }
    await page.fill('#search', String(stopFeature.properties.id));
    await page.waitForSelector('[role="option"]', { timeout: 30_000 }).catch(() => console.log('WARN no search result'));
    await page.click('[role="option"]').catch(() => {});
    await page.waitForSelector('#card .departures:not([hidden])', { timeout: 30_000 }).catch(() => console.log('WARN departures never showed'));
    if (WHEN === 'after') {
      await page.waitForSelector('#card .card-alerts li', { timeout: 30_000 })
        .then(() => console.log('stop panel alerts visible'))
        .catch(() => console.log('no stop panel alerts'));
    }
    await page.waitForTimeout(800);
    const stopText = await page.evaluate(() => document.querySelector('#card')?.innerText?.slice(0, 400));
    console.log('stop card:', JSON.stringify(stopText));
    await shoot(page, `stop-${theme}`);
    await context.close();
  }
} finally {
  await browser.close();
}
console.log('done', WHEN);
