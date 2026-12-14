// #161 recheck A: fresh captures of the current map at / (and the /zoom/ path
// Pages still answers with the same page). Real build data, phone viewport,
// light and dark. No synthetic positions: every shot is an issue-named place.
// node qa/161-recheck-a/capture.mjs [base-url]
import { chromium } from '@playwright/test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { execSync } from 'node:child_process';
import path from 'node:path';

const BASE = (process.argv[2] ?? 'http://127.0.0.1:8788').replace(/\/$/, '');
const OUT = path.dirname(new URL(import.meta.url).pathname);
const VIEWPORT = { width: 390, height: 844 };
const DSF = 2;

const shots = [
  // A / G: opening view, numbers at a glance
  { name: 'a-opening', page: '/', hash: '' },
  { name: 'a-zoom-path-opening', page: '/zoom/', hash: '' },
  // #6 Civic Center terminal: the real location from facilities.geojson
  { name: 'f6-civiccenter-z16-39.7411_-104.9868', hash: '#16/39.7411/-104.9868' },
  { name: 'f6-civiccenter-z14-39.7411_-104.9868', hash: '#14/39.7411/-104.9868' },
  // #6's six phone-review findings, at the places #42 names (Comedy Works,
  // Nine Mile, Union Station) so the older bullets are checked, not assumed.
  { name: 'f6-15th-comedy-z17-39.7480_-104.9985', hash: '#17/39.7480/-104.9985' },
  { name: 'f6-ninemile-z16-39.6590_-104.8446', hash: '#16/39.6590/-104.8446' },
  { name: 'f6-union-z16-39.7530_-105.0005', hash: '#16/39.7530/-105.0005' },
  // #6 I-25 / 38th-Fox ramps: the old frame at -105.0040 sat west of the
  // express strands, so the split is captured here at 38th & Fox itself, and at
  // the 31st Street squiggle the issue names.
  { name: 'f6-i25-38thfox-z15-39.7760_-105.0040', hash: '#15/39.7760/-105.0040' },
  { name: 'f6-i25-38thfox-z16-39.7760_-105.0040', hash: '#16/39.7760/-105.0040' },
  { name: 'f6-i25-38thfox-ramps-z14-39.7760_-104.9880', hash: '#14/39.7760/-104.9880' },
  { name: 'f6-i25-38thfox-ramps-z15-39.7760_-104.9880', hash: '#15/39.7760/-104.9880' },
  { name: 'f6-i25-38thfox-ramps-z16-39.7760_-104.9880', hash: '#16/39.7760/-104.9880' },
  { name: 'f6-i25-31st-z15-39.7640_-104.9920', hash: '#15/39.7640/-104.9920' },
  { name: 'f6-i25-31st-z16-39.7640_-104.9920', hash: '#16/39.7640/-104.9920' },
  // #6 Colorado Mills, 17 + GS: the mall frame above, plus the shared corridor
  // where the frequent 17 and peak GS run together (route data, not a guess).
  { name: 'f6-coloradomills-z15-39.7440_-105.2220', hash: '#15/39.7440/-105.2220' },
  { name: 'f6-coloradomills-z16-39.7440_-105.2220', hash: '#16/39.7440/-105.2220' },
  { name: 'f6-coloradomills-17gs-z14-39.7463_-105.2090', hash: '#14/39.7463/-105.2090' },
  { name: 'f6-coloradomills-17gs-z15-39.7463_-105.2090', hash: '#15/39.7463/-105.2090' },
  { name: 'f6-coloradomills-17gs-z16-39.7463_-105.2090', hash: '#16/39.7463/-105.2090' },
  // #6 I-25 triangle
  { name: 'f6-i25triangle-z14-39.6800_-104.9400', hash: '#14/39.6800/-104.9400' },
  // #7 numbers: opening, downtown z12 and z14
  { name: 'g7-downtown-z12-39.7500_-104.9900', hash: '#12/39.7500/-104.9900' },
  { name: 'g7-downtown-z14-39.7500_-104.9900', hash: '#14/39.7500/-104.9900' },
  // #34 hourly 120 vs arterial, and central Denver z14
  { name: 'c34-z13-39.9146_-105.020', hash: '#13/39.9146/-105.020' },
  { name: 'c34-z14-39.9146_-105.020', hash: '#14/39.9146/-105.020' },
  { name: 'c34-z14-39.7400_-104.9700', hash: '#14/39.7400/-104.9700' },
  // #100 483 at Lincoln Station (z17 clamps to the map maximum)
  { name: 'd100-483-z17-39.5448_-104.8698', hash: '#17/39.5448/-104.8698' },
  { name: 'd100-483-z16-39.5448_-104.8698', hash: '#16/39.5448/-104.8698' },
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
