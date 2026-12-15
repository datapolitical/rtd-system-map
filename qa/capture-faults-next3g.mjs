import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
const VIEWS = [
  { id: 'd9dc6540129e-dark', url: 'https://rtd-system-map.pages.dev/?theme=dark#10.90/39.97203/-105.23728' },
  { id: 'd9dc6540129e-light', url: 'https://rtd-system-map.pages.dev/?theme=light#10.90/39.97203/-105.23728' },
  { id: 'c8918451bbde-dark', url: 'https://rtd-system-map.pages.dev/?theme=dark#9.90/39.98617/-105.23728' },
  { id: 'c8918451bbde-light', url: 'https://rtd-system-map.pages.dev/?theme=light#9.90/39.98617/-105.23728' },
  { id: 'fed96141aec9-dark', url: 'https://rtd-system-map.pages.dev/?theme=dark#10.90/39.81663/-104.91293' },
  { id: 'fed96141aec9-light', url: 'https://rtd-system-map.pages.dev/?theme=light#10.90/39.81663/-104.91293' },
];
await mkdir('qa/faults-next3g-capture', { recursive: true });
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
  await page.screenshot({ path: `qa/faults-next3g-capture/${v.id}.png` });
  out.push({ ...v, ...info });
  console.log(v.id, 'transitFeats', info.transitFeats, 'zoom', info.zoom);
  await ctx.close();
}
await writeFile('qa/faults-next3g-capture/info.json', JSON.stringify(out, null, 2));
await browser.close();
console.log('done', out.length);
