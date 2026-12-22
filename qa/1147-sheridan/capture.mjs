// #1147 captures: the place name SHERIDAN at Sheridan, Colorado, where the
// Sheridan station on the W line is about 10 km away, plus the same-place
// controls (UNION STATION, ENGLEWOOD, WESTMINSTER) whose station stands at the
// place and so still says it. Before is HEAD's style, after is this branch's.
// 390x844 at dpr 2, light and dark, Chromium, real RTD data on the local dev
// server. Positions come from the basenames plan, never hardcoded.
// Usage: node qa/1147-sheridan/capture.mjs <before|after>
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { stubAnalytics } from '../lib/analytics.mjs';
import { chromiumArgs } from '../perf/browser-args.mjs';
import { assertTransitDrawn, TRANSIT_LAYER_PREFIXES } from '../journeys/prototype.mjs';

const tag = process.argv[2] ?? 'after';
const here = path.dirname(new URL(import.meta.url).pathname);
const ROOT = path.resolve(here, '../..');
const BASE = (process.env.BASE || 'http://127.0.0.1:8790').replace(/\/$/, '');
const VIEWPORT = { width: 390, height: 844 };

const plan = JSON.parse(await readFile(path.join(ROOT, 'public/data/basenames.json'), 'utf8'));
const at = (text, cls) => {
  const n = plan.names.find((p) => p.text === text && p.cls === cls);
  if (!n) throw new Error(`capture: ${text} (${cls}) is not in the basenames plan`);
  return n.at;
};
const VIEWS = [
  { slug: 'sheridan-z10', text: 'SHERIDAN', cls: 'town', zoom: 10 },
  { slug: 'sheridan-z12', text: 'SHERIDAN', cls: 'town', zoom: 12 },
  { slug: 'union-station-z14', text: 'UNION STATION', cls: 'neighbourhood', zoom: 14 },
  { slug: 'englewood-z12', text: 'ENGLEWOOD', cls: 'town', zoom: 12 },
  { slug: 'westminster-z12', text: 'WESTMINSTER', cls: 'city', zoom: 12 },
].map((v) => ({ ...v, at: at(v.text, v.cls) }));

const settled = (page) => page.waitForFunction(() => {
  const m = window.sheetsMap;
  return window.sheetsReady && m && !m.isMoving() && m.isStyleLoaded() && m.areTilesLoaded();
}, null, { timeout: 120_000 });
const waitHeld = (page) => page.waitForFunction(() => !window.sheetsHeld, null, { timeout: 60_000 }).catch(() => {});

async function transitCount(page) {
  return page.evaluate((prefixes) => {
    const map = window.sheetsMap;
    if (!map) return 0;
    const ids = map.getStyle().layers.map((l) => l.id)
      .filter((id) => prefixes.some((pre) => id.startsWith(pre)) && map.getLayer(id));
    return ids.length ? map.queryRenderedFeatures({ layers: ids }).length : 0;
  }, TRANSIT_LAYER_PREFIXES).catch(() => 0);
}

async function placeNames(page) {
  return page.evaluate(() => {
    const m = window.sheetsMap;
    const ids = m.getStyle().layers.map((l) => l.id).filter((id) => /^place-/.test(id) && m.getLayer(id));
    const names = new Set();
    for (const id of ids) {
      try { for (const f of m.queryRenderedFeatures({ layers: [id] })) if (f.properties?.name) names.add(String(f.properties.name)); } catch {}
    }
    return [...names].sort();
  }).catch(() => []);
}

async function runTheme(browser, theme) {
  const ctx = await browser.newContext({
    viewport: VIEWPORT, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
    browserName: 'chromium', colorScheme: theme, serviceWorkers: 'allow',
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e?.message ?? e)));
  await stubAnalytics(page);
  await page.goto(`${BASE}/?theme=${theme}`, { waitUntil: 'domcontentloaded', timeout: 120_000 });
  await page.waitForFunction(() => window.sheetsReady && Boolean(window.sheetsMap), null, { timeout: 120_000, polling: 100 });
  await page.waitForFunction(() => !document.querySelector('#poster'), null, { timeout: 120_000, polling: 100 }).catch(() => {});
  await waitHeld(page);
  await settled(page);
  const captures = [];
  for (const view of VIEWS) {
    await page.evaluate(({ at, zoom }) => { window.sheetsMap.jumpTo({ center: at, zoom }); }, view);
    await waitHeld(page);
    await settled(page);
    await page.waitForTimeout(1200);
    const transit = await transitCount(page);
    assertTransitDrawn(transit);
    const names = await placeNames(page);
    const file = `${tag}-${view.slug}-${theme}.png`;
    await page.screenshot({ path: path.join(here, file) });
    captures.push({ capture: file, view: view.slug, zoom: view.zoom, transitRendered: transit, targetDrawn: names.some((n) => n.toUpperCase() === view.text), placeNames: names });
    console.log(`${file}: transit=${transit} target=${names.some((n) => n.toUpperCase() === view.text) ? 'drawn' : 'absent'} places=${names.length}`);
  }
  await ctx.close().catch(() => {});
  return { theme, url: `${BASE}/?theme=${theme}`, errors, captures };
}

const browser = await chromium.launch({ args: chromiumArgs() });
const results = { base: BASE, tag, capturedAt: new Date().toISOString(), viewport: VIEWPORT, views: VIEWS.map(({ slug, text, cls, zoom }) => ({ slug, text, cls, zoom })), themes: [] };
try {
  for (const theme of ['light', 'dark']) results.themes.push(await runTheme(browser, theme));
} finally {
  await browser.close().catch(() => {});
}
await mkdir(here, { recursive: true });
await writeFile(path.join(here, `results-${tag}.json`), JSON.stringify(results, null, 2) + '\n');
console.log(`wrote ${path.join(here, `results-${tag}.json`)}`);
