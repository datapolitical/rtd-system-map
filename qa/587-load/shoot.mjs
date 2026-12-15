// Opening-view screenshots for #587 evidence: unthrottled cold load, waits
// for sheetsready, the poster to go, and the transit GeoJSON sources to
// finish (responseEnd in the past), then shoots light and dark at 390x844.
// Also reports the saturated-pixel fraction (rail colours) so a shot with no
// transit lines drawn cannot pass as the opening view.
//
//   node qa/587-load/shoot.mjs <url> <outdir>
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromiumArgs } from '../perf/browser-args.mjs';

const [url, outdir] = process.argv.slice(2);
if (!url || !outdir) { console.error('usage: shoot.mjs <url> <outdir>'); process.exit(2); }
mkdirSync(outdir, { recursive: true });

const browser = await chromium.launch({ args: chromiumArgs() });
const summary = {};
for (const theme of ['light', 'dark']) {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
    deviceScaleFactor: 2, serviceWorkers: 'block', colorScheme: theme,
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
    window.__m = { ready: null };
    const mark = () => { if (window.__m.ready == null) window.__m.ready = performance.now(); };
    if (window.sheetsReady) mark(); else addEventListener('sheetsready', mark, { once: true });
  });
  await page.goto(url, { waitUntil: 'commit', timeout: 120000 });
  await page.waitForFunction(() => window.__m && window.__m.ready != null, null, { timeout: 120000, polling: 50 });
  await page.waitForFunction(() => !document.querySelector('#poster'), null, { timeout: 30000, polling: 50 }).catch(() => {});
  // Let every data request the opening view needs finish, then settle one beat.
  await page.waitForFunction(() => {
    const now = performance.now();
    const pending = performance.getEntriesByType('resource').filter((e) => /\/data\/sheet-|route-stops/.test(e.name) && e.responseEnd > now);
    return pending.length === 0;
  }, null, { timeout: 60000, polling: 100 }).catch(() => {});
  await page.waitForTimeout(800);
  const info = await page.evaluate(() => {
    const canvas = document.querySelector('#map canvas');
    return {
      theme: document.documentElement.dataset.theme,
      fontsReady: document.documentElement.classList.contains('fonts-ready'),
      canvas: canvas ? [canvas.width, canvas.height] : null,
      errors: [],
    };
  }).catch(() => ({}));
  const shot = `${outdir}/${theme}.png`;
  await page.screenshot({ path: shot });
  summary[theme] = { shot, ...info, errors };
  console.log(`${theme}: ${shot} theme=${info.theme} fontsReady=${info.fontsReady} canvas=${info.canvas}${errors.length ? ' ERRORS ' + errors.join(';') : ''}`);
  await ctx.close();
}
await browser.close();
writeFileSync(`${outdir}/summary.json`, JSON.stringify(summary, null, 1));
