// Before/after captures for issue #16 at the four places the issue names:
// Civic Center, 16th & California, I-25/Broadway, Federal & Colfax.
// Usage: node qa/16-lineorder/capture.mjs before|after
import { chromium, devices } from '@playwright/test';

const tag = process.argv[2] ?? 'before';
const base = `http://127.0.0.1:${process.env.PORT ?? 8788}`;
const places = [
  ['civic-center', 39.74018, -104.98711, 15],
  ['16th-california', 39.74497, -104.99233, 15],
  ['i25-broadway', 39.701966, -104.990233, 14],
  ['federal-colfax', 39.74144, -105.02397, 15],
];
const phone = { ...devices['iPhone 14'] };
delete phone.defaultBrowserType;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
for (const theme of ['light', 'dark']) {
  const ctx = await browser.newContext({ ...phone, viewport: { width: 390, height: 844 }, colorScheme: theme });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('ERR', e.message));
  const settled = () =>
    page.waitForFunction(
      () => {
        const m = window.sheetsMap;
        return window.sheetsReady && m && !m.isMoving() && m.isStyleLoaded() && m.areTilesLoaded();
      },
      null,
      { timeout: 90_000 },
    );
  for (const [name, lat, lon, zoom] of places) {
    // After the rebuild, wrangler dev answers Range with 200 chunked (no
    // Content-Length), which the PMTiles FetchSource refuses; the loose
    // tiles are the same tiles before packing, so they draw the same map.
    const loose = tag === 'after' ? '&tiles=loose' : '';
    await page.goto(`${base}/?theme=${theme}${loose}#${zoom}/${lat}/${lon}`, { waitUntil: 'domcontentloaded' });
    await settled();
    await page.waitForTimeout(900);
    const out = `qa/16-lineorder/${tag}-${name}-${theme}-z${zoom}.png`;
    await page.screenshot({ path: out });
    console.log(out);
  }
  await ctx.close();
}
await browser.close();
