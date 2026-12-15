import { chromium } from 'playwright';
import { stubAnalytics } from '../lib/analytics.mjs';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'light' });
const page = await ctx.newPage();
await stubAnalytics(page);
page.on('pageerror', (e) => console.log('PAGEERROR', (e.stack || e.message).slice(0, 400)));
page.on('console', async (m) => {
  if (['error','warning'].includes(m.type())) {
    const args = await Promise.all(m.args().map((a) => a.evaluate((v) => v?.stack || v?.message || String(v)).catch(() => '')));
    console.log('CONSOLE', m.type(), (args.filter(Boolean).join(' ') || m.text()).slice(0, 400));
  }
});
page.on('requestfailed', (r) => console.log('REQFAIL', r.url().slice(0, 160), r.failure()?.errorText));
page.on('response', (r) => { if (r.status() >= 400) console.log('HTTP', r.status(), r.url().slice(0, 160)); });
await page.goto('http://127.0.0.1:8788/?theme=light#11.5/39.72/-104.98', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForFunction(() => window.sheetsReady && window.sheetsMap && window.sheetsMap.areTilesLoaded(), null, { timeout: 90000 }).catch(() => console.log('NOT SETTLED'));
await page.waitForTimeout(3000);
const info = await page.evaluate(() => {
  const map = window.sheetsMap;
  const canvas = document.querySelector('canvas');
  return {
    ready: window.sheetsReady,
    zoom: map?.getZoom(), center: map?.getCenter(),
    canvas: canvas ? [canvas.width, canvas.height, canvas.clientWidth, canvas.clientHeight] : null,
    sources: Object.keys(map?.getStyle()?.sources || {}),
    layers: (map?.getStyle()?.layers || []).length,
    features: (() => { try { return map.queryRenderedFeatures().length; } catch (e) { return String(e); } })(),
    webgl: (() => { const c = document.createElement('canvas'); return !!c.getContext('webgl2'); })(),
  };
});
console.log(JSON.stringify(info, null, 1));
await page.screenshot({ path: 'qa/437-january/probe2.png' });
await browser.close();
