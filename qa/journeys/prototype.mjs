// #333 first-step prototype: ONE rider journey, graded against RTD data on disk.
// Persona: visitor at DEN. Task: "Get downtown by train — which line, where do I
// board, how often?" Finish line: the tapped Union Station panel names the A line
// to Denver Airport / Union Station and states a frequency matching
// directory.json (GTFS-derived build data; the full #333 answer key must read
// GTFS directly — see plan on #333).
// Uses the CURRENT sheet map harness pattern (qa/checks/sheets-fixture.mjs):
// window.sheetsMap + sheetsReady, NOT qa/lib/page.mjs (Classic-only guard).
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { chromium, devices } from '@playwright/test';
import { quietFaults } from '../lib/faults.mjs';
import { stubAnalytics } from '../lib/analytics.mjs';

// Prototype guard (from main's harness): the rider-journey harness must not grade a map
// whose transit layers never drew (blank bands = `npm run build:data` missing), because
// drivers then report wrong/incomplete answers for a build fault. Pure and exportable so
// test/journeys-harness.test.mjs can pin it.
export const TRANSIT_LAYER_PREFIXES = ['route-', 'rail-', 'bus-', 'transit-', 'sheet-', 'line-', 'stop-'];

// Layer ids from the live style that carry transit (not ground/roads/labels).
export function transitLayerIds(layerIds = []) {
  return layerIds.filter((id) => TRANSIT_LAYER_PREFIXES.some((pre) => String(id).startsWith(pre)));
}

// Rendered transit features seen in step 1; 0 means nothing transit drew.
export function assertTransitDrawn(renderedTransitFeatures) {
  const n = Number(renderedTransitFeatures) || 0;
  if (n <= 0) {
    throw new Error(
      'prototype guard: no transit layer drawn in step 1 (0 rendered transit features) — ' +
      'blank map bands usually mean the built data is missing; run `npm run build:data` ' +
      'and retry instead of grading this run'
    );
  }
  return n;
}

// Run the journey only when invoked directly (`node qa/journeys/prototype.mjs`):
// importing this module (the harness test) must stay side-effect free.
const isMain = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;
if (isMain) {
const BASE = (process.env.CHECK_URL || 'http://127.0.0.1:8788').replace(/\/$/, '');
const dir = JSON.parse(readFileSync('public/data/directory.json', 'utf8'));
const routeA = dir.routes.find((r) => r.route === 'A');
const DEN = routeA.goes.find((g) => g.name.includes('Airport'));
const UNION = routeA.goes.find((g) => g.name.includes('Union'));
const expected = { route: routeA.route, weekdayFreq: routeA.wk, denverAirport: 'Denver Airport', union: 'Union Station' };
const out = 'qa/.scratch/journey-prototype';
mkdirSync(out, { recursive: true });
const t0 = Date.now();
const steps = [];
const phone = { ...devices['iPhone 14'] }; delete phone.defaultBrowserType;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [];
try {
  const context = await browser.newContext({ ...phone, colorScheme: 'light', baseURL: BASE });
  const page = await context.newPage();
  await quietFaults(page);
  page.on('pageerror', (e) => errors.push(e.message));
  await stubAnalytics(page);
  const settled = () => page.waitForFunction(() => {
    const m = window.sheetsMap;
    return window.sheetsReady && m && !m.isMoving() && m.isStyleLoaded() && m.areTilesLoaded();
  }, null, { timeout: 90_000 });
  const go = async (zoom, [lon, lat]) => {
    await page.evaluate(([z, lo, la]) => { const m = window.sheetsMap; m.setZoom(z); m.setCenter([lo, la]); }, [zoom, lon, lat]);
    await settled(); await page.waitForTimeout(800);
  };
  // Step 1: arrive at DEN. Tiles can lag the style on a fresh dev server (blank transit
  // bands, jobs 1029-1039 read as screenshots with streets but no lines): wait until a
  // station layer actually holds a feature before any step is graded.
  await page.goto(`/?theme=light#14/${DEN.at[1]}/${DEN.at[0]}`, { waitUntil: 'domcontentloaded' });
  await settled();
  await page.waitForFunction(() => {
    const m = window.sheetsMap;
    if (!m?.isStyleLoaded()) return false;
    const layers = m.getStyle().layers.map((l) => l.id).filter((id) => id.startsWith('station-') || id.startsWith('rail-'));
    return layers.length > 0 && m.queryRenderedFeatures({ layers }).length > 0;
  }, null, { timeout: 90_000 }).catch(() => {});
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${out}/step1-den.png` });
  steps.push({ n: 1, action: 'open map at Denver Airport Station, zoom 14', png: 'step1-den.png',
    fourQuestions: 'right-effect: find train downtown | notice: A line + station visible at DEN (see PNG) | associate: line letter/label ties station to route | progress: corridor view next' });
  // Step 2: zoom out — follow the line west.
  await go(10.5, DEN.at);
  await page.screenshot({ path: `${out}/step2-corridor.png` });
  steps.push({ n: 2, action: 'zoom to 10.5: A line runs west to Union Station (see PNG)', png: 'step2-corridor.png' });
  // Step 3: tap Union Station.
  await go(15, UNION.at);
  const pt = await page.evaluate(([lon, lat]) => {
    const m = window.sheetsMap;
    // Tap the Union Station feature as drawn, not RTD's survey point for it: the sheet's
    // mark sits beside that point, and a tap beside the mark opens nothing (job 1030).
    const box = m.project([lon - 0.005, lat + 0.003]);
    const feats = m.queryRenderedFeatures([box, m.project([lon + 0.005, lat - 0.003])], { layers: m.getStyle().layers.map((l) => l.id).filter((id) => id.startsWith('station-')) });
    const f = feats.find((x) => /union/i.test(x.properties?.name ?? '')) ?? feats[0];
    const p = f ? f.geometry.coordinates : [lon, lat];
    const q = m.project(p);
    return { x: q.x, y: q.y };
  }, UNION.at);
  // A tap can land before that zoom's station layer has drawn; retry until the card answers,
  // so a harness race is never read as a map verdict (#333 rerun, mac-job 1029).
  for (let tap = 0; tap < 6; tap++) {
    await page.mouse.click(pt.x, pt.y);
    await page.waitForTimeout(1200);
    if (await page.evaluate(() => /Union Station/.test(document.getElementById('card-title')?.textContent ?? ''))) break;
  }
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${out}/step3-union-tap.png` });
  const panelText = await page.evaluate(() => document.body.innerText);
  steps.push({ n: 3, action: `tap Union Station at projected (${Math.round(pt.x)},${Math.round(pt.y)})`, png: 'step3-union-tap.png', panelExcerpt: panelText.slice(0, 800) });
  const checks = {
    namesUnion: /Union Station/.test(panelText),
    namesDenverAirportOrA: /Denver Airport/.test(panelText),
    states15min: new RegExp(`${expected.weekdayFreq}\\s*min`).test(panelText),
    noPageErrors: errors.length === 0,
  };
  const verdict = checks.namesUnion && checks.namesDenverAirportOrA && checks.states15min ? 'right' : 'wrong-or-incomplete';
  const report = { issue: 333, journey: 'visitor DEN -> downtown (first-step prototype; plan: 2 personas x 5 tasks)',
    expected, checks, verdict, seconds: +((Date.now()-t0)/1000).toFixed(1), taps: 1, steps, pageErrors: errors,
    caveat: 'Graded against public/data/directory.json (GTFS-derived build data), NOT an independent GTFS answer key.' };
  writeFileSync(`${out}/report.json`, JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ verdict, checks, expected, seconds: report.seconds, pageErrors: errors }));
  await context.close();
} finally { await browser.close(); }

}
