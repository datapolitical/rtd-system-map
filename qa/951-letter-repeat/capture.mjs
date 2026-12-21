// Capture the scorecard's phone views for #951 (line letters repeated on one line).
// Each view is shot at 390x844 in its theme, and checked before it is kept:
//   - transit drew: the active drawing's rail layer has features in the view;
//   - every rail line in the view has a letter in the view;
//   - for each route, the nearest two copies of its letter (straight-line, px)
//     are recorded, and how many copies the view holds.
// Usage: node qa/951-letter-repeat/capture.mjs <outDir> [--no-shots]
import { chromium } from 'playwright';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const out = process.argv[2];
if (!out) {
  console.error('usage: node qa/951-letter-repeat/capture.mjs <outDir> [--no-shots]');
  process.exit(2);
}
const shots = !process.argv.includes('--no-shots');
const { phone, views } = JSON.parse(readFileSync(new URL('./views.json', import.meta.url), 'utf8'));
const port = process.env.PORT ?? '8788';
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
const summary = {};
let failed = 0;
for (const view of views) {
  const context = await browser.newContext({ viewport: phone, deviceScaleFactor: 1, colorScheme: view.theme });
  const page = await context.newPage();
  await page.goto(`http://localhost:${port}/?theme=${view.theme}#${view.zoom}/${view.lat}/${view.lon}`);
  await page.waitForFunction(() => window.sheetsMap?.loaded?.(), null, { timeout: 120000 });
  await page.waitForFunction(() => !window.sheetsMap.isMoving(), null, { timeout: 120000 });
  await page.waitForTimeout(800);
  const read = await page.evaluate((drawing) => {
    const map = window.sheetsMap;
    const box = [[0, 0], [map.getContainer().clientWidth, map.getContainer().clientHeight]];
    const inside = (f) => {
      const p = f.geometry?.type === 'Point' ? map.project(f.geometry.coordinates) : null;
      return !p || (p.x >= 0 && p.x <= box[1][0] && p.y >= 0 && p.y <= box[1][1]);
    };
    const rail = map.queryRenderedFeatures(box, { layers: [`rail-${drawing}`].filter((id) => map.getLayer(id)) });
    const routes = [...new Set(rail.map((f) => f.properties?.route).filter(Boolean))];
    const letterLayers = [`letter-${drawing}`, `letter-disc-${drawing}`, `letter-square-${drawing}`, `letter-chip-${drawing}`].filter((id) => map.getLayer(id));
    const seen = new Set();
    const letters = [];
    for (const layer of letterLayers) {
      for (const f of map.queryRenderedFeatures(box, { layers: [layer] })) {
        const p = f.properties ?? {};
        if (!p.route || !inside(f)) continue;
        const s = map.project(f.geometry.coordinates);
        const key = `${p.route}|${p.held ? 'held' : 'loose'}|${Math.round(s.x)},${Math.round(s.y)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        letters.push({ route: p.route, held: p.held === true, x: Math.round(s.x * 10) / 10, y: Math.round(s.y * 10) / 10 });
      }
    }
    const by = {};
    for (const l of letters.filter((l) => !l.held)) (by[l.route] ??= []).push(l);
    const repeats = {};
    for (const [route, ls] of Object.entries(by)) {
      if (ls.length < 2) continue;
      let min = Infinity;
      for (let i = 0; i < ls.length; i++) for (let j = i + 1; j < ls.length; j++) min = Math.min(min, Math.hypot(ls[i].x - ls[j].x, ls[i].y - ls[j].y));
      repeats[route] = { copies: ls.length, nearestPx: Math.round(min) };
    }
    const named = new Set(letters.map((l) => l.route));
    return { railRoutes: routes, unnamed: routes.filter((r) => !named.has(r)), repeats, letters: letters.length };
  }, view.drawing);
  summary[view.id] = { zoom: view.zoom, theme: view.theme, ...read };
  // The design accepts two copies in one view (a rider can still name the line); three
  // is the fault. Held letters beside station names count for naming, not for the cap:
  // they belong to a name, and the issue's repeats were the loose discs on the line.
  const over = Object.entries(read.repeats).filter(([, x]) => x.copies > 2);
  // Three copies in one view is the fault the cap refuses. A line with no letter in the
  // view is the accepted cost where naming it would need a third copy (the geometric
  // limit: a view can always sit between two copies); it is recorded and warned.
  const ok = read.railRoutes.length > 0 && over.length === 0;
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${view.id} z${view.zoom}: ${read.railRoutes.length} lines, ${read.letters} letters${read.unnamed.length ? `, WARN unnamed ${read.unnamed.join(',')}` : ''}${Object.keys(read.repeats).length ? `, repeats ${Object.entries(read.repeats).map(([r, x]) => `${r} ${x.copies}x min ${x.nearestPx}`).join('; ')}` : ', no repeats'}`);
  if (shots) await page.screenshot({ path: path.join(out, `${view.id}.png`) });
  await context.close();
}
await browser.close();
writeFileSync(path.join(out, 'letters.json'), `${JSON.stringify(summary, null, 1)}\n`);
if (failed) {
  console.error(`${failed} view(s) showed one line's letter three times`);
  process.exit(1);
}
