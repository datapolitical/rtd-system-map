// First visit vs return visit, in fresh browser contexts (issue #417).
//   node qa/perf/return-pairs.mjs <site url> [pairs=5] [linger ms after idle=2000]
// Each pair: fresh context, first visit (wait for the first drawn sheet and idle, then linger),
// then a return visit in the same context. Prints the worker's saved keys after the first visit,
// the worker's own timing of the return navigation, and the load log's marks; then medians.
// Chromium at 390 px, unthrottled; BROWSER=webkit uses WebKit. TILES=1 adds every tile request's
// timing (start, responseEnd, size, protocol) to each visit.
// Chromium at 390 px, unthrottled. A short linger is a rider who leaves soon after it drew.
import { chromium, webkit } from 'playwright';
import { chromiumArgs } from './browser-args.mjs';
const [url, pairs = '5', linger = '2000'] = process.argv.slice(2);
if (!url) throw new Error('usage: return-pairs.mjs <url> [pairs] [linger ms]');
const median = (a) => { const s = a.filter((x) => x != null).sort((x, y) => x - y); return s.length ? s[s.length >> 1] : null; };
// Flags: browser-args.mjs (real GPU on a Mac; CHROMIUM_ARGS or SOFTWARE_GL=1 change that).
const browser = process.env.BROWSER === 'webkit' ? await webkit.launch() : await chromium.launch({ args: chromiumArgs() });
const out = [];
for (let i = 1; i <= Number(pairs); i++) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const visit = async (label) => {
    const page = await ctx.newPage();
    await page.goto(url, { waitUntil: 'commit' });
    await page.waitForFunction(() => window.sheetsReady === true, null, { timeout: 90000, polling: 50 });
    const now = await page.evaluate(() => ({ ready: Math.round(performance.now()), marks: Object.fromEntries(performance.getEntriesByType('mark').filter((m) => m.name.startsWith('rtd:')).map((m) => [m.name.slice(4), Math.round(m.startTime)])), controlled: Boolean(navigator.serviceWorker?.controller), worker: Math.round(performance.getEntriesByType('navigation')[0].workerStart) }));
    await page.waitForFunction(() => window.sheetsAll === true, null, { timeout: 90000, polling: 50 }).catch(() => {});
    await page.waitForTimeout(Number(linger));
    const slow = await page.evaluate(() => {
      const load = performance.getEntriesByName('rtd:load')[0]?.startTime ?? 0;
      return performance.getEntriesByType('resource').filter((e) => e.responseEnd > load * 0.5 && e.startTime < load + 50).map((e) => ({ n: e.name.replace(location.origin, '').slice(0, 70), s: Math.round(e.startTime), e: Math.round(e.responseEnd), w: Math.round(e.workerStart), kb: Math.round(e.transferSize / 1024) })).sort((a, b) => b.e - a.e).slice(0, 8);
    });
    const tiles = process.env.TILES ? await page.evaluate(() => performance.getEntriesByType('resource').filter((e) => /\/tiles\//.test(e.name)).map((e) => ({ n: e.name.replace(location.origin, '').replace('/tiles/', ''), s: Math.round(e.startTime), q: Math.round(e.requestStart), e: Math.round(e.responseEnd), w: Math.round(e.workerStart), kb: Math.round(e.transferSize / 1024), p: e.nextHopProtocol }))) : undefined;
    const gl = await page.evaluate(() => { try { const c = document.createElement('canvas').getContext('webgl2'); const x = c.getExtension('WEBGL_debug_renderer_info'); return c.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : c.RENDERER); } catch (e) { return String(e); } });
    const info = await page.evaluate(async () => {
      const names = (await caches.keys()).filter((n) => n.startsWith('sheets-p-'));
      const keys = []; for (const n of names) keys.push(...(await (await caches.open(n)).keys()).map((r) => r.url));
      let sw = null; try { sw = await (await (await caches.open('sheets-state')).match(location.origin + '/__sheets-timing'))?.json(); } catch {}
      return { saved: keys.length, hasRoot: keys.some((k) => new URL(k).pathname === '/'), sw };
    });
    await page.close();
    return { label, ...now, ...info, slow, tiles, gl };
  };
  const first = await visit('first');
  const ret = await visit('return');
  out.push({ pair: i, first, ret });
  console.log(JSON.stringify({ pair: i, first, ret }));
  await ctx.close();
}
await browser.close();
console.log(JSON.stringify({ medianFirstLoadMark: median(out.map((p) => p.first.marks.load)), medianReturnLoadMark: median(out.map((p) => p.ret.marks.load)), returnControlled: out.filter((p) => p.ret.worker > 0).length + '/' + out.length, returnSavedRoot: out.filter((p) => p.ret.sw?.hit).length + '/' + out.length }));
