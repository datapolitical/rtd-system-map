// Repeat-visit detail probe: after first visit settles, open return visit and
// dump every resource timing + SW range-cache contents + offline check.
// Usage: node qa/perf/pmtiles-probe.mjs <url> <label> <out.json>
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';
import { chromiumArgs } from './browser-args.mjs';
const [url, label = 'x', outArg = ''] = process.argv.slice(2);
const browser = await chromium.launch({ args: chromiumArgs() });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const visit = async (kind) => {
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Network.enable');
  if (process.env.NET === '4g') await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 9e6 / 8, uploadThroughput: 3e6 / 8 });
  if (process.env.CPU) await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.CPU) });
  const reqs = [];
  cdp.on('Network.requestWillBeSent', (e) => reqs.push({ url: e.request.url, range: e.request.headers?.range || null }));
  await page.goto(url, { waitUntil: 'commit', timeout: 120000 });
  await page.waitForFunction(() => window.sheetsReady === true, null, { timeout: 90000, polling: 50 });
  await page.waitForFunction(() => window.sheetsAll === true, null, { timeout: 90000, polling: 50 }).catch(() => {});
  await page.waitForTimeout(2000);
  const detail = await page.evaluate(async () => {
    const res = performance.getEntriesByType('resource').map((e) => ({ n: e.name.replace(location.origin, ''), s: Math.round(e.startTime), q: Math.round(e.requestStart), e: Math.round(e.responseEnd), w: Math.round(e.workerStart), kb: Math.round((e.transferSize || 0) / 1024), dur: Math.round(e.duration), proto: e.nextHopProtocol, fromCache: e.transferSize === 0 }));
    let rangeKeys = [], rangeSizes = [];
    try {
      const c = await caches.open('sheets-pmtiles-ranges-v1');
      rangeKeys = (await c.keys()).map((r) => r.url);
      for (const k of rangeKeys.slice(0, 3)) { const r = await (await caches.open('sheets-pmtiles-ranges-v1').then((cc) => cc.match(k))); rangeSizes.push(r ? r.headers.get('x-archive-size') : null); }
    } catch (e) { rangeKeys = ['err:' + e.message]; }
    let tileCache = [];
    try { const c = await caches.open('sheets-tiles-v3'); tileCache = (await c.keys()).map((r) => r.url.replace(location.origin, '')); } catch {}
    return { resCount: res.length, res, rangeKeys, rangeSizes, tileCache,
      marks: Object.fromEntries(performance.getEntriesByType('mark').filter((m) => m.name.startsWith('rtd:')).map((m) => [m.name.slice(4), Math.round(m.startTime)])),
      controlled: Boolean(navigator.serviceWorker?.controller) };
  });
  await page.close();
  return { kind, ...detail, netReqs: reqs };
};
const first = await visit('first');
const ret = await visit('return');
// offline return: same context, network off via CDP on new page
let offline = null;
try {
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Network.enable'); await cdp.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await page.goto(url, { waitUntil: 'commit', timeout: 60000 });
  await page.waitForFunction(() => window.sheetsReady === true, null, { timeout: 30000, polling: 100 });
  offline = await page.evaluate(() => ({ ok: true, marks: Object.fromEntries(performance.getEntriesByType('mark').filter((m) => m.name.startsWith('rtd:')).map((m) => [m.name.slice(4), Math.round(m.startTime)])) }));
  await page.close();
} catch (e) { offline = { ok: false, err: String(e).slice(0, 300) }; }
const out = { url, label, first, ret, offline };
console.log(JSON.stringify({ label, firstLoad: first.marks?.load, retLoad: ret.marks?.load, retRangeKeys: ret.rangeKeys?.length, retTilesCache: ret.tileCache?.length, offline }));
if (outArg) writeFileSync(outArg, JSON.stringify(out, null, 1));
await browser.close();
