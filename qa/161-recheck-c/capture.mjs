// #161 recheck C: the last parked fault still without a current-map verdict,
// #82 (readable bus geometry on the street graph). Real build data, phone
// viewport, light and dark. Every shot is a place the issue or its comments
// name, not a synthetic position.
// node qa/161-recheck-c/capture.mjs [base-url]
import { chromium } from '@playwright/test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { execSync } from 'node:child_process';
import path from 'node:path';

const BASE = (process.argv[2] ?? 'http://127.0.0.1:8788').replace(/\/$/, '');
const OUT = path.dirname(new URL(import.meta.url).pathname);
const VIEWPORT = { width: 390, height: 844 };
const DSF = 2;

const shots = [
  // Opening view: context only, not a fault place.
  { name: 'a-opening', page: '/', hash: '' },
  // #82 body: ramp circles and interchanges. Federal Blvd at Colfax, the
  // I-25/Colfax interchange and Federal at I-70.
  { name: 'r82-federal-colfax-z14-39.7405_-105.0252', hash: '#14/39.7405/-105.0252' },
  { name: 'r82-federal-colfax-z16-39.7405_-105.0252', hash: '#16/39.7405/-105.0252' },
  { name: 'r82-colfax-i25-z14-39.7403_-104.9900', hash: '#14/39.7403/-104.9900' },
  { name: 'r82-colfax-i25-z16-39.7403_-104.9900', hash: '#16/39.7403/-104.9900' },
  { name: 'r82-federal-i70-z14-39.7848_-105.0252', hash: '#14/39.7848/-105.0252' },
  { name: 'r82-federal-i70-z16-39.7848_-105.0252', hash: '#16/39.7848/-105.0252' },
  // #82 terminals: Civic Center and Union Station halls, and the FreeRide
  // loop beside Civic Center (the old "FreeRide blob").
  { name: 'r82-civic-center-z14-39.7406_-104.9868', hash: '#14/39.7406/-104.9868' },
  { name: 'r82-civic-center-z16-39.7406_-104.9868', hash: '#16/39.7406/-104.9868' },
  { name: 'r82-civic-freeride-z15-39.7404_-104.9875', hash: '#15/39.7404/-104.9875' },
  { name: 'r82-union-z14-39.7542_-105.0017', hash: '#14/39.7542/-105.0017' },
  { name: 'r82-union-z16-39.7542_-105.0017', hash: '#16/39.7542/-105.0017' },
  { name: 'r82-union-z17-39.7542_-105.0017', hash: '#17/39.7542/-105.0017' },
  // #82 terminal halls outside downtown: Downtown Boulder Station.
  { name: 'r82-boulder-downtown-z14-40.0170_-105.2762', hash: '#14/40.0170/-105.2762' },
  { name: 'r82-boulder-downtown-z16-40.0170_-105.2762', hash: '#16/40.0170/-105.2762' },
  // #82 comment 4's named leftover places: hooks at Park-n-Rides and halls.
  { name: 'r82-arvada-ridge-z12-39.79172_-105.11036', hash: '#12/39.79172/-105.11036' },
  { name: 'r82-route24-end-z12-39.56206_-104.96159', hash: '#12/39.56206/-104.96159' },
  { name: 'r82-union-120x-z12-39.75532_-105.00257', hash: '#12/39.75532/-105.00257' },
  { name: 'r82-jump-loop-z16-40.01431_-105.19872', hash: '#16/40.01431/-105.19872' },
  // #82 comment 4's road jogs the classic map also drew: 8 and NB.
  { name: 'r82-step8-z12-39.78741_-104.98580', hash: '#12/39.78741/-104.98580' },
  { name: 'r82-step-nb-z12-39.96256_-105.51221', hash: '#12/39.96256/-105.51221' },
  // #82 body: terminal loops. The 120's loop at Eastlake / 124th is the one
  // DESIGN.md names (#102), captured at the station.
  { name: 'r82-eastlake-z14-39.9186_-104.9781', hash: '#14/39.9186/-104.9781' },
];

await mkdir(OUT, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const head = execSync('git rev-parse HEAD', { encoding: 'utf8' }).trim();
const meta = JSON.parse(await readFile(new URL('../../public/data/meta.json', import.meta.url), 'utf8'));
const manifest = {
  base: BASE, viewport: VIEWPORT, deviceScaleFactor: DSF,
  commit: head, head, envCommit: process.env.GITHUB_SHA ?? null,
  dataBuilt: meta.built ?? null, captured: new Date().toISOString(), shots: [],
};
try {
  for (const theme of ['light', 'dark']) {
    const context = await browser.newContext({
      viewport: VIEWPORT, deviceScaleFactor: DSF, hasTouch: true, isMobile: true,
      colorScheme: theme, serviceWorkers: 'block',
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    let visits = 0;
    for (const shot of shots) {
      const url = `${BASE}${shot.page ?? '/'}?theme=${theme}&qa=${++visits}${shot.hash}`;
      await page.goto(url);
      await page.waitForFunction(() => window.sheetsReady && window.sheetsAll && window.sheetsMap
        && !window.sheetsMap.isMoving() && window.sheetsMap.loaded()
        && window.sheetsMap.isStyleLoaded() && window.sheetsMap.areTilesLoaded(), null, { timeout: 60_000 });
      await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))));
      await page.waitForFunction(() => !window.sheetsMap.isMoving()
        && window.sheetsMap.isStyleLoaded() && window.sheetsMap.areTilesLoaded(), null, { timeout: 60_000 });
      await page.waitForTimeout(500);
      const file = `${shot.name}-${theme}.png`;
      await page.screenshot({ path: path.join(OUT, file) });
      const facts = await page.evaluate(() => {
        const m = window.sheetsMap, c = m.getCenter();
        return { zoom: m.getZoom(), center: [c.lng, c.lat], size: [innerWidth, innerHeight], errors: [] };
      });
      manifest.shots.push({ ...shot, theme, file, requested: shot.hash || 'opening', actual: facts });
      console.log(`${theme} ${file} -> zoom ${facts.zoom.toFixed(2)} ${facts.center.map((x) => x.toFixed(5)).join(',')}`);
    }
    if (errors.length) manifest.shots.push({ theme, pageErrors: [...new Set(errors)] });
    await context.close();
  }
} finally {
  await browser.close();
}
await writeFile(path.join(OUT, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`wrote ${manifest.shots.length} entries to ${path.join(OUT, 'manifest.json')}`);
