// Captures for #387 (street level) on real built data: phone size, light and dark, Chromium only.
// Needs `npm run dev` from the checkout being captured, after `npm run build:data`.
// Usage: node mac-checks/zoomin-387/cap.mjs <outdir> <base-url>
// Files: <outdir>/<place>-z<zoom>-<theme>.png
import { chromium, devices } from '@playwright/test';
import { mkdirSync } from 'node:fs';
const [out = 'qa/.scratch/zoomin-387', base = 'http://127.0.0.1:8788'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const phone = { ...devices['iPhone 14'], deviceScaleFactor: 2 }; delete phone.defaultBrowserType;
const places = { downtown: [39.7472, -104.9918], boulder: [40.0172, -105.2790], suburb: [39.6052, -104.7075], civic: [39.7395, -104.9905],
  // A landmark (Coors Field) and Union Station's names in one view, to see which gives way.
  union: [39.7541, -104.9985], coors: [39.7545, -104.9950] };
const only = process.env.PLACES ? new Set(process.env.PLACES.split(',')) : null; // e.g. PLACES=coors,civic
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
for (const theme of ['dark', 'light']) {
  const ctx = await b.newContext({ ...phone, colorScheme: theme, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  for (const [place, [la, lo]] of Object.entries(places).filter(([p]) => !only || only.has(p))) for (const z of [15, 16, 17]) {
    await page.goto(`${base}/?theme=${theme}&qa=${place}${z}#${z}/${la}/${lo}`);
    await page.waitForFunction(() => window.sheetsReady && window.sheetsAll && !window.sheetsMap.isMoving() && window.sheetsMap.isStyleLoaded() && window.sheetsMap.areTilesLoaded(), null, { timeout: 90000 });
    await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))));
    await page.waitForTimeout(1500);
    await page.waitForFunction(() => !window.sheetsMap.isMoving() && window.sheetsMap.areTilesLoaded(), null, { timeout: 60000 });
    await page.screenshot({ path: `${out}/${place}-z${z}-${theme}.png` });
    console.log(theme, place, z);
  }
  if (errors.length) console.log(`console errors (${theme}):`, [...new Set(errors)].slice(0, 8));
  await ctx.close();
}
await b.close();
