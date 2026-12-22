// #1209, step 2: the same search matrix in Spanish mode.
//
// The interface is Spanish (?lang=es); RTD's names are facts and stay as RTD
// writes them (lang.js). So every query should show the same first row as the
// English run. This walks the real search box in Chromium at a phone's size and
// compares each first row with the one the pure index gives (matrix.mjs).
//
// Run against the dev server: PORT=8788 npm run dev, then
//   node qa/search-check/spanish.mjs

import { chromium } from 'playwright';
import { loadWorld, targetsOf, variantsOf, firstOf, nameOf } from './matrix.mjs';

const base = process.env.RTD_URL ?? 'http://127.0.0.1:8788';
const limit = Number(process.env.LIMIT) || Infinity;

const world = loadWorld();
const { index } = world;
const targets = targetsOf(world).slice(0, limit);
const expectedKey = (item) => {
  if (!item) return '(nothing)';
  if (item.kind === 'route') return `route:${item.e.r.route}`;
  if (item.kind === 'station') return `station:${item.e.s.label || item.e.s.name}`;
  if (item.kind === 'place') return `place:${item.e.p.name}`;
  return `stop:${item.e.p.name}|${item.e.id}`;
};

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  await page.goto(`${base}/?lang=es&theme=light`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean(window.sheetsReady), null, { timeout: 90_000 });
  await page.locator('#search').click();
  await page.locator('#search').fill('Union Station');
  await page.waitForFunction(() => document.querySelectorAll('#finder [role="option"]').length > 0, null, { timeout: 90_000 });
  // Let the stops file, the last to load, settle the list.
  await page.waitForTimeout(3000);

  const counts = {};
  const mismatches = [];
  for (const t of targets) {
    for (const [variant, query] of variantsOf(t.name)) {
      await page.locator('#search').fill(query);
      const shown = await page.$$eval('#finder [role="option"]', (options) => {
        const o = options[0];
        if (!o) return null;
        return {
          group: o.closest('[role="group"]')?.querySelector('.group')?.textContent ?? '',
          main: o.querySelector('.main')?.textContent ?? '',
          sub: o.querySelector('.sub')?.textContent ?? '',
          mark: o.querySelector('.mark i')?.textContent ?? '',
        };
      });
      const key = !shown ? '(nothing)'
        : shown.group === 'Rutas' ? `route:${shown.mark}`
          : shown.group === 'Estaciones' ? `station:${shown.main}`
            : shown.group === 'Lugares' ? `place:${shown.main}`
              : `stop:${shown.main}|${shown.sub.match(/\d{3,}/)?.[0] ?? ''}`;
      const want = expectedKey(firstOf(index, query));
      const kind = variant.split('-')[0] === 'typo' ? 'typo' : variant;
      const bucket = `${t.kind}/${kind}`;
      counts[bucket] ??= { same: 0, all: 0 };
      counts[bucket].all++;
      if (key === want) counts[bucket].same++;
      else mismatches.push({ name: t.name, variant, query, want, shown: key, node: nameOf(firstOf(index, query)) });
    }
  }
  console.log('Spanish first row vs the index:');
  for (const [k, c] of Object.entries(counts).sort(([a], [b]) => a.localeCompare(b))) console.log(`${k}: ${c.same}/${c.all}`);
  console.log(`mismatches: ${mismatches.length}`);
  for (const m of mismatches) console.log(JSON.stringify(m));
  if (mismatches.length) process.exitCode = 1;
} finally {
  await browser.close();
}
