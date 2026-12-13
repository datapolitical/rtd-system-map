// Capture script for issue #492 (scratch only; not shipped).
// Usage: node capture.mjs <outDir> <mode: before|after>
import { chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
const [outDir, mode = 'before'] = process.argv.slice(2);
const BASE = 'http://localhost:8788';
const views = [
  { name: 'civic-colfax-z14', hash: '#14/39.7380/-104.9870' },
  { name: 'union-z14', hash: '#14/39.7531/-105.0000' },
];
await mkdir(outDir, { recursive: true });
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
for (const theme of ['dark', 'light']) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: theme, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  for (const v of views) {
    await page.goto(`${BASE}/?theme=${theme}${v.hash}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.sheetsReady && Boolean(window.sheetsMap), null, { timeout: 120000 });
    await page.waitForFunction(() => !document.querySelector('#poster'), null, { timeout: 120000 });
    await page.waitForFunction(() => { const m = window.sheetsMap; return !m.isMoving() && m.isStyleLoaded() && m.areTilesLoaded(); }, null, { timeout: 120000 });
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${outDir}/${mode}-${v.name}-${theme}-default.png` });
    if (mode === 'after') {
      const btn = page.locator('#key-toggle');
      if (await btn.count()) {
        await btn.click();
        await page.waitForTimeout(800);
        await page.screenshot({ path: `${outDir}/${mode}-${v.name}-${theme}-keyopen.png` });
        await page.evaluate(() => { const p = document.querySelector('#key-panel'); p.scrollTop = p.scrollHeight; });
        await page.waitForTimeout(500);
        await page.screenshot({ path: `${outDir}/${mode}-${v.name}-${theme}-keyopen-bottom.png` });
        await page.evaluate(() => { const p = document.querySelector('#key-panel'); p.scrollTop = 0; });
        await btn.click();
        await page.waitForTimeout(400);
      } else {
        console.log('NO #key-toggle', theme, v.name);
      }
    }
    console.log(theme, v.name, errors.length ? errors : 'ok');
  }
  await ctx.close();
}
await browser.close();
