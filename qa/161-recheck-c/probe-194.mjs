// #161 recheck of the closed parked issue #194: first-visit ground-tile
// download size and duplicate fetches on the current map. Cold browser
// context, no reload, real local build. Prints a small JSON summary.
// node qa/161-recheck-c/probe-194.mjs [base-url]
import { chromium } from '@playwright/test';

const BASE = (process.argv[2] ?? 'http://127.0.0.1:8788').replace(/\/$/, '');
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const results = [];
try {
  for (const serviceWorkers of ['allow', 'block']) {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 }, deviceScaleFactor: 2,
      hasTouch: true, isMobile: true, serviceWorkers,
    });
    const page = await context.newPage();
    const bytes = new Map();
    const failures = [];
    page.on('response', async (res) => {
      const url = res.url();
      if (!/\/tiles\/ground\/.+\.pbf(?:$|\?)/.test(url)) return;
      try {
        const body = await res.body();
        bytes.set(url.replace(BASE, ''), body.length);
      } catch (e) {
        failures.push(`${url}: ${e.message}`);
      }
    });
    page.on('requestfailed', (req) => failures.push(`${req.url()}: ${req.failure()?.errorText}`));
    await page.goto(`${BASE}/?theme=light&qa=194-${serviceWorkers}`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.sheetsReady && window.sheetsAll && window.sheetsMap
      && window.sheetsMap.loaded() && window.sheetsMap.isStyleLoaded()
      && window.sheetsMap.areTilesLoaded(), null, { timeout: 60_000 });
    // Let the deferred offline hand-off (first touch or 5 s) run too.
    await page.waitForTimeout(6500);
    const urls = [...bytes.keys()];
    const duplicateUrls = urls.filter((u, i) => urls.indexOf(u) !== i);
    const total = [...bytes.values()].reduce((a, b) => a + b, 0);
    let sw = null;
    try {
      sw = await page.evaluate(async () => (await navigator.serviceWorker?.getRegistrations?.())?.length ?? 0);
    } catch {}
    results.push({ serviceWorkers, groundTileRequests: urls.length, uniqueGroundTiles: new Set(urls).size,
      duplicateUrls, groundBytes: total, registeredServiceWorkers: sw, failures });
    await context.close();
  }
} finally {
  await browser.close();
}
console.log(JSON.stringify(results, null, 2));
