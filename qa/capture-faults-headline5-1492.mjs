import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
const VIEWS = [
  { id: '9e4139634c94-dark', url: 'https://rtd-system-map.pages.dev/?theme=dark#9.9/39.87303/-104.97971' },
  { id: '9e4139634c94-light', url: 'https://rtd-system-map.pages.dev/?theme=light#9.9/39.87303/-104.97971' },
  { id: '6e29025e2c18-dark', url: 'https://rtd-system-map.pages.dev/?theme=dark#9.9/39.98614/-105.23728' },
  { id: '6e29025e2c18-light', url: 'https://rtd-system-map.pages.dev/?theme=light#9.9/39.98614/-105.23728' },
  { id: 'e7a3b594f083-dark', url: 'https://rtd-system-map.pages.dev/?theme=dark#10.9/39.63266/-104.90612' },
  { id: 'e7a3b594f083-light', url: 'https://rtd-system-map.pages.dev/?theme=light#10.9/39.63266/-104.90612' },
  { id: '766f65129e0b-dark', url: 'https://rtd-system-map.pages.dev/?theme=dark#10.9/39.84475/-104.97971' },
  { id: '766f65129e0b-light', url: 'https://rtd-system-map.pages.dev/?theme=light#10.9/39.84475/-104.97971' },
  { id: 'dab3b78dbddd-dark', url: 'https://rtd-system-map.pages.dev/?theme=dark#9.9/40.01555/-105.31971' },
  { id: 'dab3b78dbddd-light', url: 'https://rtd-system-map.pages.dev/?theme=light#9.9/40.01555/-105.31971' },
];
await mkdir('qa/faults-headline5-1492-capture', { recursive: true });
const browser = await chromium.launch({ args: ['--ignore-gpu-blocklist'] });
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
      try { for (const f of m.queryRenderedFeatures({ layers: [id] })) { const p = f.properties ?? {}; const t = p.name ?? p.text ?? p.label; if (t) names.push({ layer: id, text: String(t) }); } } catch {}
    }
    return { zoom: m.getZoom(), centre: m.getCenter(), transitLayers: transit.length, transitFeats, names: names.slice(0, 100) };
  });
  if (!(info.transitFeats > 0)) throw new Error(`${v.id}: transitFeats=${info.transitFeats} not >0`);
  await page.screenshot({ path: `qa/faults-headline5-1492-capture/${v.id}.png` });
  out.push({ ...v, ...info });
  console.log(v.id, 'transitFeats', info.transitFeats, 'zoom', info.zoom);
  await ctx.close();
}
await writeFile('qa/faults-headline5-1492-capture/info.json', JSON.stringify(out, null, 2));
await browser.close();
console.log('done', out.length);
