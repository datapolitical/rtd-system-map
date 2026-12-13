// What the one long task of a first visit is made of. Times every WebGL call (and canvas 2D
// readbacks) on the main thread up to `sheetsready`, takes a Chrome trace for the long tasks'
// inner events, and prints the GL renderer in use. 4g profile of first-visit.mjs.
//   node qa/perf/first-visit-gl.mjs <url> [cpuRate=1]
import { chromium, devices } from 'playwright';
const url = process.argv[2]; const cpu = Number(process.argv[3] || 1);
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined, args: process.env.CHROME_ARGS ? process.env.CHROME_ARGS.split(' ') : [] });
const ctx = await browser.newContext({ ...devices['Pixel 7'], serviceWorkers: 'block' });
const page = await ctx.newPage();
const cdp = await ctx.newCDPSession(page);
await cdp.send('Network.enable');
await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 60, downloadThroughput: 9e6 / 8, uploadThroughput: 3e6 / 8 });
if (cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu });
await page.addInitScript(() => {
  const gl = { by: {}, slow: [], renderer: null };
  window.__gl = gl; window.__m = { ready: null, lt: [] };
  for (const C of [WebGLRenderingContext, typeof WebGL2RenderingContext !== 'undefined' && WebGL2RenderingContext].filter(Boolean)) {
    for (const k of Object.getOwnPropertyNames(C.prototype)) {
      let d; try { d = Object.getOwnPropertyDescriptor(C.prototype, k); } catch { continue; }
      if (!d || typeof d.value !== 'function' || k === 'constructor') continue;
      const f = d.value;
      C.prototype[k] = function (...a) {
        const t = performance.now(); const r = f.apply(this, a); const dt = performance.now() - t;
        const o = (gl.by[k] ||= { n: 0, ms: 0 }); o.n++; o.ms += dt;
        if (dt > 8 && gl.slow.length < 40) gl.slow.push([k, Math.round(t), Math.round(dt)]);
        if (!gl.renderer && k === 'getParameter') { try { const e = this.getExtension('WEBGL_debug_renderer_info'); if (e) gl.renderer = f.call(this, e.UNMASKED_RENDERER_WEBGL); } catch {} }
        return r;
      };
    }
  }
  addEventListener('sheetsready', () => { window.__m.ready = performance.now(); }, { once: true });
  new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__m.lt.push([Math.round(e.startTime), Math.round(e.duration)]))).observe({ type: 'longtask', buffered: true });
});
await browser.startTracing(undefined, { categories: ['devtools.timeline', 'v8', 'disabled-by-default-v8.compile', 'blink', 'gpu', 'viz'] }).catch(() => {});
await page.goto(url, { waitUntil: 'commit' });
await page.waitForFunction(() => window.__m.ready != null, null, { timeout: 90000, polling: 50 });
const traceBuf = await browser.stopTracing().catch(() => null);
const m = await page.evaluate(() => ({ ready: window.__m.ready, lt: window.__m.lt, gl: window.__gl, origin: performance.timeOrigin, ua: navigator.userAgent }));
const rows = Object.entries(m.gl.by).map(([k, v]) => [k, v.n, Math.round(v.ms)]).filter((r) => r[2] >= 1).sort((a, b) => b[2] - a[2]).slice(0, 15);
console.log(`ready ${Math.round(m.ready)} ms; renderer: ${m.gl.renderer}\nlong tasks [start,len]: ${JSON.stringify(m.lt)}\nGL calls by total ms [name, count, ms]: ${JSON.stringify(rows)}\nGL calls over 8 ms [name, start, ms]: ${JSON.stringify(m.gl.slow)}`);
if (traceBuf) {
  const ev = JSON.parse(traceBuf.toString()).traceEvents ?? [];
  const mainTid = ev.find((e) => e.name === 'thread_name' && e.args?.name === 'CrRendererMain');
  const pid = mainTid?.pid, tid = mainTid?.tid;
  const main = ev.filter((e) => e.pid === pid && e.tid === tid && e.ph === 'X');
  const navStart = Math.min(...main.map((e) => e.ts));
  const tasks = main.filter((e) => e.name === 'RunTask' && e.dur > 50000).map((t) => {
    const inner = {}; for (const e of main) if (e !== t && e.ts >= t.ts && e.ts + e.dur <= t.ts + t.dur && e.name !== 'RunTask') inner[e.name] = (inner[e.name] || 0) + e.dur / 1000;
    return { at: Math.round((t.ts - navStart) / 1000), ms: Math.round(t.dur / 1000), top: Object.entries(inner).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => `${k} ${Math.round(v)}`) };
  });
  console.log('trace long tasks (at is ms from first main-thread event; names overlap since events nest):\n' + JSON.stringify(tasks, null, 1));
  const gpu = ev.filter((e) => e.ph === 'X' && /GPU|Gpu/.test(e.name) && e.dur > 20000).slice(0, 10).map((e) => [e.name, Math.round(e.dur / 1000)]);
  console.log('GPU events over 20 ms: ' + JSON.stringify(gpu));
}
await browser.close();
