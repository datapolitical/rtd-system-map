// Nightly 2026-12-15 key 99ee25415814: LIVE site capture at the detector view
// (dark, z9.3583, centre 39.79534,-105.01159, 390x844). transit>0 gate.
// Usage: node mac-checks/nightly-1215/cap-live.mjs <outdir>
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
const out = process.argv[2] ?? 'qa/nightly-1215';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ browserName: 'chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, colorScheme: 'dark', serviceWorkers: 'block' });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto('https://map.chrisfnicholson.com/?theme=dark&qa=nightly1215live#9.3583/39.79534/-105.01159');
await page.waitForFunction(() => window.sheetsReady && window.sheetsAll && window.sheetsMap && !window.sheetsMap.isMoving() && window.sheetsMap.isStyleLoaded() && window.sheetsMap.areTilesLoaded(), null, { timeout: 90000 });
await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))));
await page.waitForTimeout(2500);
const facts = await page.evaluate(() => {
  const m = window.sheetsMap;
  const layers = (m.getStyle()?.layers ?? []).map((l) => l.id).filter((id) => /^rail-\d/.test(id) && !id.includes('rim'));
  const transit = m.queryRenderedFeatures({ layers }).length;
  const chipLayers = (m.getStyle()?.layers ?? []).map((l) => l.id).filter((id) => id.startsWith('letter-chip'));
  const chipRendered = chipLayers.flatMap((id) => { try { return m.queryRenderedFeatures({ layers: [id] }).map((f) => f.properties); } catch { return []; } });
  return { zoom: m.getZoom(), center: [m.getCenter().lat, m.getCenter().lng], transit, chipRendered: chipRendered.slice(0, 10), errors: undefined };
});
await page.screenshot({ path: `${out}/live-chip-dark.png` });
console.log('live', JSON.stringify(facts), 'errors', errors.slice(0, 5));
writeFileSync(`${out}/live-facts.json`, JSON.stringify({ facts, errors: errors.slice(0, 8) }, null, 1));
await browser.close();
if (facts.transit <= 0) process.exit(3);
