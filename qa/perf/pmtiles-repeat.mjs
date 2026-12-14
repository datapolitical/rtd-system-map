// First vs repeat visit measurement for #297 (PR #312 PMTiles).
// Usage: node qa/perf/pmtiles-repeat.mjs <url> <label> <pairs> <out.json> [lingerMs]
// Method mirrors qa/perf/return-pairs.mjs (#417): fresh context per pair, 390x844,
// first visit (wait sheetsReady + sheetsAll + linger), then return visit in same
// context (service worker + Cache Storage live). rtd:load mark is the yardstick
// (same as load-speed-measure.mjs / return-pairs.mjs). ALSO records per-visit
// network/resource counts broken down by type, SW cache sizes, and SW timing,
// so a slower repeat can be attributed (ranges re-fetched? header refetch?).
// Unthrottled local server by default; set NET=4g for 9Mbps/150ms/4xCPU, CPU=4 etc.
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromiumArgs } from './browser-args.mjs';

const [url, label = 'x', pairsArg = '5', outArg = '', lingerArg] = process.argv.slice(2);
if (!url) { console.error('usage: pmtiles-repeat.mjs <url> <label> [pairs] [out.json] [lingerMs]'); process.exit(2); }
const pairs = Number(pairsArg || 5);
const linger = Number(lingerArg || process.env.LINGER || 2000);
const median = (a) => { const s = a.filter((x) => x != null).sort((x, y) => x - y); return s.length ? s[Math.floor((s.length - 1) / 2)] : null; };
const p90 = (a) => { const s = a.filter((x) => x != null).sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.ceil(0.9 * s.length) - 1)] : null; };

const browser = await chromium.launch({ args: chromiumArgs() });
const results = [];
for (let i = 1; i <= pairs; i++) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: 'light' });
  const visit = async (kind) => {
    const page = await ctx.newPage();
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Network.enable');
    if (process.env.NET === '4g') await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 9e6 / 8, uploadThroughput: 3e6 / 8 });
    if (process.env.CPU) await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.CPU) });
    const reqs = [];
    cdp.on('Network.requestWillBeSent', (e) => reqs.push({ url: e.request.url, range: e.request.headers?.range || e.request.headers?.Range || null, t: e.timestamp }));
    // also capture response served-from-cache via extra info (best effort)
    let fromCache = 0, fromSW = 0;
    cdp.on('Network.responseReceivedExtraInfo', (e) => {});
    cdp.on('Network.loadingFinished', (e) => { if (e.encodedDataLength === 0) fromCache++; });
    const t0 = Date.now();
    await page.goto(url, { waitUntil: 'commit', timeout: 120000 });
    await page.waitForFunction(() => window.sheetsReady === true, null, { timeout: 90000, polling: 50 });
    await page.waitForFunction(() => window.sheetsAll === true, null, { timeout: 90000, polling: 50 }).catch(() => {});
    await page.waitForTimeout(linger);
    const info = await page.evaluate(async () => {
      const marks = Object.fromEntries(performance.getEntriesByType('mark').filter((m) => m.name.startsWith('rtd:')).map((m) => [m.name.slice(4), Math.round(m.startTime)]));
      const res = performance.getEntriesByType('resource');
      const bucket = (pred) => res.filter(pred).length;
      const bytes = (pred) => res.filter(pred).reduce((a, e) => a + (e.transferSize || 0), 0);
      const tileRes = res.filter((e) => /\/tiles\//.test(e.name));
      const pmRes = res.filter((e) => /\.pmtiles/.test(e.name));
      const loRes = res.filter((e) => /\/tiles\/[^/]+\/\d+\//.test(e.name));
      let sw = null, cacheInfo = {};
      try { sw = await (await (await caches.open('sheets-state')).match(location.origin + '/__sheets-timing'))?.json(); } catch {}
      try {
        for (const n of await caches.keys()) {
          if (n.startsWith('sheets-')) cacheInfo[n] = (await (await caches.open(n)).keys()).length;
        }
      } catch {}
      const workerStart = Math.round(performance.getEntriesByType('navigation')[0]?.workerStart || 0);
      return {
        marks, readyMs: Math.round(performance.now()),
        controlled: Boolean(navigator.serviceWorker?.controller),
        workerStart, navTransfer: performance.getEntriesByType('navigation')[0]?.transferSize ?? null,
        resources: res.length,
        tileReq: tileRes.length, tileBytes: bytes((e) => /\/tiles\//.test(e.name)),
        pmReq: pmRes.length, pmBytes: bytes((e) => /\.pmtiles/.test(e.name)),
        looseReq: loRes.length, looseBytes: bytes((e) => /\/tiles\/[^/]+\/\d+\//.test(e.name)),
        sw, cacheInfo,
        // slowest late resources (tiles finishing after load mark)
        slow: res.filter((e) => e.responseEnd > (performance.getEntriesByName('rtd:load')[0]?.startTime ?? 0) * 0.5 && e.startTime < (performance.getEntriesByName('rtd:load')[0]?.startTime ?? 0) + 50)
          .map((e) => ({ n: e.name.replace(location.origin, '').slice(0, 80), s: Math.round(e.startTime), e: Math.round(e.responseEnd), w: Math.round(e.workerStart), kb: Math.round((e.transferSize || 0) / 1024) })).sort((a, b) => b.e - a.e).slice(0, 10),
      };
    }).catch((e) => ({ error: String(e) }));
    const wallMs = Date.now() - t0;
    const reqSummary = {
      total: reqs.length,
      pmtilesWithRange: reqs.filter((r) => /\.pmtiles/.test(r.url) && !r.range ? false : (/\.pmtiles/.test(r.url))).length,
      pmtiles: reqs.filter((r) => /\.pmtiles/.test(r.url)).length,
      pmtilesRangeHdr: reqs.filter((r) => /\.pmtiles/.test(r.url) && r.range).length,
      loose: reqs.filter((r) => /\/tiles\/[^/]+\/\d+\/\d+\//.test(r.url)).length,
      sample: reqs.slice(0, 40).map((r) => ({ u: r.url.replace(/^https?:\/\/[^/]+/, ''), range: r.range })),
    };
    await page.close();
    return { kind, wallMs, ...info, reqSummary, cdpFromCacheZeroByte: fromCache };
  };
  const first = await visit('first');
  const ret = await visit('return');
  console.log(JSON.stringify({ pair: i, label, firstLoad: first.marks?.load, retLoad: ret.marks?.load, firstPm: first.pmReq, retPm: ret.pmReq, retLoose: ret.looseReq, retTileReq: ret.tileReq }));
  results.push({ pair: i, first, ret });
  await ctx.close();
}
await browser.close();
const s = (sel) => results.map(sel);
const summary = {
  url, label, pairs, linger, net: process.env.NET || 'open', cpu: process.env.CPU || '1',
  method: 'return-pairs.mjs style: fresh context/pair, first visit in pair then return visit same context; rtd:load mark; 390x844',
  firstLoadMs: s((p) => p.first.marks?.load), returnLoadMs: s((p) => p.ret.marks?.load),
  medianFirstLoadMs: median(s((p) => p.first.marks?.load)), p90FirstLoadMs: p90(s((p) => p.first.marks?.load)),
  medianReturnLoadMs: median(s((p) => p.ret.marks?.load)), p90ReturnLoadMs: p90(s((p) => p.ret.marks?.load)),
  firstPmReq: s((p) => p.first.pmReq), returnPmReq: s((p) => p.ret.pmReq),
  firstLooseReq: s((p) => p.first.looseReq), returnLooseReq: s((p) => p.ret.looseReq),
  firstTileReq: s((p) => p.first.tileReq), returnTileReq: s((p) => p.ret.tileReq),
  returnControlled: results.filter((p) => p.ret.controlled).length + '/' + results.length,
  results,
};
console.log('SUMMARY ' + JSON.stringify({ label, medianFirst: summary.medianFirstLoadMs, p90First: summary.p90FirstLoadMs, medianReturn: summary.medianReturnLoadMs, p90Return: summary.p90ReturnLoadMs, firstLoad: summary.firstLoadMs, returnLoad: summary.returnLoadMs }));
if (outArg) { const { dirname } = await import('node:path'); mkdirSync(dirname(outArg), { recursive: true }); writeFileSync(outArg, JSON.stringify(summary, null, 1)); }
