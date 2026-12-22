// Fresh captures for the merged #1197 + #1198 + #1212 branch: Spanish, both
// themes, a phone's size (390x844, Chromium). Run with the dev server up:
//
//   node qa/land-three/capture.mjs http://127.0.0.1:8788 [outDir]
//
// Captures the station card, a route card whose out-of-date notice is forced by
// a fixed clock past the feed's end, and Go's status line; asserts each view
// actually drew transit; and prints any Live console errors (the #1198 job saw
// some from live-badges.js `letter-*` zoom expressions).
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import path from 'node:path';

const base = process.argv[2] ?? 'http://127.0.0.1:8788';
const out = path.resolve(process.argv[3] ?? 'qa/land-three/captures');
mkdirSync(out, { recursive: true });

const directory = await (await fetch(`${base}/data/directory.json`)).json();
const station = directory.stations
  .filter((s) => s.served)
  .map((s) => ({ s, lines: String(s.lines).split(' ').filter(Boolean) }))
  .sort((a, b) => b.lines.length - a.lines.length || a.s.name.localeCompare(b.s.name))[0].s;
const [lon, lat] = station.at;
const routeId = String(station.lines).split(' ')[0];
const route = directory.routes.find((r) => String(r.route) === routeId) ?? directory.routes[0];
console.log(`station ${station.id} ${station.label}; route ${route.mode}:${route.route}`);

const FIXED = '2030-01-01T12:00:00Z'; // past any timetable in the feed
const size = { width: 390, height: 844 };
const args = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
const browser = await chromium.launch({ args, ...(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {}) });
let failures = 0;

const drawn = (page) => page.evaluate(() => {
  const m = globalThis.sheetsMap;
  if (!m) return { features: 0, map: false };
  const feats = m.queryRenderedFeatures();
  const transit = feats.filter((f) => /^(sheet|routes)-/.test(String(f.source ?? ''))).length;
  return { features: transit, map: true };
});

// A page in its own context; `clock` fixes the date when given.
async function withPage(theme, { clock = null } = {}, fn) {
  const opts = { viewport: size, deviceScaleFactor: 2, colorScheme: theme, hasTouch: true, isMobile: true, locale: 'es-US' };
  if (clock) opts.geolocation = { latitude: 39.742, longitude: -104.99 };
  const context = await browser.newContext(opts);
  if (clock) {
    await context.grantPermissions(['geolocation']);
    await context.addInitScript((iso) => {
      const fixed = new Date(iso).getTime();
      const Real = Date;
      function Fake(...a) {
        if (!new.target) return new Real(fixed).toString();
        return a.length ? new Real(...a) : new Real(fixed);
      }
      Fake.now = () => fixed;
      Fake.parse = Real.parse;
      Fake.UTC = Real.UTC;
      Fake.prototype = Real.prototype;
      globalThis.Date = Fake;
    }, clock);
  }
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  const open = async (hash, wait) => {
    await page.goto(`${base}/?theme=${theme}&lang=es${hash}`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.sheetsReady, null, { timeout: 90000 });
    if (wait) await page.waitForSelector(wait, { timeout: 30000 }).catch(() => {});
    await page.waitForTimeout(1200);
  };
  const save = async (name, sel) => {
    const file = path.join(out, `${name}-${theme}.png`);
    if (sel) await page.locator(sel).screenshot({ path: file });
    else await page.screenshot({ path: file });
    const d = await drawn(page);
    console.log(`${path.basename(file)}: transit features ${d.features}`);
    if (!d.features) { failures++; console.log('  FAIL: no transit drawn'); }
  };
  try { await fn({ page, open, save, errors }); } finally { await context.close(); }
}

for (const theme of ['light', 'dark']) {
  // Station card: the normal clock, so its departures show.
  await withPage(theme, {}, async ({ open, save, page }) => {
    await open(`#14/${lat.toFixed(5)}/${lon.toFixed(5)}/station/${station.id}`, '#card .departures');
    await save('station-card');
    const text = await page.evaluate(() => document.querySelector('#card')?.innerText.replace(/\s+/g, ' ').trim() ?? '');
    console.log(`  station card: ${text.slice(0, 240)}`);
  });

  // Route card: the clock is fixed past the feed's end, so the notice is forced.
  await withPage(theme, { clock: FIXED }, async ({ open, save, page }) => {
    await open(`#13/${lat.toFixed(5)}/${lon.toFixed(5)}/${route.mode === 'rail' ? 'rail' : 'bus'}/${encodeURIComponent(route.route)}`, '#card .out-of-date');
    await save('route-card');
    const notice = await page.evaluate(() => document.querySelector('#card .out-of-date')?.innerText.replace(/\s+/g, ' ').trim() ?? '');
    console.log(`  out-of-date notice: ${notice || '(none)'}`);
    if (!/desactualizado/.test(notice)) { failures++; console.log('  FAIL: no Spanish out-of-date notice'); }
  });

  // Go's status line, with location granted.
  await withPage(theme, { clock: null }, async ({ page, open, save }) => {
    await page.context().grantPermissions(['geolocation']);
    await page.context().setGeolocation({ latitude: 39.742, longitude: -104.99 });
    await open('', '#go-button');
    await page.locator('#go-button').click();
    await page.waitForSelector('#go-line:not([hidden])', { timeout: 30000 }).catch(() => {});
    await page.waitForTimeout(1500);
    const goLine = await page.evaluate(() => {
      const e = document.querySelector('#go-line');
      return e && !e.hidden ? e.innerText.replace(/\s+/g, ' ').trim() : '';
    });
    console.log(`  go line: ${goLine || '(empty)'}`);
    await save('go-line', '#go-line').catch(() => save('go-line'));
    if (!goLine) { failures++; console.log('  FAIL: Go status line empty'); }
  });

  // Live console errors (the #1198 job's report about live-badges.js letter-*).
  await withPage(theme, {}, async ({ page, open, errors }) => {
    await open(`#13/${lat.toFixed(5)}/${lon.toFixed(5)}/bus/${encodeURIComponent(route.route)}?mode=live`, '#card');
    await page.waitForTimeout(2500);
    console.log(`  live console errors (${theme}): ${errors.length ? errors.slice(0, 6).join(' | ') : 'none'}`);
  });
}

await browser.close();
console.log(failures ? `FAILURES: ${failures}` : 'all captures passed');
process.exit(failures ? 1 : 0);
