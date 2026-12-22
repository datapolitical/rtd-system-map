// #1120: captures for the two tap fixes, before and after the bundle.
// Usage: node qa/1120-taps/capture.mjs <before|after>
// Serves public/ on PORT (8788) and taps, on a 390x844 phone in both themes:
//   - the Wade Blank Civic Center hall at z13 (was: a bus street's routes)
//   - the 17th St & Arapahoe St stop-letter label at z14 (was: 17th St & Curtis St)
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const label = process.argv[2];
if (!['before', 'after'].includes(label)) { console.error('usage: capture.mjs <before|after>'); process.exit(2); }
const root = path.resolve(import.meta.dirname, '../..');
const out = path.join(import.meta.dirname, label);
fs.mkdirSync(out, { recursive: true });
const port = Number(process.env.PORT || 8788);
const server = spawn(process.execPath, [path.join(root, 'qa/perf/serve-range.mjs'), path.join(root, 'public'), String(port)], { stdio: ['ignore', 'ignore', 'ignore'] });
const stop = () => { try { server.kill('SIGTERM'); } catch {} };
process.on('exit', stop);
await new Promise((r) => setTimeout(r, 1000));

const browser = await chromium.launch({ headless: true, args: ['--use-angle=metal'] });
const base = `http://127.0.0.1:${port}`;
const spots = [
  { name: 'civic-hall-z13', z: 13, lat: 39.74106, lon: -104.9868, layer: 'hall-2.5' },
  { name: 'arapahoe-stop-z14', z: 14, lat: 39.75308, lon: -105.00055, layer: 'group-stop-3', stopName: '17th St & Arapahoe St' },
];
for (const theme of ['light', 'dark']) {
  for (const spot of spots) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true, colorScheme: theme });
    const page = await ctx.newPage();
    await page.goto(`${base}/?theme=${theme}#${spot.z}/${spot.lat}/${spot.lon}`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.sheetsReady, null, { timeout: 60000 });
    await page.waitForTimeout(1500);
    const at = await page.evaluate(([layer, stopName]) => {
      const m = window.sheetsMap;
      const f = m.queryRenderedFeatures({ layers: [layer] }).find((f) => !stopName || f.properties.name === stopName);
      if (!f) return null;
      const g = f.geometry;
      let c;
      if (g.type === 'Point') c = g.coordinates;
      else if (g.type === 'Polygon') {
        const xs = g.coordinates[0].map((p) => p[0]), ys = g.coordinates[0].map((p) => p[1]);
        c = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
      } else {
        const pts = g.type === 'LineString' ? g.coordinates : g.coordinates.flat();
        c = pts[Math.floor(pts.length / 2)];
      }
      const p = m.project(c);
      return { x: p.x, y: p.y };
    }, [spot.layer, spot.stopName ?? null]);
    if (!at) { console.log(`${spot.name} ${theme}: no target`); await ctx.close(); continue; }
    await page.touchscreen.tap(at.x, at.y);
    await page.waitForTimeout(1200);
    await page.evaluate(() => window.sheetsMap?.triggerRepaint?.());
    await page.screenshot({ path: path.join(out, `${spot.name}-${theme}.png`) });
    const card = await page.evaluate(() => { const c = document.querySelector('#card'); return c.hidden ? null : { title: c.querySelector('#card-title')?.textContent, text: c.textContent.slice(0, 120) }; });
    console.log(`${spot.name} ${theme} @${at.x.toFixed(0)},${at.y.toFixed(0)} -> ${JSON.stringify(card)}`);
    await ctx.close();
  }
}
await browser.close();
stop();
