// #1020 before/after captures: Live with the phone offline, 390x844, Chromium.
// Usage: node qa/1020-offline/capture.mjs <prefix>   (serves public/ on 127.0.0.1:8790)
import { chromium } from '@playwright/test';

const prefix = process.argv[2] ?? 'shot';
const SITE = 'http://127.0.0.1:8790/';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

async function shot(name, { theme, mode }) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
    colorScheme: theme,
  });
  const page = await context.newPage();
  await page.goto(SITE, { waitUntil: 'load' });
  await page.waitForSelector('#live-button:not([disabled])', { timeout: 60_000 });
  await page.waitForTimeout(6000); // the opening map
  if (mode === 'on-then-offline') {
    await page.tap('#live-button');
    await page.waitForTimeout(1500);
  }
  await context.setOffline(true);
  if (mode === 'offline-then-on') {
    await page.tap('#live-button');
  }
  await page.waitForTimeout(12_000); // past Live's 10 s wait
  await page.screenshot({ path: new URL(`${prefix}-${name}.png`, import.meta.url).pathname });
  await context.close();
}

await shot('light', { theme: 'light', mode: 'offline-then-on' });
await shot('dark', { theme: 'dark', mode: 'offline-then-on' });
await shot('feed-light', { theme: 'light', mode: 'on-then-offline' });
await browser.close();
