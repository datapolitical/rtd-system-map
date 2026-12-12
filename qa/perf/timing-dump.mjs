// The page's own load breakdown (?timing, public/js/timing.js) for fresh first and return visits (issue #417).
//   node qa/perf/timing-dump.mjs <site url> [pairs=10] > out.jsonl     (BROWSER=webkit for WebKit)
// One line per visit: the rtd marks, the long tasks (Chromium), and window.loadTiming, the text
// readout of what the map waited on. Compare the slow visits (load > 1000 ms) with the fast ones.
import { chromium, webkit } from 'playwright';
import { chromiumArgs } from './browser-args.mjs';
const [url, pairs = '10'] = process.argv.slice(2);
if (!url) throw new Error('usage: timing-dump.mjs <url> [pairs]');
// Flags: browser-args.mjs (real GPU on a Mac; CHROMIUM_ARGS or SOFTWARE_GL=1 change that).
const browser = process.env.BROWSER === 'webkit' ? await webkit.launch() : await chromium.launch({ args: chromiumArgs() });
for (let i = 1; i <= Number(pairs); i++) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await ctx.addInitScript(() => {
    window.__long = [];
    try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__long.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ type: 'longtask', buffered: true }); } catch {}
  });
  for (const label of ['first', 'return']) {
    const page = await ctx.newPage();
    await page.goto(url + (url.includes('?') ? '&' : '?') + 'timing', { waitUntil: 'commit' });
    await page.waitForFunction(() => window.sheetsAll === true && window.loadTiming, null, { timeout: 90000, polling: 50 });
    const r = await page.evaluate(() => ({
      marks: Object.fromEntries(performance.getEntriesByType('mark').filter((m) => m.name.startsWith('rtd:')).map((m) => [m.name.slice(4), Math.round(m.startTime)])),
      long: window.__long, text: window.loadTiming,
      gl: (() => { try { const c = document.createElement('canvas').getContext('webgl2'); const x = c.getExtension('WEBGL_debug_renderer_info'); return c.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : c.RENDERER); } catch (e) { return String(e); } })(),
    }));
    console.log(JSON.stringify({ pair: i, label, ...r }));
    await page.waitForTimeout(2000);
    await page.close();
  }
  await ctx.close();
}
await browser.close();
