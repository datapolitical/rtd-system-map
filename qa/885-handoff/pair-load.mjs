// Paired first-visit load cost for #885: does the handoff program prewarm change
// `rtd:load`? Each pair opens a fresh context for A, then B, then B, then A (the
// order alternates so a warming machine does not favour one side), on the strict
// 4G profile (150 ms RTT, 9 Mbps down, CPU slowed 4x) and records the page's own
// rtd:load mark. The prewarm only schedules on idle, after rtd:load, so any
// difference here is the bundle's added bytes/parse, not the prewarm's work.
//
//   node qa/885-handoff/pair-load.mjs <urlA> <urlB> [pairs=6] [out.json]
//
// Serve both builds side by side with qa/perf/serve.mjs. A measurement, not a check.
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium, devices } from '@playwright/test';
import { chromiumArgs } from '../../scripts/lib/browser-args.mjs';

const [urlA, urlB, pairsArg = '6', out] = process.argv.slice(2);
if (!urlA || !urlB) { console.error('usage: pair-load.mjs <urlA> <urlB> [pairs=6] [out.json]'); process.exit(2); }
const pairs = Number(pairsArg);
const NET = { latency: 150, downloadThroughput: 9e6 / 8, uploadThroughput: 3e6 / 8 };
const CPU = 4;
const median = (a) => { const s = a.filter((x) => x != null).sort((x, y) => x - y); return s.length ? s[Math.floor((s.length - 1) / 2)] : null; };

const browser = await chromium.launch({ args: chromiumArgs() });

async function once(url) {
  const ctx = await browser.newContext({ ...devices['Pixel 7'], serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', { offline: false, ...NET });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 120_000 });
    await page.waitForFunction(() => performance.getEntriesByName('rtd:load')[0], null, { timeout: 120_000, polling: 50 });
    const load = await page.evaluate(() => performance.getEntriesByName('rtd:load')[0].startTime);
    const ready = await page.evaluate(() => performance.now());
    return { load: Math.round(load), ready: Math.round(ready), errors: errors.slice(0, 3) };
  } finally {
    await ctx.close();
  }
}

const rows = [];
try {
  for (let i = 1; i <= pairs; i++) {
    const order = i % 2 ? [['A', urlA], ['B', urlB]] : [['B', urlB], ['A', urlA]];
    const got = {};
    for (const [label, url] of order) { got[label] = await once(url); console.log(`pair ${i} ${label}: rtd:load ${got[label].load} ms`); }
    rows.push({ pair: i, ...got });
  }
} finally {
  await browser.close();
}
const A = rows.map((r) => r.A.load), B = rows.map((r) => r.B.load);
const summary = { urlA, urlB, pairs, net: NET, cpu: CPU, medianA: median(A), medianB: median(B), ratio: +(median(B) / median(A)).toFixed(3), rows };
console.log(JSON.stringify({ ...summary, rows: undefined }, null, 1));
if (out) { await mkdir(path.dirname(path.resolve(out)), { recursive: true }); await writeFile(out, JSON.stringify(summary)); }
