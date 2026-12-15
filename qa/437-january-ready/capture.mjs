// Capture the map for #437: December build (dec-*.png) and the faked-clock
// January rehearsal build (jan-*.png), 390x844, light and dark, Chromium.
// Adapted from qa/357-january-candidate/capture.mjs: waits for the real map
// (idle = painted) and uses ?tiles=loose locally, because wrangler dev here
// does not answer PMTiles range requests.
//   node qa/437-january-ready/capture.mjs <prefix> [base-url]
import { chromium } from '@playwright/test';
import { createHash } from 'node:crypto';

const prefix = process.argv[2] ?? 'dec';
const base = process.argv[3] ?? 'http://127.0.0.1:8788/?tiles=loose';
const out = new URL('.', import.meta.url).pathname;
const views = [
  ['opening', null],
  ['downtown', '#14/39.754278/-105.001775'],
  ['t-corridor', '#13/39.679613/-104.937688'],
];
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
const hashes = [];
try {
  for (const theme of ['light', 'dark']) {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      colorScheme: theme,
      serviceWorkers: 'block',
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const ready = () => page.waitForFunction(
      () => window.sheetsAll && window.sheetsMap?.loaded() && !window.sheetsMap.isMoving(),
      null, { timeout: 90_000 },
    );
    const idle = () => page.evaluate(() => new Promise((resolve) => {
      const m = window.sheetsMap;
      m.once('idle', resolve);
      setTimeout(resolve, 20_000);
    }));
    await page.goto(base, { waitUntil: 'commit' });
    await ready();
    await idle();
    await page.waitForTimeout(1500);
    for (const [name, hash] of views) {
      if (hash) {
        await page.evaluate((h) => { location.hash = h; }, hash);
        await ready();
        await idle();
        await page.waitForTimeout(1500);
      }
      const zoom = await page.evaluate(() => window.sheetsMap.getZoom());
      const file = `${prefix}-${theme}-${name}.png`;
      const buf = await page.screenshot({ path: `${out}${file}` });
      const sha = createHash('sha256').update(buf).digest('hex').slice(0, 12);
      hashes.push(sha);
      console.log(`${file}: zoom=${zoom.toFixed(2)} ${buf.length} bytes sha256:${sha} errors=${JSON.stringify(errors)}`);
      if (buf.length < 40_000) throw new Error(`${file} looks blank (${buf.length} bytes)`);
    }
    await context.close();
  }
} finally {
  await browser.close();
}
if (new Set(hashes).size !== hashes.length) throw new Error(`duplicate captures: ${hashes.join(',')}`);
console.log('captures distinct:', hashes.join(','));
