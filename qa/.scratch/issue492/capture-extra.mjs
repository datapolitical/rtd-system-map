// Extra captures for #492: overview part-time rows, z16 stop rings, 375px.
import { chromium } from '@playwright/test';
const BASE = 'http://localhost:8788';
const shots = [
  { name: 'overview-z10-downtown', hash: '#10/39.7450/-104.9900', theme: 'dark', w: 390 },
  { name: 'overview-z10-downtown', hash: '#10/39.7450/-104.9900', theme: 'light', w: 390 },
  { name: 'civic-z16', hash: '#16/39.7490/-104.9920', theme: 'dark', w: 390 },
  { name: 'union-z14-375', hash: '#14/39.7531/-105.0000', theme: 'light', w: 375 },
];
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
for (const v of shots) {
  const ctx = await browser.newContext({ viewport: { width: v.w, height: 844 }, deviceScaleFactor: 2, colorScheme: v.theme, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/?theme=${v.theme}${v.hash}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.sheetsReady && Boolean(window.sheetsMap), null, { timeout: 120000 });
  await page.waitForFunction(() => !document.querySelector('#poster'), null, { timeout: 120000 });
  await page.waitForFunction(() => { const m = window.sheetsMap; return !m.isMoving() && m.isStyleLoaded() && m.areTilesLoaded(); }, null, { timeout: 120000 });
  await page.waitForTimeout(1500);
  const d = 'qa/.scratch/issue492';
  await page.screenshot({ path: `${d}/after-${v.name}-${v.theme}-default.png` });
  await page.locator('#key-toggle').click();
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${d}/after-${v.name}-${v.theme}-keyopen.png` });
  await page.evaluate(() => { const p = document.querySelector('#key-panel'); p.scrollTop = p.scrollHeight; });
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${d}/after-${v.name}-${v.theme}-keyopen-bottom.png` });
  console.log(v.name, v.theme, 'ok');
  await ctx.close();
}
await browser.close();
