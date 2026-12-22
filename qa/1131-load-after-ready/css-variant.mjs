// Which way of loading maplibre-gl.css produces one network request, not two?
// Loads the dev server's page for a couple of seconds and prints every request
// whose URL ends in maplibre-gl.css, with its transfer size. The serving copy of
// index.html is edited between runs by the caller; this only reads it.
import { chromium } from 'playwright';
import { chromiumArgs } from '../perf/browser-args.mjs';

const URL_ = process.argv[2] ?? 'http://127.0.0.1:8788/';
const browser = await chromium.launch({ args: chromiumArgs() });
const ctx = await browser.newContext({
  viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block', colorScheme: 'light',
  userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
});
const page = await ctx.newPage();
const cdp = await ctx.newCDPSession(page);
await cdp.send('Network.enable');
await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 170, downloadThroughput: 9e6 / 8, uploadThroughput: 3e6 / 8 });
await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
const rows = new Map();
const base = { t: null };
cdp.on('Network.requestWillBeSent', (e) => { base.t ??= e.timestamp; if (!rows.has(e.requestId)) rows.set(e.requestId, { url: e.request.url, t: e.timestamp, status: null, bytes: 0, served: false }); });
cdp.on('Network.requestServedFromCache', (e) => { const r = rows.get(e.requestId); if (r) r.served = true; });
cdp.on('Network.responseReceived', (e) => { const r = rows.get(e.requestId); if (r) { r.status = e.response.status; r.fromCache = !!e.response.fromDiskCache; } });
cdp.on('Network.loadingFinished', (e) => { const r = rows.get(e.requestId); if (r) r.bytes = e.encodedDataLength; });
await page.goto(URL_, { waitUntil: 'commit' });
await page.waitForFunction(() => window.sheetsReady, null, { timeout: 60000 }).catch(() => {});
await page.waitForTimeout(800);
for (const r of rows.values()) if (/maplibre-gl\.css/.test(r.url)) console.log(`${r.url.replace(/^https?:\/\/[^/]+/, '')} s ${Math.round((r.t - base.t) * 1000)} status ${r.status} ${Math.round(r.bytes / 102.4) / 10} KB${r.fromCache ? ' (disk cache)' : ''}${r.served ? ' (memory cache)' : ''}`);
await browser.close();
