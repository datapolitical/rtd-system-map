// Capture the frozen whole-view set (qa/606-rubric/set.json) from a local server, one rider.png per
// view at 390 x 844 CSS px (DESIGN.md, "The views"), Chromium software rendering. This is a capture
// tool, not a check: it writes the pictures the rubric judge will see and records the settled camera.
//   PORT=8788 node qa/606-rubric/capture.mjs [--dir qa/606-rubric] [--url http://127.0.0.1:8788]
import { chromium } from '@playwright/test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { goTo } from '../screen/inpage.mjs';
import { stubAnalytics } from '../lib/analytics.mjs';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? fallback : process.argv[i + 1]; };
const dir = arg('dir', here('./')).replace(/\/$/, '');
const url = arg('url', `http://127.0.0.1:${process.env.PORT ?? 8788}`).replace(/\/$/, '');
const { items } = JSON.parse(await readFile(`${dir}/set.json`, 'utf8'));

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const captured = {};
try {
  await mkdir(`${dir}/views`, { recursive: true });
  for (const theme of ['dark', 'light']) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, serviceWorkers: 'block', colorScheme: theme });
    const page = await context.newPage();
    await stubAnalytics(page);
    await page.goto(`${url}/?theme=${theme}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.sheetsReady && Boolean(window.sheetsMap), null, { timeout: 120_000 });
    await page.waitForFunction(() => !document.querySelector('#poster'), null, { timeout: 120_000 });
    await page.waitForFunction(() => { const m = window.sheetsMap; return !m.isMoving() && m.isStyleLoaded() && m.areTilesLoaded(); }, null, { timeout: 120_000 });
    for (const item of items.filter((it) => it.theme === theme)) {
      const actual = await page.evaluate(goTo, { ...item.camera, expectId: null });
      const drawing = await page.evaluate((ids) => ids.find((id) => window.sheetsMap.getLayer(`name-${id}`)?.minzoom < 24) ?? null, await page.evaluate(() => [...window.sheetsZooms.ids]));
      // Park the pointer off the map so a hover card from an earlier view is not frozen into the picture.
      await page.mouse.move(2, 840);
      await page.screenshot({ path: `${dir}/${item.file}` });
      captured[item.id] = { file: item.file, theme, camera: item.camera, actual, drawing, timedOut: !!actual.timedOut };
      console.log(`${item.id}: ${actual.zoom} ${actual.lat.toFixed(5)},${actual.lon.toFixed(5)} drawing ${drawing}`);
    }
    await context.close();
  }
} finally {
  await browser.close();
}
const set = JSON.parse(await readFile(`${dir}/set.json`, 'utf8'));
set.items = set.items.map((it) => ({ ...it, ...(captured[it.id] ? { drawing: captured[it.id].drawing, actual: captured[it.id].actual } : {}) }));
set.captured = new Date().toISOString();
await writeFile(`${dir}/set.json`, JSON.stringify(set, null, 1));
await writeFile(`${dir}/captures.json`, JSON.stringify(captured, null, 1));
console.log(`captured ${Object.keys(captured).length} views into ${dir}/views`);
