// Captures for #346 (FF and AB side by side): today's map and the proposal (?ffab=1), light and dark,
// iPhone 14 size in Chromium (never WebKit). Needs `npm run dev` on 8788 serving this branch's build.
// Usage: node mac-checks/ff-ab/cap.mjs [outdir]
import { chromium, devices } from '@playwright/test';
import { mkdirSync } from 'node:fs';
const out = process.argv[2] ?? 'qa/.scratch/ff-ab';
mkdirSync(out, { recursive: true });
const phone = { ...devices['iPhone 14'] }; delete phone.defaultBrowserType;
const views = {
  us36z11: [11, 39.958, -105.195],     // US 36 from Boulder to Flatiron: FF and AB together
  tablemesa13: [13, 39.9867, -105.2325], // US 36 at Table Mesa
  flatiron13: [13, 39.9335, -105.1235],  // US 36 & Flatiron: where AB leaves FF for the airport
  broadway13: [13, 40.0, -105.262],      // Broadway in Boulder: FF and AB with the local buses
};
const looks = { today: '', proposed: '&ffab=1' };
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
for (const theme of ['light', 'dark']) {
  const ctx = await b.newContext({ ...phone, colorScheme: theme, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  for (const [look, q] of Object.entries(looks)) for (const [k, [z, la, lo]] of Object.entries(views)) {
    await page.goto(`http://127.0.0.1:8788/?theme=${theme}${q}&qa=${k}#${z}/${la}/${lo}`);
    await page.waitForFunction(() => window.sheetsReady && window.sheetsAll && !window.sheetsMap.isMoving() && window.sheetsMap.isStyleLoaded() && window.sheetsMap.areTilesLoaded(), null, { timeout: 90000 });
    await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))));
    await page.waitForTimeout(1500);
    await page.waitForFunction(() => !window.sheetsMap.isMoving() && window.sheetsMap.areTilesLoaded(), null, { timeout: 60000 });
    const info = await page.evaluate(() => { const m = window.sheetsMap; return { z: +m.getZoom().toFixed(2), c: m.getCenter(), pair: m.getStyle().layers.filter((l) => l.id.startsWith('pair')).length }; });
    console.log(theme, look, k, JSON.stringify(info));
    await page.screenshot({ path: `${out}/${k}-${theme}-${look}.png` });
  }
  await ctx.close();
}
await b.close();
