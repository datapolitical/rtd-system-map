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

const gl = process.platform === 'darwin' ? ['--use-angle=metal'] : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
const browser = await chromium.launch({ headless: true, args: gl });
const base = `http://127.0.0.1:${port}`;
const fails = [];
const spots = [
  { name: 'civic-hall-z13', z: 13, lat: 39.74106, lon: -104.9868, layer: 'hall-' },
  { name: 'arapahoe-stop-z14', z: 14, lat: 39.75308, lon: -105.00055, layer: 'group-stop-', stopName: '17th St & Arapahoe St' },
];
for (const theme of ['light', 'dark']) {
  for (const spot of spots) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true, colorScheme: theme });
    const page = await ctx.newPage();
    await page.goto(`${base}/?theme=${theme}#${spot.z}/${spot.lat}/${spot.lon}`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.sheetsReady, null, { timeout: 60000 });
    await page.waitForFunction(() => window.sheetsMap?.areTilesLoaded?.(), null, { timeout: 60000 }).catch(() => {});
    await page.waitForTimeout(1500);
    // The drawing for this zoom loads with the tiles: ask again until the feature is drawn.
    let at = null;
    for (let tries = 0; tries < 30 && !at; tries++) {
      at = await page.evaluate(([layer, stopName]) => {
      const m = window.sheetsMap;
      const f = m.queryRenderedFeatures().find((f) => f.layer.id.startsWith(layer) && !f.layer.id.startsWith(`${layer}edge`) && !f.layer.id.startsWith(`${layer}label`) && (!stopName || f.properties.name === stopName));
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
      if (!at) await page.waitForTimeout(500);
    }
    if (!at) { console.log(`${spot.name} ${theme}: no target`); fails.push(`${spot.name} ${theme}: no target drawn`); await ctx.close(); continue; }
    await page.touchscreen.tap(at.x, at.y);
    await page.waitForTimeout(1200);
    await page.evaluate(() => window.sheetsMap?.triggerRepaint?.());
    await page.screenshot({ path: path.join(out, `${spot.name}-${theme}.png`) });
    const card = await page.evaluate(() => {
      const c = document.querySelector('#card');
      const dep = c.querySelector('.departures');
      return { hidden: c.hidden, title: c.querySelector('#card-title')?.textContent ?? '',
        routeChips: c.querySelectorAll('button[data-route]').length,
        departures: Boolean(dep && !dep.hidden),
        text: c.hidden ? '' : c.textContent.replace(/\s+/g, ' ').slice(0, 140),
        transit: window.sheetsMap.queryRenderedFeatures().filter((f) => /station|stop|rail|bus|letter|hall/.test(f.layer.id)).length };
    });
    console.log(`${spot.name} ${theme} @${at.x.toFixed(0)},${at.y.toFixed(0)} -> ${JSON.stringify(card)}`);
    if (card.transit <= 0) fails.push(`${spot.name} ${theme}: no transit drawn`);
    if (spot.name === 'civic-hall-z13') {
      // A hall opens something a rider can use: its station card or a stop card with routes,
      // never the old "Bus station" dead end with no routes or departures (#1120).
      if (card.hidden || card.routeChips === 0) fails.push(`${spot.name} ${theme}: hall card has no routes (${card.title})`);
      if (!card.departures) fails.push(`${spot.name} ${theme}: hall card shows no departures`);
    } else if (!card.title.includes('Arapahoe')) fails.push(`${spot.name} ${theme}: opened ${card.title}, not Arapahoe`);
    await ctx.close();
  }
}
await browser.close();
stop();
if (fails.length) { console.error(`FAILED:\n${fails.join('\n')}`); process.exit(1); }
console.log('captures and assertions passed');
