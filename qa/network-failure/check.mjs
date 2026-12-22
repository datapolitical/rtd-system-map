// Issue #1119: network failure part-way through a visit.
//
// On the live site (or --url), phone profile (390x844 Chromium, DPR 2), with
// Playwright network control, three failures are driven and then restored:
//
//   offline  the whole network goes away after the first load, then the view
//            pans and zooms z12 -> z16
//   tiles    only /tiles/ requests fail (the sheet and ground drawings), then
//            the view pans and zooms
//   feed     only /live/ fails (HTTP and WebSocket): Live is turned on, then Go
//
// After each failure the network is restored and the run watches whether the
// page recovers by itself, without a reload or a new gesture.
//
// Every step writes a capture, the page state read at that moment (loading
// pill, status words, vehicles, drawn tile states), the failed requests, and
// the console output. results.json collects the runs; REPORT.md is written by
// hand from them.
//
//   node qa/network-failure/check.mjs [--url=...] [--themes=light,dark] [--only=offline,tiles,feed]
//
// The site address defaults to RTD_SITE_URL, else the live site in the README;
// it is never written into the results or the report.

import { chromium } from '@playwright/test';
import { chromiumArgs } from '../perf/browser-args.mjs';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = Object.fromEntries(process.argv.slice(2).map((a) => {
  const s = a.replace(/^--/, ''), i = s.indexOf('=');
  return [i < 0 ? s : s.slice(0, i), i < 0 ? 'true' : s.slice(i + 1)];
}));
const SITE = (args.url || process.env.RTD_SITE_URL || 'https://map.chrisfnicholson.com/').replace(/\/?$/, '/');
const THEMES = (args.themes || 'light,dark').split(',');
const ONLY = new Set((args.only || 'offline,tiles,feed').split(','));
const SHOTS = path.join(HERE, 'shots');
const LOGS = path.join(HERE, 'logs');
mkdirSync(SHOTS, { recursive: true });
mkdirSync(LOGS, { recursive: true });

const DPR = 2;
const VIEWPORT = { width: 390, height: 844 };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const stamp = () => new Date().toISOString().slice(11, 19);

// The runs are saved as they finish, so a stopped run never loses the runs
// before it; a rerun replaces its own entry (situation + theme).
const runs = [];
function record(run) {
  runs.push(run);
  let all = [];
  try { all = JSON.parse(readFileSync(path.join(HERE, 'results.json'), 'utf8')).runs ?? []; } catch { /* first run */ }
  all = all.filter((r) => !(r.situation === run.situation && r.theme === run.theme));
  all.push(run);
  writeFileSync(path.join(HERE, 'results.json'), JSON.stringify({ ranAt: new Date().toISOString(), site: 'from --url / RTD_SITE_URL (not written)', runs: all }, null, 1));
}

// ---------------------------------------------------------------------------
// Pixels: is the map blank, and is the status line's ink on screen?

async function ink(file, box) {
  const img = await loadImage(await readFile(file));
  const x = Math.max(0, Math.round(box.x * DPR)), y = Math.max(0, Math.round(box.y * DPR));
  const w = Math.min(img.width - x, Math.round(box.width * DPR)), h = Math.min(img.height - y, Math.round(box.height * DPR));
  if (w <= 0 || h <= 0) return { share: 0, px: 0 };
  const canvas = createCanvas(w, h), ctx = canvas.getContext('2d');
  ctx.drawImage(img, x, y, w, h, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;
  const counts = new Map();
  for (let i = 0; i < w * h; i++) {
    const key = `${data[i * 4]},${data[i * 4 + 1]},${data[i * 4 + 2]}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const [bgKey] = [...counts].sort((a, b) => b[1] - a[1])[0];
  const bg = bgKey.split(',').map(Number);
  let px = 0;
  for (let i = 0; i < w * h; i++) {
    if (Math.hypot(data[i * 4] - bg[0], data[i * 4 + 1] - bg[1], data[i * 4 + 2] - bg[2]) > 40) px++;
  }
  return { share: Math.round((px / (w * h)) * 1000) / 1000, px };
}

// ---------------------------------------------------------------------------
// The page.

async function open(browser, theme, { geolocation = false, serviceWorkers = 'allow' } = {}) {
  const context = await browser.newContext({
    viewport: VIEWPORT, deviceScaleFactor: DPR, isMobile: true, hasTouch: true, colorScheme: theme, serviceWorkers,
    ...(geolocation ? { geolocation: { latitude: 39.7528, longitude: -104.9998 }, permissions: ['geolocation'] } : {}),
  });
  const page = await context.newPage();
  const consoleLines = [];
  const errors = [];
  const failed = []; // every failed request, in order; each capture takes the ones since the last
  let failStep = 'start';
  page.on('console', (m) => consoleLines.push(`${stamp()} [${failStep}] ${m.type()}: ${m.text()}`));
  page.on('pageerror', (e) => { errors.push(String(e).slice(0, 300)); consoleLines.push(`${stamp()} [${failStep}] pageerror: ${String(e).slice(0, 300)}`); });
  page.on('requestfailed', (r) => failed.push(`${r.url().split('?')[0].replace(SITE, '/')} ${r.failure()?.errorText ?? ''}`.trim()));
  const cdp = await context.newCDPSession(page);
  return { context, page, cdp, consoleLines, errors, failed, failedAt: 0, step: (label) => { failStep = label; } };
}

async function read(page) {
  return page.evaluate(() => {
    const isShown = (el) => { if (!el) return false; const r = el.getBoundingClientRect(), s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.01; };
    const q = (s) => document.querySelector(s);
    const map = window.sheetsMap;
    const tiles = {};
    try {
      for (const [source, tm] of Object.entries(map?.style?.tileManagers ?? {})) {
        const out = { loaded: 0, loading: 0, errored: 0 };
        // MapLibre 6 keeps the in-view tiles under _inViewTiles._tiles.
        const store = tm?._inViewTiles?._tiles ?? tm?._tiles ?? {};
        for (const t of Object.values(store)) {
          if (!t || t.used === false) continue;
          if (t.state === 'loaded') out.loaded++;
          else if (t.state === 'errored') out.errored++;
          else out.loading++;
        }
        if (out.loaded || out.loading || out.errored) tiles[source] = out;
      }
    } catch { /* tile managers are private; a miss is not a fault */ }
    const status = q('#live-status');
    let vehicles = null, feedAt = null;
    try { vehicles = window.sheetsLive?.go?.vehicles?.()?.length ?? null; feedAt = window.sheetsLive?.go?.feedAt?.() ?? null; } catch { /* not started */ }
    return {
      online: navigator.onLine,
      zoom: map?.getZoom?.() ?? null,
      centre: map?.getCenter?.()?.toArray?.()?.map((n) => Math.round(n * 1e4) / 1e4) ?? null,
      readyState: document.readyState,
      sheetsReady: window.sheetsReady === true,
      poster: q('#poster') ? { shown: isShown(q('#poster')), opacity: getComputedStyle(q('#poster')).opacity } : null,
      loading: q('#loading') ? { text: q('#loading').textContent.trim(), shown: isShown(q('#loading')) } : null,
      mapError: q('#map-error') ? { text: q('#map-error').textContent.trim(), shown: isShown(q('#map-error')) } : null,
      canvas: { count: document.querySelectorAll('#map canvas').length, shown: [...document.querySelectorAll('#map canvas')].filter(isShown).length },
      tiles,
      live: {
        pressed: q('#live-button')?.getAttribute('aria-pressed') ?? null,
        text: q('#live-button')?.textContent?.trim() ?? null,
        stale: q('#live-button')?.classList.contains('stale') ?? null,
        status: status?.textContent?.trim() ?? '', statusShown: isShown(status),
      },
      go: { line: q('#go-line')?.textContent?.trim() ?? '', hidden: q('#go-line')?.hidden ?? null, rows: q('#go-strip')?.querySelectorAll('button').length ?? 0 },
      vehicles, feedAt,
      now: Math.round(Date.now() / 1000),
    };
  });
}

const sumTiles = (state) => Object.values(state.tiles).reduce((a, t) => ({ loaded: a.loaded + t.loaded, loading: a.loading + t.loading, errored: a.errored + t.errored }), { loaded: 0, loading: 0, errored: 0 });

const idle = (page, ms = 4000) => page.evaluate((limit) => new Promise((resolve) => {
  const map = window.sheetsMap;
  if (!map) return resolve('no map');
  let done = false;
  const finish = (why) => { if (!done) { done = true; resolve(why); } };
  const timer = setTimeout(() => finish('timeout'), limit);
  if (!map.isMoving()) { clearTimeout(timer); return finish('still'); }
  map.once('idle', () => { clearTimeout(timer); finish('idle'); });
}), ms).catch(() => 'error');

async function capture(step, run, { shot = true } = {}) {
  const { page, theme, situation } = run;
  const state = await read(page);
  const t = sumTiles(state);
  const name = `${situation}-${theme}-${step}`;
  let file = null, drawn = null;
  if (shot) {
    file = `shots/${name}.png`;
    const ok = await page.screenshot({ path: path.join(SHOTS, `${name}.png`), timeout: 60_000, animations: 'disabled' }).then(() => true, () => false);
    if (!ok) file = null;
    // How much is inked on screen (the whole phone frame): the same view's
    // share offline against online is the objective "is it blank" reading.
    else drawn = (await ink(path.join(SHOTS, `${name}.png`), { x: 0, y: 0, ...VIEWPORT })).share;
  }
  const failedHere = run.failed.slice(run.failedAt);
  run.failedAt = run.failed.length;
  run.steps.push({ step, file, ink: drawn, state, tiles: t, failedRequests: failedHere.slice(0, 40), failedCount: failedHere.length });
  const liveStatus = state.live?.status ?? '';
  console.log(`${stamp()} ${name}: z=${state.zoom?.toFixed?.(2) ?? '-'} online=${state.online} loading=${JSON.stringify(state.loading?.text ?? null)}${state.loading?.shown ? '(shown)' : ''} canvas=${state.canvas.shown} tiles l/p/e=${t.loaded}/${t.loading}/${t.errored} failed=${failedHere.length} live="${liveStatus}" veh=${state.vehicles}`);
  return run.steps.at(-1);
}

/** One pan-and-zoom step: jump to `zoom`, panned by `pan` degrees, then settle briefly. */
async function view(page, zoom, pan = [0, 0], wait = 2500) {
  await page.evaluate(({ zoom, pan }) => {
    const map = window.sheetsMap;
    const c = map.getCenter();
    map.jumpTo({ zoom, center: [c.lng + pan[0], c.lat + pan[1]] });
  }, { zoom, pan }).catch(() => {});
  await idle(page, 3500);
  await sleep(wait);
}

async function start(run, { wait = 6000 } = {}) {
  const { page } = run;
  await page.goto(SITE, { waitUntil: 'domcontentloaded', timeout: 120_000 }).catch((e) => run.errors.push(`goto: ${String(e).slice(0, 160)}`));
  await page.waitForFunction(() => window.sheetsReady === true && window.sheetsMap, null, { timeout: 120_000 }).catch(() => {});
  await page.waitForFunction(() => !document.querySelector('#poster'), null, { timeout: 120_000 }).catch(() => {});
  await sleep(wait);
}

function finishRun(run, extra = {}) {
  const { consoleLines, errors } = run;
  const logFile = `logs/${run.situation}-${run.theme}.log`;
  writeFileSync(path.join(LOGS, `${run.situation}-${run.theme}.log`), consoleLines.join('\n') + '\n');
  const runOut = { situation: run.situation, theme: run.theme, steps: run.steps, pageErrors: errors, consoleErrors: consoleLines.filter((l) => / error:|pageerror:/.test(l)).slice(0, 30), log: logFile, ...extra };
  record(runOut);
  return runOut;
}

async function newRun(browser, situation, theme, options) {
  const env = await open(browser, theme, options);
  return { ...env, situation, theme, steps: [] };
}

// ---------------------------------------------------------------------------
// 1. Offline after the first load, then pan and zoom z12 -> z16.

async function offline(browser, theme) {
  const run = await newRun(browser, 'offline', theme);
  const { context, page } = run;
  await start(run);
  await view(page, 12, [0, 0]);
  run.step('before'); await capture('0-before', run);

  await context.setOffline(true); run.step('offline');
  // Far enough per step to leave what the opening view already saved: a tunnel
  // is where the needed range is not in the offline copy.
  for (const z of [13, 14, 15, 16]) { run.step(`z${z}`); await view(page, z, [0.04, 0.03]); await capture(`z${z}`, run); }
  run.step('z16-far'); await view(page, 16, [0.2, 0.15]); await capture('z16-far', run);

  await context.setOffline(false); run.step('restored');
  // The same view, untouched: its ink against the offline capture above is
  // what recovery on its own would restore.
  await sleep(5000); await capture('restored-same', run);
  await view(page, 16, [0.01, 0.008]); await capture('restored-pan', run);
  await view(page, 12, [-0.05, -0.03]); await capture('restored-z12', run);
  return finishRun(run);
}

// ---------------------------------------------------------------------------
// 2. Only the sheet/tile requests blocked, then restored.

async function tiles(browser, theme) {
  // No saved copy: a service worker answers tile requests from its cache
  // before the network (or the block) is reached, which would hide the case.
  const run = await newRun(browser, 'tiles', theme, { serviceWorkers: 'block' });
  const { page } = run;
  await start(run);
  await view(page, 12, [0, 0]);
  run.step('before'); await capture('0-before', run);

  await page.route('**/tiles/**', (route) => route.abort('failed'));
  run.step('blocked');
  for (const z of [13, 14, 15, 16]) { run.step(`z${z}`); await view(page, z, [0.02, 0.012]); await capture(`z${z}`, run); }

  await page.unroute('**/tiles/**');
  run.step('restored');
  await sleep(5000); await capture('restored-5s', run);
  await view(page, 16, [0.002, 0.001]); await capture('restored-pan', run);
  await view(page, 14, [-0.06, -0.04]); await capture('restored-z14', run);
  // The control for the recovery question: a reload is what a rider has to do.
  run.step('reloaded');
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 120_000 }).catch((e) => run.errors.push(`reload: ${String(e).slice(0, 120)}`));
  await page.waitForFunction(() => window.sheetsReady === true && window.sheetsMap, null, { timeout: 120_000 }).catch(() => {});
  await sleep(5000);
  await capture('reloaded', run);
  return finishRun(run);
}

// ---------------------------------------------------------------------------
// The control for the tile case: the same views, the same context, nothing blocked.

async function control(browser, theme) {
  const run = await newRun(browser, 'control', theme, { serviceWorkers: 'block' });
  const { page } = run;
  await start(run);
  await view(page, 12, [0, 0]);
  for (const z of [13, 14, 15, 16]) { run.step(`z${z}`); await view(page, z, [0.02, 0.012]); await capture(`z${z}`, run); }
  return finishRun(run);
}

// ---------------------------------------------------------------------------
// 3. Only the Live/Go feed blocked, then restored.

async function feed(browser, theme) {
  const run = await newRun(browser, 'feed', theme, { geolocation: true });
  const { context, page, cdp } = run;
  // One switch for both routes, registered before the page loads: Playwright
  // installs WebSocket routing at load time, so a route added later never sees
  // the page's socket. A WebSocket route cannot be removed once registered.
  let feedBlocked = true;
  await page.route('**/live/**', (route) => (feedBlocked ? route.abort('failed') : route.continue()));
  if (page.routeWebSocket) await page.routeWebSocket(/\/live\//, (ws) => { if (feedBlocked) ws.close(); else ws.connectToServer(); });
  await cdp.send('Network.setBlockedURLs', { urls: ['*/live/*'] }).catch(() => {});
  await start(run);
  await view(page, 12.5, [0, 0]);
  run.step('blocked');

  await page.locator('#live-button').click({ timeout: 30_000 }).catch((e) => run.errors.push(`live click: ${String(e).slice(0, 120)}`));
  await sleep(14_000);
  await capture('live-down', run);
  await page.locator('#go-button').click({ timeout: 30_000 }).catch((e) => run.errors.push(`go click: ${String(e).slice(0, 120)}`));
  await sleep(10_000);
  await capture('go-down', run);

  feedBlocked = false;
  await cdp.send('Network.setBlockedURLs', { urls: [] }).catch(() => {});
  run.step('restored');
  await sleep(10_000); await capture('restored-10s', run);
  await sleep(25_000); await capture('restored-35s', run);
  await sleep(25_000); await capture('restored-60s', run);

  // Then the feed is cut after it has answered once: the stale case, where
  // vehicles were drawn and cannot refresh. Truthfulness is whether they are
  // still presented as current.
  const after = run.steps.at(-1).state;
  if ((after.vehicles ?? 0) > 0) {
    feedBlocked = true;
    await cdp.send('Network.setBlockedURLs', { urls: ['*/live/*'] }).catch(() => {});
    run.step('cut');
    // Going offline is what closes the open socket; the feed stays blocked
    // when the network comes back, so the drawn vehicles cannot refresh.
    await context.setOffline(true);
    await sleep(15_000);
    await capture('live-cut-offline', run);
    await context.setOffline(false);
    await sleep(10_000);
    await capture('live-cut-online', run);
    await page.locator('#go-button').click({ timeout: 30_000 }).catch(() => {});
    await sleep(8_000);
    await capture('go-cut', run);
    feedBlocked = false;
    await cdp.send('Network.setBlockedURLs', { urls: [] }).catch(() => {});
    run.step('restored-again');
    await sleep(45_000);
    await capture('restored-again', run);
  }
  return finishRun(run);
}

// ---------------------------------------------------------------------------

console.log(`${stamp()} site: ${process.env.RTD_SITE_URL || args.url ? 'from RTD_SITE_URL/--url' : 'the README live site'}; themes=${THEMES}; situations=${[...ONLY].join(',')}`);
const browser = await chromium.launch({ args: chromiumArgs() });
try {
  for (const theme of THEMES) {
    if (ONLY.has('offline')) await offline(browser, theme);
    if (ONLY.has('tiles')) await tiles(browser, theme);
    if (ONLY.has('control')) await control(browser, theme);
    if (ONLY.has('feed')) await feed(browser, theme);
  }
} finally {
  await browser.close();
}
console.log(`${stamp()} done (${runs.length} runs this pass)`);
