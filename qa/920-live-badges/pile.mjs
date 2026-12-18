// The same real pile, before and after: a recorded real vehicle snapshot
// (qa/fade-review/real-snapshot.json) is injected through the page's own draw path
// (window.sheetsLive.qa.drawSnapshot), so both runs draw identical vehicles at
// identical places. Union Station, z12, 390x844 Chromium, light and dark.
// Run with both dev servers up on this job's ports:
//   node qa/920-live-badges/pile.mjs --tag before
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium, devices } from '@playwright/test';

const BASE = process.env.RTD_DEV_URL || 'http://localhost:8792/';
const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const tag = opt('--tag') ?? 'run';
const OUT = new URL('./', import.meta.url);
const snapshot = JSON.parse(await readFile(new URL('../fade-review/real-snapshot.json', import.meta.url), 'utf8'));
const phone = { ...devices['iPhone 14'] };
delete phone.defaultBrowserType;

const settle = async (page) => {
  await page.waitForFunction(() => window.sheetsMap?.loaded(), null, { timeout: 90_000 }).catch(() => {});
  await page.waitForFunction(() => window.sheetsMap?.isStyleLoaded(), null, { timeout: 90_000 }).catch(() => {});
  await page.evaluate(() => new Promise((r) => window.sheetsMap.once('idle', r)));
};
const onSnapshot = (page) => page.evaluate(() => {
  const d = window.sheetsMap.getSource('live-vehicles')?.serialize().data;
  return (d?.features ?? []).every((f) => String(f.properties.id).startsWith('frozen-'));
});

await mkdir(new URL('./shots/', OUT), { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const manifest = [];
for (const theme of ['light', 'dark']) {
  const context = await browser.newContext({ ...phone, browserName: 'chromium', colorScheme: theme });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${BASE}?qa=1#12/39.7543/-105.0018?mode=live`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean(window.sheetsMap), null, { timeout: 90_000 });
  await page.waitForFunction(() => document.querySelector('#live-button')?.getAttribute('aria-pressed') === 'true', null, { timeout: 60_000 });
  await page.waitForFunction(() => Boolean(window.sheetsLive?.qa?.drawSnapshot), null, { timeout: 60_000 });
  await settle(page);
  let taken = false, drawn = null;
  for (let attempt = 0; attempt < 6 && !taken; attempt++) {
    await page.evaluate((d) => window.sheetsLive.qa.drawSnapshot(d), snapshot.data);
    await settle(page);
    if (!(await onSnapshot(page))) continue; // a real feed poll overwrote the fixture: inject again
    drawn = await page.evaluate(() => {
      const map = window.sheetsMap;
      return map.querySourceFeatures('live-vehicles').map((f) => {
        const { x, y } = map.project(f.geometry.coordinates);
        return { id: f.properties.id, route: f.properties.route, mode: f.properties.mode, x: Math.round(x), y: Math.round(y), plain: f.properties.plain ?? null };
      });
    });
    const buf = await page.screenshot({ scale: 'css' });
    if (!(await onSnapshot(page))) continue;
    const file = `shots/pile-${tag}-${theme}.png`;
    await writeFile(new URL(file, OUT), buf);
    manifest.push({ tag, theme, file, errors, drawn, camera: await page.evaluate(() => ({ zoom: window.sheetsMap.getZoom(), center: window.sheetsMap.getCenter().toArray() })) });
    taken = true;
  }
  if (!taken) throw new Error(`the snapshot was overwritten before a shot (${theme})`);
  console.log(`${tag} ${theme}: ${drawn.length} drawn, ${drawn.filter((v) => v.plain).length} without text, errors=${errors.length}`);
  await context.close();
}
await browser.close();
const prior = await readFile(new URL('./pile-manifest.json', OUT), 'utf8').then(JSON.parse).catch(() => []);
await writeFile(new URL('./pile-manifest.json', OUT), JSON.stringify([...prior.filter((p) => !manifest.some((m) => m.tag === p.tag && m.theme === p.theme)), ...manifest], null, 2) + '\n');
