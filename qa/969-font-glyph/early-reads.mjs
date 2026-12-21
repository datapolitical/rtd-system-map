// Which early glyph files does the opening view actually read? Wraps
// window.early (set by index.html, read by main.js's addProtocol handler) in
// a Proxy that logs every path asked for, then loads the page once.
import { chromium } from 'playwright';
import { chromiumArgs } from '../perf/browser-args.mjs';

const SITE = process.env.SITE_URL || 'http://127.0.0.1:8790/';
const browser = await chromium.launch({ args: chromiumArgs(), headless: true });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
const page = await ctx.newPage();
await page.addInitScript(() => {
  window.__earlyReads = [];
  let store = {};
  Object.defineProperty(window, 'early', {
    configurable: true,
    get() {
      return new Proxy(store, {
        get(t, k) { if (typeof k === 'string') window.__earlyReads.push(`${k} @${Math.round(performance.now())}`); return t[k]; },
        set(t, k, v) { t[k] = v; return true; },
        deleteProperty(t, k) { delete t[k]; return true; },
        has(t, k) { return k in t; },
      });
    },
    set(v) { store = v; },
  });
});
await page.goto(SITE, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__m?.ready != null || window.sheetsReady, null, { timeout: 120000 }).catch(() => {});
await page.waitForTimeout(3000);
const out = await page.evaluate(() => ({
  reads: window.__earlyReads,
  keys: Object.keys(window.early || {}),
  ready: window.sheetsReady ?? null,
  marks: Object.fromEntries(performance.getEntriesByType('mark').filter((m) => m.name.startsWith('rtd:')).map((m) => [m.name.slice(4), Math.round(m.startTime)])),
  glyphRequests: performance.getEntriesByType('resource').filter((e) => e.name.includes('/glyphs/')).map((e) => `${e.name.split('/glyphs/')[1]} ${Math.round(e.startTime)}-${Math.round(e.responseEnd)} ${Math.round(e.transferSize / 1024)}KB`),
}));
console.log(JSON.stringify(out, null, 1));
await browser.close();
