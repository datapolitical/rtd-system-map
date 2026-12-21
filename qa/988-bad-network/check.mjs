// Issue #988: what a rider sees on a bad network, against the LIVE site.
// Three situations, light and dark, 390x844 Chromium (phone profile):
//   1. slow3g  - a first visit on Slow 3G (400 ms RTT, 400 kbps down/up, cold cache,
//                service workers blocked), captured at 2, 5, 10 and 20 s.
//   2. offline - a return visit with the service worker: one online visit that turns
//                Live on, then the context goes offline and the same address reloads.
//   3. relay   - the live relay unreachable (/live/* blocked, WebSocket closed): Live
//                then Go, with captures of what each says.
// Usage: node qa/988-bad-network/check.mjs [--url=...] [--themes=light,dark] [--only=slow3g,offline,relay]
// The URL defaults to RTD_SITE_URL, else the repository's documented live site; it is
// never written to the results (the issue asks for no server addresses in committed files).
import { chromium } from 'playwright';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromiumArgs } from '../perf/browser-args.mjs';

const args = Object.fromEntries(process.argv.slice(2).map((a) => {
  const s = a.replace(/^--/, ''), i = s.indexOf('=');
  return [i < 0 ? s : s.slice(0, i), i < 0 ? 'true' : s.slice(i + 1)];
}));
const SITE = (args.url || process.env.RTD_SITE_URL || 'https://map.chrisfnicholson.com/').replace(/\/?$/, '/');
const THEMES = (args.themes || 'light,dark').split(',');
const ONLY = new Set((args.only || 'slow3g,offline,relay').split(','));
const OUT = new URL('.', import.meta.url).pathname;
const SHOTS = `${OUT}shots`;
mkdirSync(SHOTS, { recursive: true });

// Each finished run is written out at once (keyed situation+theme), so a stalled
// or stopped run never loses the runs before it; a rerun replaces its own entry.
const results = [];
function record(entry) {
  results.push(entry);
  let all = [];
  try { all = JSON.parse(readFileSync(`${OUT}results.json`, 'utf8')).results ?? []; } catch { /* first run */ }
  all = all.filter((r) => !(r.situation === entry.situation && r.theme === entry.theme));
  all.push(entry);
  writeFileSync(`${OUT}results.json`, JSON.stringify({ ranAt: new Date().toISOString(), results: all }, null, 1));
}

const SLOW_3G = { offline: false, latency: 400, downloadThroughput: 400e3 / 8, uploadThroughput: 400e3 / 8 };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const stamp = () => new Date().toISOString().slice(11, 19);

async function context(browser, theme, { serviceWorkers = 'allow', cacheOff = false } = {}) {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
    deviceScaleFactor: 2, serviceWorkers, colorScheme: theme,
    geolocation: { latitude: 39.7528, longitude: -104.9998 }, // Union Station, for Go
    permissions: ['geolocation'],
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Network.enable');
  if (cacheOff) await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  return { ctx, page, cdp, errors };
}

async function snap(page, errors, extra = {}) {
  const state = await page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    const shown = (el) => el && (() => { const r = el.getBoundingClientRect(), s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.01; })();
    const poster = q('#poster'), loading = q('#loading'), live = q('#live-button'), status = q('#live-status'), go = q('#go-line');
    let vehicles = null, feedAt = null, vehicleKey = null;
    try {
      const list = window.sheetsLive?.go?.vehicles?.() ?? null;
      vehicles = list?.length ?? null;
      feedAt = window.sheetsLive?.go?.feedAt?.() ?? null;
      // A digest of every vehicle's id and true position: two reads that match mean nothing moved.
      const text = (list ?? []).map((v) => `${v.id}@${v.at[0].toFixed(5)},${v.at[1].toFixed(5)}`).sort().join('|');
      let h = 2166136261;
      for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
      vehicleKey = list ? (h >>> 0).toString(16) : null;
    } catch { /* not started */ }
    // Transit actually drawn on the map: a check whose map is blank proves nothing.
    let transit = null;
    try {
      const m = window.sheetsMap;
      if (m?.getStyle) {
        const layers = m.getStyle().layers.filter((l) => l.source && /^(sheet-|routes-)/.test(String(l.source)) && m.getLayer(l.id)).map((l) => l.id);
        transit = layers.length ? m.queryRenderedFeatures({ layers }).length : 0;
      }
    } catch { /* style not ready */ }
    return {
      t: Math.round(performance.now()), readyState: document.readyState, sheetsReady: window.sheetsReady === true,
      theme: document.documentElement.dataset.theme ?? null, hash: location.hash ? 'set' : '',
      poster: poster ? { className: poster.className, shown: shown(poster), opacity: getComputedStyle(poster).opacity } : null,
      loading: loading ? { text: loading.textContent.trim(), shown: shown(loading) } : null,
      mapCanvas: (() => { const all = [...document.querySelectorAll('#map canvas')]; return { count: all.length, shown: all.filter(shown).length }; })(),
      live: {
        text: live?.textContent?.trim() ?? null, pressed: live?.getAttribute('aria-pressed') ?? null,
        stale: live?.classList.contains('stale') ?? null, pulsing: live?.classList.contains('pulsing') ?? null,
        busy: live?.getAttribute('aria-busy') ?? null,
        status: status?.textContent?.trim() ?? '', statusShown: shown(status),
      },
      go: {
        line: go?.textContent?.trim() ?? '', lineHidden: go?.hidden ?? null, lineSr: go?.classList?.contains('sr') ?? null,
        stripHidden: q('#go-strip')?.hidden ?? null, rows: q('#go-strip')?.querySelectorAll('button').length ?? 0,
        // The Go markers' own opacity: below 1 the frozen vehicles are shown as not current.
        opacity: (() => { try { const m = window.sheetsMap; return { pill: m?.getPaintProperty('live-go-pill', 'icon-opacity') ?? null, tip: m?.getPaintProperty('live-go-tip', 'icon-opacity') ?? null }; } catch { return null; } })(),
        vehicleKey,
      },
      vehicles, feedAt, transit,
    };
  }).catch((e) => ({ error: String(e).slice(0, 300) }));
  return { ...state, ...extra, pageErrors: errors.slice(-5) };
}

async function shot(page, name) {
  const file = `shots/${name}.png`;
  await page.screenshot({ path: `${OUT}${file}` }).catch(() => {});
  return file;
}

// 1. Slow 3G first visit --------------------------------------------------------
async function slow3g(browser, theme, results) {
  const { ctx, page, cdp, errors } = await context(browser, theme, { serviceWorkers: 'block', cacheOff: true });
  await cdp.send('Network.emulateNetworkConditions', SLOW_3G);
  const net = { started: 0, finished: 0, failed: 0, bytes: 0 };
  cdp.on('Network.requestWillBeSent', () => net.started++);
  cdp.on('Network.loadingFinished', (e) => { net.finished++; net.bytes += e.encodedDataLength || 0; });
  cdp.on('Network.loadingFailed', () => net.failed++);
  const t0 = Date.now();
  await page.goto(SITE, { waitUntil: 'commit', timeout: 120000 }).catch((e) => errors.push(`goto: ${String(e).slice(0, 120)}`));
  const steps = [];
  for (const at of [2, 5, 10, 20]) {
    const wait = at * 1000 - (Date.now() - t0);
    if (wait > 0) await sleep(wait);
    const elapsed = Math.round((Date.now() - t0) / 100) / 10;
    const file = await shot(page, `slow3g-${theme}-${at}s`);
    steps.push(await snap(page, errors, { at, elapsed, shot: file, net: { ...net } }));
    console.log(`${stamp()} slow3g ${theme} ${at}s: ready=${steps.at(-1).readyState} poster=${steps.at(-1).poster?.className ?? '-'} loading=${JSON.stringify(steps.at(-1).loading?.text ?? '')} canvas=${steps.at(-1).mapCanvas?.shown ?? 0} req=${net.finished}/${net.started} kb=${Math.round(net.bytes / 1024)}`);
  }
  record({ situation: 'slow3g', theme, steps });
  await ctx.close();
}

// 2. Offline return visit -------------------------------------------------------
async function cacheInfo(page) {
  return page.evaluate(async () => {
    const out = {};
    for (const name of await caches.keys()) {
      const keys = await (await caches.open(name)).keys();
      out[name] = { n: keys.length, hasRoot: keys.some((k) => new URL(k.url).pathname === '/') };
    }
    return out;
  }).catch(() => ({}));
}

async function offline(browser, theme, results) {
  const { ctx, page, errors } = await context(browser, theme);
  await page.goto(SITE, { waitUntil: 'commit', timeout: 120000 }).catch((e) => errors.push(`first: ${String(e).slice(0, 120)}`));
  await page.waitForFunction(() => window.sheetsReady === true, null, { timeout: 120000 }).catch(() => {});
  await page.waitForFunction(() => navigator.serviceWorker?.controller != null, null, { timeout: 60000 }).catch(() => {});
  for (let i = 0; i < 120 && !Object.values(await cacheInfo(page)).some((v) => v.hasRoot); i++) await sleep(500);
  const cachesBefore = await cacheInfo(page);
  await page.waitForTimeout(6000); // let the opening view's tiles finish saving
  await page.locator('#live-button').click({ timeout: 30000 }).catch((e) => errors.push(`live click: ${String(e).slice(0, 120)}`));
  await page.waitForTimeout(12000); // Live on: vehicles drawn, mode=live in the address
  const before = await snap(page, errors, { shot: await shot(page, `offline-${theme}-0-online-live`), caches: cachesBefore });
  console.log(`${stamp()} offline ${theme} online: live="${before.live.status}" vehicles=${before.vehicles} caches=${Object.keys(cachesBefore).length}`);

  await ctx.setOffline(true);
  const t0 = Date.now();
  await page.reload({ waitUntil: 'commit', timeout: 120000 }).catch((e) => errors.push(`reload: ${String(e).slice(0, 120)}`));
  const steps = [];
  for (const at of [5, 15]) {
    const wait = at * 1000 - (Date.now() - t0);
    if (wait > 0) await sleep(wait);
    const file = await shot(page, `offline-${theme}-${at}s`);
    steps.push(await snap(page, errors, { at, shot: file }));
    console.log(`${stamp()} offline ${theme} ${at}s: ready=${steps.at(-1).readyState} sheets=${steps.at(-1).sheetsReady} poster=${steps.at(-1).poster?.className ?? '-'} canvas=${steps.at(-1).mapCanvas?.shown ?? 0} live="${steps.at(-1).live.status}" vehicles=${steps.at(-1).vehicles}`);
  }
  record({ situation: 'offline', theme, before, steps });
  await ctx.close();
}

// 3b. The relay drops after the first snapshot ----------------------------------
// The first connection reaches the relay; once one snapshot has arrived it is cut, and
// every reconnect after that is closed at once, the way a relay that stays down answers.
// This is the stale case: vehicles were drawn once and cannot refresh.
async function relaydrop(browser, theme, results) {
  const { ctx, page, errors } = await context(browser, theme);
  let n = 0;
  await page.routeWebSocket(/\/live\//, (ws) => {
    if (n++ > 0) { ws.close(); return; }
    ws.connectToServer();
    const started = Date.now();
    const cutWhenSeen = async () => {
      let at = 0;
      try { at = await page.evaluate(() => window.sheetsLive?.go?.feedAt?.() ?? 0); } catch { /* still navigating */ }
      if (at > 0 || Date.now() - started > 30000) { try { ws.close(); } catch { /* gone */ } return; }
      setTimeout(cutWhenSeen, 500);
    };
    cutWhenSeen();
  });
  await page.goto(SITE, { waitUntil: 'commit', timeout: 120000 }).catch((e) => errors.push(`goto: ${String(e).slice(0, 120)}`));
  await page.waitForFunction(() => window.sheetsReady === true, null, { timeout: 120000 }).catch(() => {});
  const steps = [];
  await page.locator('#live-button').click({ timeout: 30000 }).catch((e) => errors.push(`live click: ${String(e).slice(0, 120)}`));
  // One snapshot must have been drawn before the connection is cut: wait for the vehicles it carries.
  await page.waitForFunction(() => (window.sheetsLive?.go?.vehicles?.().length ?? 0) > 0, null, { timeout: 60000 }).catch((e) => errors.push(`no snapshot: ${String(e).slice(0, 120)}`));
  await page.waitForTimeout(18000);
  steps.push(await snap(page, errors, { mode: 'live', shot: await shot(page, `relaydrop-${theme}-live`) }));
  console.log(`${stamp()} relaydrop ${theme} live: status="${steps.at(-1).live.status}" stale=${steps.at(-1).live.stale} vehicles=${steps.at(-1).vehicles} feedAt=${steps.at(-1).feedAt}`);
  await page.locator('#go-button').click({ timeout: 30000 }).catch((e) => errors.push(`go click: ${String(e).slice(0, 120)}`));
  await page.waitForTimeout(10000);
  steps.push(await snap(page, errors, { mode: 'go', shot: await shot(page, `relaydrop-${theme}-go`) }));
  await page.waitForTimeout(6000);
  steps.push(await snap(page, errors, { mode: 'go-later', shot: await shot(page, `relaydrop-${theme}-go-later`) }));
  const [liveStep, goStep, goLater] = steps;
  const claimsCount = /(\d+|nothing) heading this way/;
  const pass = {
    snapshotKept: (goStep.vehicles ?? 0) > 0 && goStep.feedAt > 0,
    noLiveCount: !claimsCount.test(goStep.go.line),
    saysLastPositions: /last live positions/.test(goStep.go.line),
    warningVisible: goStep.go.lineSr === false && goStep.go.lineHidden === false,
    markersFaded: goStep.go.opacity?.pill != null && Number(goStep.go.opacity.pill) < 1,
    stayedInPlace: goStep.go.vehicleKey != null && goStep.go.vehicleKey === goLater.go.vehicleKey,
    transitDrawn: (goStep.transit ?? 0) > 0,
  };
  const verdict = Object.values(pass).every(Boolean) ? 'PASS' : 'FAIL';
  console.log(`${stamp()} relaydrop ${theme} go: line="${goStep.go.line}" rows=${goStep.go.rows} vehicles=${goStep.vehicles} feedAt=${goStep.feedAt} opacity=${JSON.stringify(goStep.go.opacity)} sr=${goStep.go.lineSr} moved=${!pass.stayedInPlace} transit=${goStep.transit} -> ${verdict} ${JSON.stringify(pass)}`);
  record({ situation: 'relaydrop', theme, steps, verdict, pass });
  await ctx.close();
}

// 3. Live relay unreachable -----------------------------------------------------
async function relay(browser, theme, results) {
  const { ctx, page, cdp, errors } = await context(browser, theme);
  await cdp.send('Network.setBlockedURLs', { urls: ['*/live/*'] });
  await page.route('**/live/**', (route) => route.abort('failed'));
  if (page.routeWebSocket) await page.routeWebSocket(/\/live\//, (ws) => ws.close());
  await page.goto(SITE, { waitUntil: 'commit', timeout: 120000 }).catch((e) => errors.push(`goto: ${String(e).slice(0, 120)}`));
  await page.waitForFunction(() => window.sheetsReady === true, null, { timeout: 120000 }).catch(() => {});
  const steps = [];
  await page.locator('#live-button').click({ timeout: 30000 }).catch((e) => errors.push(`live click: ${String(e).slice(0, 120)}`));
  await page.waitForTimeout(12000);
  steps.push(await snap(page, errors, { mode: 'live', shot: await shot(page, `relay-${theme}-live`) }));
  console.log(`${stamp()} relay ${theme} live: status="${steps.at(-1).live.status}" stale=${steps.at(-1).live.stale} vehicles=${steps.at(-1).vehicles}`);
  await page.locator('#go-button').click({ timeout: 30000 }).catch((e) => errors.push(`go click: ${String(e).slice(0, 120)}`));
  await page.waitForTimeout(12000);
  steps.push(await snap(page, errors, { mode: 'go', shot: await shot(page, `relay-${theme}-go`) }));
  const goStep = steps.at(-1);
  const pass = {
    noSnapshot: goStep.vehicles === 0 && goStep.feedAt == null,
    saysUnavailable: /unavailable/.test(goStep.go.line) && !/heading this way/.test(goStep.go.line),
    warningVisible: goStep.go.lineSr === false && goStep.go.lineHidden === false,
    markersFaded: goStep.go.opacity?.pill != null && Number(goStep.go.opacity.pill) < 1,
    transitDrawn: (goStep.transit ?? 0) > 0,
  };
  const verdict = Object.values(pass).every(Boolean) ? 'PASS' : 'FAIL';
  console.log(`${stamp()} relay ${theme} go: line="${goStep.go.line}" rows=${goStep.go.rows} vehicles=${goStep.vehicles} opacity=${JSON.stringify(goStep.go.opacity)} sr=${goStep.go.lineSr} transit=${goStep.transit} -> ${verdict} ${JSON.stringify(pass)}`);
  record({ situation: 'relay', theme, steps, verdict, pass });
  await ctx.close();
}

console.log(`${stamp()} site: ${process.env.RTD_SITE_URL ? 'RTD_SITE_URL' : 'the documented live site'}; themes=${THEMES}; situations=${[...ONLY].join(',')}`);
const browser = await chromium.launch({ args: chromiumArgs() });
for (const theme of THEMES) {
  if (ONLY.has('slow3g')) await slow3g(browser, theme, results);
  if (ONLY.has('offline')) await offline(browser, theme, results);
  if (ONLY.has('relay')) await relay(browser, theme, results);
  if (ONLY.has('relaydrop')) await relaydrop(browser, theme, results);
}
await browser.close();
console.log(`${stamp()} done (${results.length} runs this pass)`);
