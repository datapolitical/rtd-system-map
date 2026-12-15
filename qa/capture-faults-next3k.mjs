import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
const VIEWS = [
  { id: 'd1f5a15c8a81-dark', url: 'https://rtd-system-map.pages.dev/?theme=dark#9.70/39.56000/-104.95000' },
  { id: 'd1f5a15c8a81-light', url: 'https://rtd-system-map.pages.dev/?theme=light#9.70/39.56000/-104.95000' },
  { id: 'bfeb2b4ce785-dark', url: 'https://rtd-system-map.pages.dev/?theme=dark#11.90/39.75430/-105.00180' },
  { id: 'bfeb2b4ce785-light', url: 'https://rtd-system-map.pages.dev/?theme=light#11.90/39.75430/-105.00180' },
  { id: '00d688b644e5-dark', url: 'https://rtd-system-map.pages.dev/?theme=dark#12.85/39.76280/-104.99900' },
  { id: '00d688b644e5-light', url: 'https://rtd-system-map.pages.dev/?theme=light#12.85/39.76280/-104.99900' },
];
await mkdir('qa/faults-next3k-capture', { recursive: true });
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const out = [];
for (const v of VIEWS) {
  const theme = v.url.includes('theme=light') ? 'light' : 'dark';
  const ctx = await browser.newContext({ viewport: { width: 402, height: 874 }, deviceScaleFactor: 2, colorScheme: theme, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  await page.goto(v.url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.sheetsReady && window.sheetsMap, null, { timeout: 120000 });
  await page.waitForFunction(() => { const m = window.sheetsMap; return !m.isMoving() && m.areTilesLoaded(); }, null, { timeout: 120000 });
  await page.waitForTimeout(2000);
  const info = await page.evaluate(() => {
    const m = window.sheetsMap;
    const layers = m.getStyle().layers.map((l) => l.id);
    const transit = layers.filter((id) => /bus-|rail|line/.test(id));
    let transitFeats = 0; const names = [];
    for (const id of transit) { try { const fs = m.queryRenderedFeatures({ layers: [id] }); transitFeats += fs.length; } catch {} }
    for (const id of layers.filter((x) => /name|label|place|station|stop/.test(x))) {
      try { for (const f of m.queryRenderedFeatures({ layers: [id] })) { const p = f.properties ?? {}; const t = p.name ?? p.text ?? p.label; if (t) names.push({ layer: id, text: String(t), props: p }); } } catch {}
    }
    return { zoom: m.getZoom(), centre: m.getCenter(), transitLayers: transit.length, transitFeats, names: names.slice(0, 80) };
  });
  if (!(info.transitFeats > 0)) throw new Error(`${v.id}: transitFeats=${info.transitFeats} not >0`);
  await page.screenshot({ path: `qa/faults-next3k-capture/${v.id}.png` });
  out.push({ ...v, ...info });
  console.log(v.id, 'transitFeats', info.transitFeats, 'zoom', info.zoom);
  await ctx.close();
}
await writeFile('qa/faults-next3k-capture/info.json', JSON.stringify(out, null, 2));
await browser.close();
console.log('done', out.length);
