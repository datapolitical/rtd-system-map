// Probe3: is the 38-label instance held off by the search pill keepout, or by the key?
import { chromium, devices } from '@playwright/test';
const BASE = 'http://127.0.0.1:8788';
const phone = { ...devices['iPhone 14'], browserName: 'chromium' };
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ ...phone, viewport: { width: 375, height: 844 }, colorScheme: 'light', serviceWorkers: 'block' });
const page = await ctx.newPage();
await page.goto(`${BASE}/?theme=light&qa=1#14/39.7536/-105.00067`);
await page.waitForFunction(() => window.sheetsReady && window.sheetsMap && !window.sheetsMap.isMoving() && window.sheetsMap.loaded(), null, { timeout: 90000 });
await page.waitForTimeout(1500);
const q = () => page.evaluate(() => {
  const m = window.sheetsMap;
  const ids = m.getStyle().layers.map((l) => l.id).filter((id) => /^bus-number-3$/.test(id));
  const feats = m.queryRenderedFeatures([[300, 60], [360, 210]], { layers: ids });
  return { slot: document.querySelector('#key')?.dataset.slot, labels: feats.map((f) => f.properties.label) };
});
console.log('normal (key wherever prod puts it):', JSON.stringify(await q()));
await page.screenshot({ path: 'qa/.scratch/fix431b/probe3-normal-top.png', clip: { x: 290, y: 50, width: 85, height: 170 }, scale: 'css' });
// keepout cells only below y=90 (drop the search pill band cells, keep the rest)
await page.evaluate(() => {
  const m = window.sheetsMap;
  const s = m.getSource('keep-off-controls');
  const data = s.serialize ? null : null;
  // rebuild from current data via _data if available
  const cur = s._data ?? s.serialize?.()?.data;
  const feats = (cur?.features ?? []).filter((f) => { const p = m.project(f.geometry.coordinates); return p.y >= 90; });
  s.setData({ type: 'FeatureCollection', features: feats });
  window.__kept = feats.length;
});
await page.waitForTimeout(2000);
console.log('keepout without top band:', JSON.stringify(await q()));
await page.screenshot({ path: 'qa/.scratch/fix431b/probe3-nopill-top.png', clip: { x: 290, y: 50, width: 85, height: 170 }, scale: 'css' });
await browser.close();
