// Capture verification for PR #698 (#694 cold-200 range slicing), qa/694-capture2.
// One run = one server + one browser engine: a first visit in a fresh context,
// then a return visit (second page, same context) once the service worker has
// saved the page, so the return is SW-controlled. 390x844, light, DSF 2.
// Usage: node qa/694-capture2/capture.mjs --server=A-cold200 --browser=chromium|webkit [--url=http://127.0.0.1:8794/]
// Writes <server>-<browser>-first.png / -return.png and <server>-<browser>.json beside this file.
// Timing marks are the page's own (rtd:load = sheetsready, as in qa/loadspeed-1214);
// sheetsready alone is NOT proof of drawing — pixel verdicts are read from the PNGs.
import { chromium, webkit } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromiumArgs } from '../perf/browser-args.mjs';

const args = Object.fromEntries(process.argv.slice(2).map((a) => {
  const s = a.replace(/^--/, '');
  const i = s.indexOf('=');
  return [i < 0 ? s : s.slice(0, i), i < 0 ? 'true' : s.slice(i + 1)];
}));
const SERVER = args.server || 'A-cold200';
const BROWSER = args.browser || 'chromium';
const RAW_URL = args.url || 'http://127.0.0.1:8794/';
const SITE = RAW_URL.includes('?') ? RAW_URL : RAW_URL.replace(/\/?$/, '/');
const OUT = new URL('.', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });

const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

async function setupPage(ctx) {
  const page = await ctx.newPage();
  if (args.throttle === 'fast4gcpu4' && BROWSER === 'chromium') {
    // Same profile as qa/loadspeed-1214/measure.mjs: CPU 4x, Fast 4G
    // (1.6 Mbps down / 750 Kbps up / 150 ms RTT), via CDP. Chromium only.
    try {
      const cdp = await ctx.newCDPSession(page);
      await cdp.send('Network.enable');
      await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 1.6e6 / 8, uploadThroughput: 750e3 / 8 });
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    } catch (e) { console.log('throttle setup failed:', String(e)); }
  }
  const rec = { console: [], pageErrors: [], pmtilesResponses: [], failed: [] };
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) rec.console.push(`${m.type()}: ${m.text()}`.slice(0, 300)); });
  page.on('pageerror', (e) => rec.pageErrors.push(String(e).slice(0, 300)));
  page.on('response', (r) => {
    const u = r.url();
    if (u.includes('.pmtiles')) rec.pmtilesResponses.push({ status: r.status(), url: u.split('/').pop() });
  });
  page.on('requestfailed', (r) => rec.failed.push({ url: r.url().slice(0, 200), error: r.failure()?.errorText }));
  await page.addInitScript(() => {
    window.__cap = { ready: null, idle: null };
    const mark = () => { if (window.__cap.ready == null) window.__cap.ready = performance.now(); };
    if (window.sheetsReady) mark(); else addEventListener('sheetsready', mark, { once: true });
    addEventListener('sheetsidle', () => { window.__cap.idle = performance.now(); }, { once: true });
  });
  return { page, rec };
}

async function collect(page) {
  return page.evaluate(() => {
    const r1 = (v) => (v == null || !Number.isFinite(v) ? null : Math.round(v));
    const nav = performance.getEntriesByType('navigation')[0] || {};
    const fcp = performance.getEntriesByType('paint').find((p) => p.name === 'first-contentful-paint');
    const marks = Object.fromEntries(
      performance.getEntriesByType('mark').filter((m) => m.name.startsWith('rtd:'))
        .map((m) => [m.name.slice(4), Math.round(m.startTime)]));
    return {
      nav: { responseStart: r1(nav.responseStart), domContentLoaded: r1(nav.domContentLoadedEventEnd), load: r1(nav.loadEventEnd), type: nav.type ?? null },
      fcp: fcp ? Math.round(fcp.startTime) : null,
      marks,
      readyInit: window.__cap?.ready != null ? Math.round(window.__cap.ready) : null,
      idleInit: window.__cap?.idle != null ? Math.round(window.__cap.idle) : null,
      controlled: Boolean(navigator.serviceWorker?.controller),
      swControllerScript: navigator.serviceWorker?.controller?.scriptURL ?? null,
      loadingVisible: (() => { const el = [...document.querySelectorAll('*')].find((e) => e.children.length === 0 && /Loading/.test(e.textContent || '')); return el ? el.textContent.trim() : null; })(),
      posterPresent: Boolean(document.getElementById('poster')),
      theme: document.documentElement.dataset.theme ?? null,
      screen: `${innerWidth}x${innerHeight}@${devicePixelRatio}`,
      href: location.href,
    };
  }).catch((e) => ({ error: String(e) }));
}

async function cacheInfo(page) {
  return page.evaluate(async () => {
    const out = {};
    try {
      for (const name of await caches.keys()) {
        const c = await caches.open(name);
        const keys = await c.keys();
        out[name] = {
          n: keys.length,
          hasRoot: keys.some((k) => new URL(k.url).pathname === '/'),
          pmtilesRanges: keys.filter((k) => k.url.includes('.pmtiles')).length,
          sheetPmtilesSample: keys.filter((k) => k.url.includes('sheet-')).slice(0, 3).map((k) => k.url),
        };
      }
    } catch (e) { out.error = String(e); }
    return out;
  }).catch((e) => ({ error: String(e) }));
}

async function waitForSaved(page, timeoutMs = 60000) {
  const deadline = Date.now() + timeoutMs;
  let info = null;
  while (Date.now() < deadline) {
    info = await cacheInfo(page).catch(() => null);
    const rootSaved = info && Object.values(info).some((v) => v && v.hasRoot);
    if (rootSaved) return info;
    await new Promise((r) => setTimeout(r, 500));
  }
  return info;
}

async function visit(ctx, label) {
  const { page, rec } = await setupPage(ctx);
  const wall0 = Date.now();
  let timedOut = false;
  await page.goto(SITE, { waitUntil: 'commit', timeout: 120000 }).catch((e) => { rec.gotoError = String(e).slice(0, 300); });
  try {
    await page.waitForFunction(() => window.__cap && window.__cap.ready != null, null, { timeout: 90000, polling: 100 });
  } catch { timedOut = true; }
  // Let the map settle past first render (tiles decode after sheetsready when some fail).
  await page.waitForFunction(() => window.__cap && window.__cap.idle != null, null, { timeout: 30000, polling: 100 }).catch(() => {});
  await page.waitForTimeout(1500);
  const shot = `${OUT}${SERVER}-${BROWSER}-${label}.png`;
  await page.screenshot({ path: shot }).catch(() => {});
  const t = await collect(page);
  const pm = {};
  for (const r of rec.pmtilesResponses) { const k = `${r.status}`; pm[k] = (pm[k] || 0) + 1; }
  const out = {
    label, timedOut, wallMs: Date.now() - wall0, screenshot: shot.split('/').pop(),
    ...t, readyMs: t.marks?.load ?? t.readyInit ?? null,
    pmtilesByStatusPageSide: pm, pmtilesResponses: rec.pmtilesResponses.slice(0, 60),
    consoleErrors: rec.console.slice(0, 30), pageErrors: rec.pageErrors.slice(0, 20),
    failedSample: rec.failed.slice(0, 20),
  };
  console.log(`${SERVER} ${BROWSER} ${label}: ready=${out.readyMs} wall=${out.wallMs} idle=${t.marks?.idle} ctrl=${t.controlled} pmtiles=${JSON.stringify(pm)} timedOut=${timedOut}`);
  return { page, out };
}

const glArgs = BROWSER === 'chromium' ? chromiumArgs() : [];
console.log('launch', BROWSER, JSON.stringify(glArgs));
const browser = BROWSER === 'webkit' ? await webkit.launch() : await chromium.launch({ args: glArgs });
const ctxOpts = {
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  colorScheme: 'light',
  ...(BROWSER === 'webkit' ? { userAgent: IPHONE_UA } : {}),
};
const ctx = await browser.newContext(ctxOpts);

const first = await visit(ctx, 'first');
const savedAfterFirst = await waitForSaved(first.page);
console.log('saved after first:', JSON.stringify(savedAfterFirst));
first.out.cachesAfterWait = savedAfterFirst;
await first.page.close().catch(() => {});

const ret = await visit(ctx, 'return');
ret.out.caches = await cacheInfo(ret.page).catch(() => null);
await ret.page.close().catch(() => {});
await ctx.close().catch(() => {});
await browser.close().catch(() => {});

const result = {
  server: SERVER, browser: BROWSER, url: SITE, viewport: '390x844', deviceScaleFactor: 2,
  colorScheme: 'light', userAgent: BROWSER === 'webkit' ? IPHONE_UA : '(Chromium default, isMobile)',
  glArgs, throttle: args.throttle || 'off (local unthrottled)', ranAt: new Date().toISOString(),
  first: first.out, return: ret.out,
};
writeFileSync(`${OUT}${SERVER}-${BROWSER}.json`, JSON.stringify(result, null, 1));
console.log('wrote', `${OUT}${SERVER}-${BROWSER}.json`);
