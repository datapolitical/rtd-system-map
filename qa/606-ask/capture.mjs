// Capture the 20 held-out views from qa/606-rubric/set.json as qa/606-ask/view-NN.png,
// 390 x 844 CSS px (DESIGN.md, "The views"), Chromium software rendering, real built data.
// The view's own theme, zoom and place come from the frozen set; nothing about RTD is written here.
// Captures in batches of five, one context per theme in the batch.
//   PORT=8788 node qa/606-ask/capture.mjs [--url http://127.0.0.1:8788]
import { chromium } from '@playwright/test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { goTo } from '../screen/inpage.mjs';
import { stubAnalytics } from '../lib/analytics.mjs';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? fallback : process.argv[i + 1]; };
const url = arg('url', `http://127.0.0.1:${process.env.PORT ?? 8788}`).replace(/\/$/, '');
const set = JSON.parse(await readFile(here('../606-rubric/set.json'), 'utf8'));
const held = new Set(set.split.heldOut);
const views = set.items.filter((it) => held.has(it.id)).sort((a, b) => a.id.localeCompare(b.id));

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const manifest = [];
async function captureBatch(batch, first) {
  for (const theme of ['dark', 'light']) {
    const todo = batch.filter((it) => it.theme === theme);
    if (!todo.length) continue;
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, serviceWorkers: 'block', colorScheme: theme });
    const page = await context.newPage();
    await stubAnalytics(page);
    await page.goto(`${url}/?theme=${theme}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.sheetsReady && Boolean(window.sheetsMap), null, { timeout: 120_000 });
    await page.waitForFunction(() => !document.querySelector('#poster'), null, { timeout: 120_000 });
    await page.waitForFunction(() => { const m = window.sheetsMap; return !m.isMoving() && m.isStyleLoaded() && m.areTilesLoaded(); }, null, { timeout: 120_000 });
    for (const item of todo) {
      const n = views.indexOf(item) + 1;
      const file = `view-${String(n).padStart(2, '0')}.png`;
      const actual = await page.evaluate(goTo, { ...item.camera, expectId: null });
      await page.mouse.move(2, 840);
      await page.screenshot({ path: here(`./${file}`) });
      manifest.push({ view: `view-${String(n).padStart(2, '0')}`, file, id: item.id, theme: item.theme, kind: item.kind, why: item.why, camera: item.camera, drawing: item.drawing, actual, timedOut: !!actual.timedOut });
      console.log(`${file} <- ${item.id}: ${actual.zoom} ${actual.lat.toFixed(5)},${actual.lon.toFixed(5)}` + (actual.timedOut ? ' TIMED OUT' : ''));
    }
    await context.close();
  }
  const done = Math.min(first + batch.length, views.length);
  console.log(`batch ${first + 1}-${done} of ${views.length} done`);
}
try {
  await mkdir(here('./'), { recursive: true });
  for (let i = 0; i < views.length; i += 5) await captureBatch(views.slice(i, i + 5), i);
} finally {
  await browser.close();
}
manifest.sort((a, b) => a.view.localeCompare(b.view));
await writeFile(here('./views.json'), JSON.stringify(manifest, null, 1));
console.log(`captured ${manifest.length} held-out views into qa/606-ask`);
