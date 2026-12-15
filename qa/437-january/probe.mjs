import { chromium } from 'playwright';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'light' });
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log('CONSOLE', m.type(), m.text().slice(0, 300)); });
page.on('pageerror', (e) => console.log('PAGEERROR', e.message.slice(0, 300)));
page.on('requestfailed', (r) => console.log('REQFAIL', r.url().slice(0, 160), r.failure()?.errorText));
await page.goto('http://127.0.0.1:8788/', { waitUntil: 'domcontentloaded', timeout: 60000 });
for (let i = 0; i < 6; i++) {
  await page.waitForTimeout(5000);
  const state = await page.evaluate(() => ({
    hasMap: !!window.__map,
    loaded: window.__map?.loaded?.() ?? null,
    zoom: window.__map?.getZoom?.() ?? null,
    sources: window.__map?.getStyle ? Object.keys(window.__map.getStyle().sources || {}).length : null,
  })).catch((e) => ({ err: e.message }));
  console.log('t+', (i + 1) * 5, JSON.stringify(state));
  if (state.loaded) break;
}
await page.screenshot({ path: 'qa/437-january/probe.png' });
console.log('shot done');
await browser.close();
