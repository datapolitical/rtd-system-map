// Issue #160, zoom 16+ band: real-data 390x844 captures, light+dark.
// Run: node qa/160-z16plus/capture.mjs   (dev server must be on PORT, default 8792)
import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const BASE = (process.env.BASE || `http://127.0.0.1:${process.env.PORT || 8792}`).replace(/\/$/, '');
const OUT = new URL('.', import.meta.url).pathname;
await mkdir(path.join(OUT, 'png'), { recursive: true });

const UNION = [39.7536, -105.00067];
const CIVIC = [39.74106, -104.9868];
const BOULDER = [40.01703, -105.27653];
const AURORA = [39.70874, -104.819113];
const AIRPORT = [39.847176, -104.673861];
const RIDGEGATE = [39.520012, -104.865803];
const MINERAL = [39.579757, -105.025175];
const WHEAT = [39.787969, -105.133354];
const WESTMINSTER = [39.822968, -105.029517];

const shots = [
  // handover 15 -> 16 (drawing 3.5 -> sheet 4) and on to deepest 16.6, Union
  { name: 'union-light-z15.5', c: UNION, z: 15.5, theme: 'light' },
  { name: 'union-light-z15.9', c: UNION, z: 15.9, theme: 'light' },
  { name: 'union-light-z16', c: UNION, z: 16, theme: 'light' },
  { name: 'union-light-z16.3', c: UNION, z: 16.3, theme: 'light' },
  { name: 'union-light-z16.6', c: UNION, z: 16.6, theme: 'light' },
  { name: 'union-dark-z15.9', c: UNION, z: 15.9, theme: 'dark' },
  { name: 'union-dark-z16', c: UNION, z: 16, theme: 'dark' },
  { name: 'union-dark-z16.6', c: UNION, z: 16.6, theme: 'dark' },
  // Civic Center (Wade Blank bus terminal, underground)
  { name: 'civic-light-z16', c: CIVIC, z: 16, theme: 'light' },
  { name: 'civic-light-z16.6', c: CIVIC, z: 16.6, theme: 'light' },
  { name: 'civic-dark-z16', c: CIVIC, z: 16, theme: 'dark' },
  // Downtown Boulder Station
  { name: 'boulder-light-z16', c: BOULDER, z: 16, theme: 'light' },
  { name: 'boulder-light-z16.6', c: BOULDER, z: 16.6, theme: 'light' },
  { name: 'boulder-dark-z16.6', c: BOULDER, z: 16.6, theme: 'dark' },
  // Aurora Metro Center
  { name: 'aurora-light-z16', c: AURORA, z: 16, theme: 'light' },
  { name: 'aurora-light-z16.6', c: AURORA, z: 16.6, theme: 'light' },
  { name: 'aurora-dark-z16', c: AURORA, z: 16, theme: 'dark' },
  // terminals / line ends
  { name: 'airport-light-z16', c: AIRPORT, z: 16, theme: 'light' },
  { name: 'airport-light-z16.6', c: AIRPORT, z: 16.6, theme: 'light' },
  { name: 'airport-dark-z16.6', c: AIRPORT, z: 16.6, theme: 'dark' },
  { name: 'ridgegate-light-z16.6', c: RIDGEGATE, z: 16.6, theme: 'light' },
  { name: 'ridgegate-dark-z16', c: RIDGEGATE, z: 16, theme: 'dark' },
  { name: 'mineral-light-z16.6', c: MINERAL, z: 16.6, theme: 'light' },
  { name: 'wheatridge-light-z16.6', c: WHEAT, z: 16.6, theme: 'light' },
  { name: 'westminster-dark-z16.6', c: WESTMINSTER, z: 16.6, theme: 'dark' },
  // selected rail A at Union, selected bus 15L
  { name: 'union-railA-light-z16.6', c: UNION, z: 16.6, theme: 'light', pick: '/rail/A' },
  { name: 'union-railA-dark-z16.6', c: UNION, z: 16.6, theme: 'dark', pick: '/rail/A' },
  { name: 'union-bus15L-light-z16.6', c: UNION, z: 16.6, theme: 'light', pick: '/bus/15L' },
  { name: 'civic-bus15L-dark-z16.6', c: CIVIC, z: 16.6, theme: 'dark', pick: '/bus/15L' },
];

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const manifest = [];
try {
  for (const s of shots) {
    const t0 = Date.now();
    const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true,
      deviceScaleFactor: 2, colorScheme: s.theme, serviceWorkers: 'block', browserName: 'chromium',
    });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
    await page.addInitScript(() => localStorage.setItem('live', 'off'));
    const hash = `#${s.z}/${s.c[0]}/${s.c[1]}${s.pick ?? ''}`;
    await page.goto(`${BASE}/?theme=${s.theme}${hash}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => { return !!window.sheetsMap; }, null, { timeout: 90000 });
    await page.waitForFunction(() => window.sheetsReady && !window.sheetsMap.isMoving() && window.sheetsMap.areTilesLoaded(), null, { timeout: 90000 }).catch(() => {});
    await page.waitForTimeout(1200);
    await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))));
    const info = await page.evaluate(() => {
      const m = window.sheetsMap;
      const vis = (m.getStyle().layers || []).filter((l) =>
        ['letter-4', 'letter-3.5', 'name-4', 'name-3.5', 'station-4', 'stop-4', 'rail-4', 'bus-4'].includes(l.id) && (l.layout?.visibility ?? 'visible') !== 'none' && (l.minzoom ?? 0) === 0)
        .map((l) => l.id);
      return {
        zoom: m.getZoom(), center: m.getCenter().toArray(), hash: location.hash,
        pick: window.sheetsPick ? { route: window.sheetsPick.route, kind: window.sheetsPick.kind } : null,
        moving: m.isMoving(), tilesLoaded: m.areTilesLoaded(), styleLoaded: m.isStyleLoaded(),
        openGateLayers: vis,
        cardHidden: document.querySelector('#card')?.hidden ?? null,
        cardTitle: document.querySelector('#card-title')?.textContent?.trim() ?? null,
      };
    }).catch((e) => ({ error: e.message }));
    const file = `png/${s.name}.png`;
    await page.screenshot({ path: path.join(OUT, file) });
    manifest.push({ ...s, file, ms: Date.now() - t0, errors: errors.slice(0, 5), ...info });
    console.log(`${s.name} z=${info.zoom} pick=${JSON.stringify(info.pick)} err=${errors.length} ${Date.now() - t0}ms`);
    await ctx.close();
  }
} finally {
  await browser.close();
  await writeFile(path.join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2));
}
const bad = manifest.filter((m) => m.errors?.length || m.error);
console.log(`shots=${manifest.length} withErrors=${bad.length}`);
for (const b of bad) console.log('ERR', b.name, b.error || b.errors);
