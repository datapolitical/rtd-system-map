// Nightly 2026-12-15 shape-direction secondary: worst places at their worst zooms.
// Usage: node mac-checks/nightly-1215/cap-shape.mjs <outdir> <label>
import { chromium, devices } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
const [out = 'qa/.scratch/nightly-1215', label = 'shape'] = process.argv.slice(2);
const base = process.env.BASE || 'http://127.0.0.1:8788';
mkdirSync(out, { recursive: true });
const phone = { ...devices['iPhone 14'] }; delete phone.defaultBrowserType;
const views = {
  'd60ef8acbc71-39.80235--104.92452-z10.9': [10.9, 39.80235, -104.92452],
  '080eb5080941-39.78821--104.86932-z9.9': [9.9, 39.78821, -104.86932],
  '645edf100e69-39.79528--105.08090-z11.9': [11.9, 39.79528, -105.08090],
  '9255e38cbf13-39.78821--104.75893-z9.9': [9.9, 39.78821, -104.75893],
};
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const report = [];
for (const theme of ['dark', 'light']) {
  const ctx = await b.newContext({ ...phone, colorScheme: theme, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  for (const [name, [z, la, lo]] of Object.entries(views)) {
    await page.goto(`${base}/?theme=${theme}&qa=nightly1215shape&tiles=loose#${z}/${la}/${lo}`);
    await page.waitForFunction(() => window.sheetsReady && window.sheetsAll && !window.sheetsMap.isMoving() && window.sheetsMap.isStyleLoaded() && window.sheetsMap.areTilesLoaded(), null, { timeout: 90000 });
    await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))));
    await page.waitForTimeout(1500);
    const transit = await page.evaluate(() => {
      const m = window.sheetsMap;
      return m.queryRenderedFeatures({ layers: (m.getStyle()?.layers ?? []).map((l) => l.id).filter((id) => /^bus-\d|rail-\d/.test(id) && !id.includes('rim')) }).length;
    });
    await page.screenshot({ path: `${out}/${name}-${theme}-${label}.png` });
    report.push({ theme, view: name, transit, errors: [...new Set(errors)].slice(0, 5) });
    console.log(theme, name, 'transit', transit);
  }
  await ctx.close();
}
writeFileSync(`${out}/shape-${label}.json`, JSON.stringify(report, null, 1));
await b.close();
