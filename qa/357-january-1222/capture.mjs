// Capture the current (December-service) map for #357 evidence.
// node qa/357-january-1256/capture.mjs [base-url]
// Waits for the real map (sheetsAll + loaded + not moving) before every
// shot, unlike the previous job's blank captures in this folder.
// Local wrangler dev on this runner does not answer PMTiles range
// requests (the map's default), so the local base uses the page's own
// ?tiles=loose switch over the loose tiles dev.mjs recut; the live
// site (Cloudflare Pages) answers ranges and needs no switch.
import { chromium } from '@playwright/test';
import { createHash } from 'node:crypto';

// No trailing-slash fixup: '?tiles=loose/' would not equal 'loose'.
const base = process.argv[2] ?? 'http://127.0.0.1:8790/?tiles=loose';
const out = new URL('.', import.meta.url).pathname;
const prefix = process.argv[3] ?? 'current';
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
    // loaded() can pass before the new view's tiles have painted on a
    // software-GL runner; the map's idle event is the painted signal.
    const idle = () => page.evaluate(() => new Promise((resolve) => {
      const m = window.sheetsMap;
      const done = () => resolve();
      m.once('idle', done);
      setTimeout(done, 20_000);
    }));
    await page.goto(base, { waitUntil: 'commit' });
    await ready();
    await idle();
    await page.waitForTimeout(1500);
    const shot = async (name) => {
      const buf = await page.screenshot({ path: `${out}${name}` });
      const hash = createHash('sha256').update(buf).digest('hex').slice(0, 12);
      hashes.push(hash);
      console.log(`${name}: ${buf.length} bytes sha256:${hash} errors=${JSON.stringify(errors)}`);
      if (buf.length < 40_000) throw new Error(`${name} looks blank (${buf.length} bytes)`);
    };
    await shot(`${prefix}-${theme}-opening.png`);
    await page.evaluate(() => { location.hash = '#14/39.754278/-105.001775'; });
    await ready();
    await idle();
    await page.waitForTimeout(1500);
    const zoom = await page.evaluate(() => window.sheetsMap.getZoom());
    console.log(`${theme} downtown zoom=${zoom}`);
    if (Math.abs(zoom - 14) > 0.6) throw new Error(`${theme} downtown view did not move (zoom ${zoom})`);
    await shot(`${prefix}-${theme}-downtown.png`);
    await context.close();
  }
} finally {
  await browser.close();
}
if (new Set(hashes).size !== hashes.length) throw new Error(`duplicate captures: ${hashes.join(',')}`);
console.log('captures distinct:', hashes.join(','));
