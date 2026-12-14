// Zoomed repeat probe for #297: first visit at opening, then return visits at
// deeper zooms via hash (map drawn there), measuring rtd:load per zoom.
// Usage: node qa/perf/pmtiles-zoom-probe.mjs <baseUrl> <label> <out.json>
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';
import { chromiumArgs } from './browser-args.mjs';
const [base, label = 'x', outArg = ''] = process.argv.slice(2);
if (!base) { console.error('usage: pmtiles-zoom-probe.mjs <base> <label> <out>'); process.exit(2); }
const browser = await chromium.launch({ args: chromiumArgs() });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
// downtown Denver
const views = [
  { name: 'opening', hash: '' },
  { name: 'z12', hash: '#12/39.747/ -104.98'.replace(' ', '') },
  { name: 'z14', hash: '#14/39.747/-104.98' },
  { name: 'z16', hash: '#16/39.747/-104.98' },
];
async function visit(url, kind) {
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Network.enable');
  if (process.env.NET === '4g') await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 9e6 / 8, uploadThroughput: 3e6 / 8 });
  if (process.env.CPU) await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.CPU) });
  const reqs = [];
  cdp.on('Network.requestWillBeSent', (e) => reqs.push({ url: e.request.url.replace(/^https?:\/\/[^/]+/, ''), range: e.request.headers?.range || null }));
  await page.goto(url, { waitUntil: 'commit', timeout: 120000 });
  await page.waitForFunction(() => window.sheetsReady === true, null, { timeout: 90000, polling: 50 });
  await page.waitForFunction(() => window.sheetsAll === true, null, { timeout: 90000, polling: 50 }).catch(() => {});
  await page.waitForTimeout(1500);
  const info = await page.evaluate(async () => {
    const marks = Object.fromEntries(performance.getEntriesByType('mark').filter((m) => m.name.startsWith('rtd:')).map((m) => [m.name.slice(4), Math.round(m.startTime)]));
    const res = performance.getEntriesByType('resource');
    let rangeN = 0, tileN = 0;
    try { rangeN = (await (await caches.open('sheets-pmtiles-ranges-v1')).keys()).length; } catch {}
    try { tileN = (await (await caches.open('sheets-tiles-v3')).keys()).length; } catch {}
    return { marks, resources: res.length,
      tileReq: res.filter((e) => /\/tiles\//.test(e.name)).length,
      pmReq: res.filter((e) => /\.pmtiles/.test(e.name)).length,
      rangeCacheN: rangeN, tileCacheN: tileN };
  }).catch((e) => ({ error: String(e) }));
  await page.close();
  return { kind, url: url.replace(/^https?:\/\/[^/]+/, ''), ...info, netTotal: reqs.length, pmNet: reqs.filter((r) => r.url.includes('.pmtiles')).length, looseNet: reqs.filter((r) => /\/tiles\/[^/]+\/\d+\//.test(r.url)).length };
}
const out = { base, label, visits: [] };
for (const v of views) {
  for (const kind of (v.name === 'opening' ? ['first', 'return'] : ['return'])) {
    const r = await visit(base + v.hash, kind + '-' + v.name);
    out.visits.push(r);
    console.log(JSON.stringify({ view: v.name, kind, load: r.marks?.load, pmReq: r.pmReq, tileReq: r.tileReq, pmNet: r.pmNet, looseNet: r.looseNet, rangeN: r.rangeCacheN, tileN: r.tileCacheN }));
  }
  // visit each deeper zoom once more (now warmed at that zoom)
  if (v.name !== 'opening') {
    const r = await visit(base + v.hash, 'return2-' + v.name);
    out.visits.push(r);
    console.log(JSON.stringify({ view: v.name, kind: 'return2', load: r.marks?.load, pmReq: r.pmReq, pmNet: r.pmNet, looseNet: r.looseNet, rangeN: r.rangeCacheN, tileN: r.tileCacheN }));
  }
}
if (outArg) writeFileSync(outArg, JSON.stringify(out, null, 1));
await browser.close();
