// Tail on vs tail off in one build, for #928: does `+N` cost the list its
// placement, or was it already unplaced? Same camera as capture.mjs.
import { mkdir } from 'node:fs/promises';
import { chromium, devices } from '@playwright/test';

const out = new URL('./control/', import.meta.url);
const phone = { ...devices['iPhone 14'] };
delete phone.defaultBrowserType;
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
for (const theme of ['light', 'dark']) {
  const context = await browser.newContext({ ...phone, colorScheme: theme });
  const page = await context.newPage();
  await page.goto('http://127.0.0.1:8788/#12/39.7529/-105.0002', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean(window.sheetsMap), null, { timeout: 120_000 });
  await page.waitForFunction(() => window.sheetsMap.loaded(), null, { timeout: 120_000 }).catch(() => {});
  await page.waitForTimeout(2500);
  const lists = () => page.evaluate(() => window.sheetsMap.queryRenderedFeatures({ layers: ['bus-number-2', 'bus-stack-2'] }).map((f) => f.properties.label));
  console.log(`${theme} treatment`, JSON.stringify(await lists()));
  await page.screenshot({ path: new URL(`treatment-${theme}.png`, out).pathname });
  await page.evaluate(() => { for (const id of ['bus-number-2', 'bus-stack-2']) if (window.sheetsMap.getLayer(id)) window.sheetsMap.setLayoutProperty(id, 'text-field', ['get', 'label']); });
  await page.waitForTimeout(1500);
  console.log(`${theme} control  `, JSON.stringify(await lists()));
  await page.screenshot({ path: new URL(`control-${theme}.png`, out).pathname });
  await context.close();
}
await browser.close();
