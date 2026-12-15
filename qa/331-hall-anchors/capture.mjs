// #331 hall-label captures: downtown Civic Center z14/z16, DIA z15 control, light+dark, 390px.
// Usage: node qa/331-hall-anchors/capture.mjs <base-url> <tag: before|after>
import { chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
const BASE = process.argv[2], TAG = process.argv[3] ?? 'after';
const OUT = 'qa/331-hall-anchors';
await mkdir(OUT, { recursive: true });
const shots = [
  ['downtown-z14', '#14/39.7530/-104.9890'],
  ['downtown-z16', '#16/39.7530/-104.9890'],
  ['dia-z15', '#15/39.8410/-104.6730'],
];
const browser = await chromium.launch();
for (const theme of ['light', 'dark']) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 760 }, hasTouch: true, isMobile: true, colorScheme: theme, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  for (const [name, hash] of shots) {
    await page.goto(`${BASE}?theme=${theme}${hash}`);
    await page.waitForFunction(() => window.sheetsReady && window.sheetsAll && !window.sheetsMap.isMoving() && window.sheetsMap.areTilesLoaded(), null, { timeout: 60000 }).catch(() => {});
    await page.waitForTimeout(1200);
    const halls = await page.evaluate(() => { try { return window.sheetsMap.queryRenderedFeatures({ layers: ['hall-label-3', 'hall-label-4', 'hall-label-variable-3', 'hall-label-variable-4'] }).map((f) => f.properties.text); } catch { return []; } }).catch(() => []);
    console.log(theme, name, 'hall labels:', JSON.stringify([...new Set(halls)]), 'errors:', errors.length);
    await page.screenshot({ path: `${OUT}/${TAG}-${name}-${theme}.png` });
  }
  await ctx.close();
}
await browser.close();
