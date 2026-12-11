// Where a first visit's time goes before the first sheet is drawn: a CPU profile from navigation
// to the page's `sheetsready`, on the 4g profile of first-visit.mjs. Prints main-thread self time
// by script and by function, the long tasks (start, length) and a timeline of the page's own
// performance marks. Usage: node qa/perf/first-visit-prof.mjs <url> [cpuRate=1]
import { chromium, devices } from 'playwright';
const url = process.argv[2]; const cpu = Number(process.argv[3] || 1);
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
const ctx = await browser.newContext({ ...devices['Pixel 7'], serviceWorkers: 'block' });
const page = await ctx.newPage();
const cdp = await ctx.newCDPSession(page);
await cdp.send('Network.enable');
await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 60, downloadThroughput: 9e6 / 8, uploadThroughput: 3e6 / 8 });
if (cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu });
await page.addInitScript(() => {
  window.__m = { ready: null, lt: [] };
  addEventListener('sheetsready', () => { window.__m.ready = performance.now(); }, { once: true });
  new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__m.lt.push([Math.round(e.startTime), Math.round(e.duration)]))).observe({ type: 'longtask', buffered: true });
});
await cdp.send('Profiler.enable');
await cdp.send('Profiler.setSamplingInterval', { interval: 250 });
await cdp.send('Profiler.start');
await page.goto(url, { waitUntil: 'commit' });
await page.waitForFunction(() => window.__m.ready != null, null, { timeout: 90000, polling: 50 });
const { profile } = await cdp.send('Profiler.stop');
const m = await page.evaluate(() => ({ ...window.__m, marks: performance.getEntriesByType('mark').map((x) => [x.name, Math.round(x.startTime)]), measures: performance.getEntriesByType('measure').map((x) => [x.name, Math.round(x.startTime), Math.round(x.duration)]), paint: performance.getEntriesByType('paint').map((p) => [p.name, Math.round(p.startTime)]) }));
const dt = {}; const ts = profile.timeDeltas; profile.samples.forEach((id, i) => { dt[id] = (dt[id] || 0) + (ts[i] || 0); });
const byFn = {}, byUrl = {};
for (const n of profile.nodes) {
  const ms = (dt[n.id] || 0) / 1000; if (!ms) continue;
  const f = n.callFrame; const u = (f.url || '(' + f.functionName + ')').replace(/^https?:\/\/[^/]+/, '');
  byUrl[u] = (byUrl[u] || 0) + ms;
  const k = `${f.functionName || '(anon)'} ${u}:${f.lineNumber + 1}`; byFn[k] = (byFn[k] || 0) + ms;
}
const top = (o, n = 25) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `${Math.round(v).toString().padStart(6)} ms  ${k}`).join('\n');
console.log(`ready ${Math.round(m.ready)} ms\npaint ${JSON.stringify(m.paint)}\nlong tasks [start,len]: ${JSON.stringify(m.lt)}\nmarks ${JSON.stringify(m.marks)}\nmeasures ${JSON.stringify(m.measures)}\n\nself time by script:\n${top(byUrl)}\n\nby function:\n${top(byFn, 40)}`);
await browser.close();
