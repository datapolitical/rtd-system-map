// Captures for the bus-look trial (#346, #348, #349, #350): today's map and looks a, b, c
// (?bus=), light and dark, iPhone 14 size in Chromium (never WebKit). Needs `npm run dev` on 8788.
// Usage: node mac-checks/bus-look/cap.mjs [outdir] [looks, e.g. b,c]
import { chromium, devices } from '@playwright/test';
import { mkdirSync } from 'node:fs';
const out = process.argv[2] ?? 'qa/.scratch/bus-look';
mkdirSync(out, { recursive: true });
const phone = { ...devices['iPhone 14'] }; delete phone.defaultBrowserType;
const views = {
  overview10: [10, 39.80, -105.00],   // Broomfield to Denver: FF, the airport line, Federal and Colfax, the quiet grid
  denver11: [11, 39.74, -105.00],     // Federal and Colfax
  boulder11: [11, 39.93, -105.13],    // US 36 from Boulder to Broomfield: FF and AB
  boulder13: [13, 39.9867, -105.2325],// US 36 at Table Mesa
  union13: [13, 39.755, -105.00],     // FF into Union Station
  union14: [14, 39.7536, -105.0],
};
const looks = (process.argv[3] ?? 'now,a,b,c').split(',');
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
for (const theme of ['dark', 'light']) {
  const ctx = await b.newContext({ ...phone, colorScheme: theme, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  for (const look of looks) for (const [k, [z, la, lo]] of Object.entries(views)) {
    const bus = look === 'now' ? '' : `&bus=${look}`;
    await page.goto(`http://127.0.0.1:8788/?theme=${theme}${bus}&qa=${k}#${z}/${la}/${lo}`);
    await page.waitForFunction(() => window.sheetsReady && window.sheetsAll && !window.sheetsMap.isMoving() && window.sheetsMap.isStyleLoaded() && window.sheetsMap.areTilesLoaded(), null, { timeout: 90000 });
    await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))));
    await page.waitForTimeout(1500);
    await page.waitForFunction(() => !window.sheetsMap.isMoving() && window.sheetsMap.areTilesLoaded(), null, { timeout: 60000 });
    const info = await page.evaluate(() => { const m = window.sheetsMap; return { z: +m.getZoom().toFixed(2), c: m.getCenter() }; });
    console.log(theme, look, k, JSON.stringify(info));
    await page.screenshot({ path: `${out}/${k}-${theme}-${look}.png` });
  }
  await ctx.close();
}
await b.close();
