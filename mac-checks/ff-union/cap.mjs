// Captures of the Flatiron Flyer into Union Station (#348), light and dark, iPhone 14 size in
// Chromium (never WebKit). Needs `npm run dev` on 8788 from the checkout being captured.
// Usage: node mac-checks/ff-union/cap.mjs <outdir> <label>   (label: before | after)
import { chromium, devices } from '@playwright/test';
import { mkdirSync } from 'node:fs';
const [out = 'qa/.scratch/ff-union', label = 'after'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const phone = { ...devices['iPhone 14'] }; delete phone.defaultBrowserType;
const views = {
  z10: [10, 39.80, -105.00],
  z11: [11, 39.78, -105.00],
  z12: [12, 39.765, -105.00],
  z13: [13, 39.757, -105.00],
  z14: [14, 39.7545, -105.0],
  z15: [15, 39.7538, -105.0004],
};
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
for (const theme of ['dark', 'light']) {
  const ctx = await b.newContext({ ...phone, colorScheme: theme, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  for (const [k, [z, la, lo]] of Object.entries(views)) {
    await page.goto(`http://127.0.0.1:8788/?theme=${theme}&qa=${k}#${z}/${la}/${lo}`);
    await page.waitForFunction(() => window.sheetsReady && window.sheetsAll && !window.sheetsMap.isMoving() && window.sheetsMap.isStyleLoaded() && window.sheetsMap.areTilesLoaded(), null, { timeout: 90000 });
    await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))));
    await page.waitForTimeout(1500);
    await page.waitForFunction(() => !window.sheetsMap.isMoving() && window.sheetsMap.areTilesLoaded(), null, { timeout: 60000 });
    await page.screenshot({ path: `${out}/${k}-${theme}-${label}.png` });
    console.log(theme, k);
  }
  await ctx.close();
}
await b.close();
