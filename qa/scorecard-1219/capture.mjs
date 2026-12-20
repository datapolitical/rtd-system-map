// Capture the frozen qa/606-rubric view set against the LIVE site for the 2026-12-19 scorecard.
// 390 x 844 CSS px, Chromium (software rendering), light and dark, 1x CSS pixels like the 606 set.
// Reads ../606-rubric/set.json (never modifies it); writes views/ and manifest.json here.
// Run: node qa/scorecard-1219/capture.mjs [--only id,id]
import { chromium } from '@playwright/test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { goTo } from '../screen/inpage.mjs';
import { stubAnalytics } from '../lib/analytics.mjs';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? fallback : process.argv[i + 1]; };
const outDir = here('./');
const url = arg('url', (process.env.RTD_SITE_URL || 'https://map.chrisfnicholson.com')).replace(/\/$/, '');
const only = arg('only')?.split(',');
const { items } = JSON.parse(await readFile(here('../606-rubric/set.json'), 'utf8'));
const picked = items.filter((it) => !only || only.includes(it.id));

const deploy = await fetch(`${url}/deploy-manifest.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null);

const browser = await chromium.launch({
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const captured = {};
const errorsBy = {};
try {
  await mkdir(here('./views/'), { recursive: true });
  for (const theme of ['dark', 'light']) {
    const group = picked.filter((it) => it.theme === theme);
    if (!group.length) continue;
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 1,
      isMobile: true,
      hasTouch: true,
      serviceWorkers: 'block',
      colorScheme: theme,
    });
    const page = await context.newPage();
    await stubAnalytics(page);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${url}/?theme=${theme}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.sheetsReady && Boolean(window.sheetsMap), null, { timeout: 120_000 });
    await page.waitForFunction(() => !document.querySelector('#poster'), null, { timeout: 120_000 });
    await page.waitForFunction(() => { const m = window.sheetsMap; return !m.isMoving() && m.isStyleLoaded() && m.areTilesLoaded(); }, null, { timeout: 120_000 });
    for (const item of group) {
      errorsBy[item.id] = errors.length;
      const actual = await page.evaluate(goTo, { ...item.camera, expectId: null });
      const drawing = await page.evaluate((ids) => ids.find((id) => window.sheetsMap.getLayer(`name-${id}`)?.minzoom < 24) ?? null, await page.evaluate(() => [...window.sheetsZooms.ids]));
      // Park the pointer off the map so no hover card is frozen into the picture.
      await page.mouse.move(2, 840);
      const file = item.file.replace(/^views\//, 'views/');
      await page.screenshot({ path: here(`./${file}`) });
      captured[item.id] = { id: item.id, file, theme, kind: item.kind, why: item.why, camera: item.camera, actual, drawing, timedOut: !!actual.timedOut, errors: errors.length, url: `${url}/?theme=${theme}#${item.camera.zoom}/${item.camera.lat}/${item.camera.lon}` };
      console.log(`${item.id}: ${actual.zoom} ${actual.lat.toFixed(5)},${actual.lon.toFixed(5)} drawing ${drawing}${actual.timedOut ? ' TIMED OUT' : ''}`);
    }
    await context.close();
  }
} finally {
  await browser.close();
}
await writeFile(here('./captures.json'), JSON.stringify(captured, null, 1));
const prior = await readFile(here('./manifest.json'), 'utf8').then(JSON.parse).catch(() => null);
const priorViews = prior?.views ?? {};
const merged = { captured: new Date().toISOString(), site: url, deploy, views: { ...priorViews, ...captured } };
await writeFile(here('./manifest.json'), JSON.stringify(merged, null, 1));
console.log(`captured ${Object.keys(captured).length} views into ${outDir}views (site build ${deploy?.commit ?? 'unknown'})`);
