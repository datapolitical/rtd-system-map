// The browser side of the phone checks. One command, several modes; each writes records the detectors read (qa/screen/phone/index.mjs).
//   node qa/screen/phone/drive.mjs --url URL --mode views   [--set smoke|grid] [--budget N] [--theme both] [--engine chromium|webkit] --out DIR
//   node qa/screen/phone/drive.mjs --url URL --mode states  (the page's controls in each state it has: idle, search open, a card, the list)
//   node qa/screen/phone/drive.mjs --url URL --mode jump | flicker | key | select
// Records go to <out>/<theme>/<id>/record.json, the layout loadRecords reads, with the page's own numbers under `phone`.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { closeSession, launch, openPage, captureView, classOfLayer } from '../capture.mjs';
import { findControls, settleHere, goTo } from '../inpage.mjs';
import { measureView } from '../measure.mjs';
import { decodePng } from '../pixels.mjs';
import { VIEWPORTS, bands, bandAt, bandZooms, viewsFor, weekSeed, shuffle, mulberry32, hashSeed } from '../grid.mjs';
import { loadData, parseArgs } from '../run.mjs';
import { readTargets, judgeTargets, mapTargets } from './targets.mjs';
import { boxDown, clutterOf } from './clutter.mjs';
import { choosePlaces } from './places.mjs';
import { goSoft, readPlaced, readKey, paintedBoxes } from './page.mjs';
import { samplePoints, fitOf } from './select.mjs';

const DATA = new URL('../../../public/data/', import.meta.url);
const readJson = async (f) => JSON.parse(await readFile(new URL(f, DATA), 'utf8'));
const safe = (s) => String(s).replace(/[^A-Za-z0-9._-]+/g, '_');
const VP = 'phone-bars';

/** Find, in the page, every element that has a click-like listener (Chromium only: the protocol knows listeners), and mark it. Returns the count or null. */
export async function markHandlers(page) {
  if (page.context().browser().browserType().name() !== 'chromium') return null;
  const cdp = await page.context().newCDPSession(page);
  const { result } = await cdp.send('Runtime.evaluate', { expression: 'Array.from(document.body.querySelectorAll("*"))' });
  const props = await cdp.send('Runtime.getProperties', { objectId: result.objectId, ownProperties: true });
  let n = 0;
  for (const p of props.result) {
    if (!/^\d+$/.test(p.name) || !p.value?.objectId) continue;
    const { listeners } = await cdp.send('DOMDebugger.getEventListeners', { objectId: p.value.objectId });
    if (listeners.some((l) => ['click', 'pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend'].includes(l.type))) {
      await cdp.send('Runtime.callFunctionOn', { objectId: p.value.objectId, functionDeclaration: 'function(){ if (this.id !== "map" && !this.querySelector("canvas") && !this.closest(".maplibregl-map")) this.setAttribute("data-scr-handler", "1"); }' });
      n++;
    }
  }
  await cdp.detach();
  return n;
}

/** The page's own tap reach (css px): `const reach = N` in the click handler of the sheets script. Null if the page no longer says. */
export async function tapReach(url) {
  const src = await (await fetch(`${url.replace(/\/$/, '')}/js/sheets/main.js`)).text();
  const m = src.match(/const reach = (\d+);/);
  return m ? +m[1] : null;
}

async function patch(dir, phone) {
  const f = `${dir}/record.json`, rec = JSON.parse(await readFile(f, 'utf8'));
  rec.phone = { ...(rec.phone ?? {}), ...phone };
  await writeFile(f, JSON.stringify(rec));
  return rec;
}
const mkRecord = (dir, base, phone) => mkdir(dir, { recursive: true }).then(() => writeFile(`${dir}/record.json`, JSON.stringify({ version: 1, size: { ...VIEWPORTS[VP] }, viewport: VP, controls: [], labels: [], marks: [], lines: [], ...base, phone })));
const startPage = (browser, args, theme) => openPage(browser, { url: args.url, theme, viewport: VP });
const themesOf = (args) => (!args.theme || args.theme === 'both' ? ['dark', 'light'] : [args.theme]);

/** Hide every control, take the map alone at the page's own pixel density and return it at css size. */
async function mapAlone(page) {
  await page.evaluate(findControls, { hide: true });
  await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))));
  const buf = await page.screenshot();
  await page.evaluate(() => { for (const el of document.querySelectorAll('.__scr-hide')) el.classList.remove('__scr-hide'); });
  const img = await decodePng(buf);
  return boxDown(img, Math.round(img.w / VIEWPORTS[VP].w));
}

// ---- mode views: the standard capture and measure of main's views, plus the page's controls, the map's tappable features, the clutter number
export async function modeViews(args, browser, out) {
  const probe = await startPage(browser, args, 'dark');
  const zooms = probe.zooms;
  await closeSession(probe);
  const data = await loadData(zooms, args);
  const views = viewsFor(args.set ?? 'smoke', { data, theme: args.theme, viewport: VP, seed: args.seed ?? 'phone-2026', budget: args.budget ? +args.budget : undefined });
  const reach = await tapReach(args.url);
  const summary = { reach, views: 0, errors: [], handlers: null };
  for (const theme of themesOf(args)) {
    const session = await startPage(browser, args, theme);
    summary.handlers = await markHandlers(session.page);
    for (const view of views.filter((v) => v.theme === theme)) {
      const dir = `${out}/${theme}/${safe(view.id)}`;
      try {
        await captureView(session, view, dir);
        const A = boxDown(await decodePng(await readFile(`${dir}/A.png`)), 3);
        const clutter = clutterOf(A);
        const controls = await session.page.evaluate(readTargets);
        const rec = await measureView(dir, {});
        const targets = [...controls, ...mapTargets(rec, reach)];
        await patch(dir, { role: 'view', clutter, targets, reach, engine: session.engine });
        summary.views++;
        console.log(`${view.id} ${theme}: clutter ${clutter}, ${controls.length} controls, ${targets.length - controls.length} map targets`);
      } catch (e) { summary.errors.push({ id: view.id, theme, error: String(e.message) }); console.error(`${view.id}: ${e.message}`); }
    }
    await closeSession(session);
  }
  return summary;
}

// ---- mode states: the controls in each state a rider can put the page in
export async function modeStates(args, browser, out) {
  const rows = [];
  for (const theme of themesOf(args)) {
    const s = await startPage(browser, args, theme);
    const { page } = s;
    const handlers = await markHandlers(page);
    const snap = async (id, why) => {
      await page.waitForTimeout(500);
      const targets = await page.evaluate(readTargets);
      const dir = `${out}/${theme}/states-${id}`;
      await mkRecord(dir, { id: `states-${id}`, set: 'states', why, theme, drawing: null, camera: null }, { role: 'states', targets, engine: s.engine, handlers });
      await page.screenshot({ path: `${dir}/rider.png` });
      rows.push({ theme, id, n: targets.length });
      console.log(`${theme} ${id}: ${targets.length} targets`);
    };
    await page.evaluate(goTo, { zoom: 13, lat: 39.7527, lon: -105.0, expectId: null });
    await snap('idle', 'the page as it opens');
    const input = page.locator('#finder input');
    await input.click(); await input.fill('al');
    await page.locator('#finder .opt').first().waitFor({ timeout: 20000 });
    await snap('search', 'the search open with results');
    const opt = page.locator('#finder .opt').filter({ hasText: 'Rail station' }).first();
    await opt.click();
    await page.waitForTimeout(1200);
    await snap('station-card', 'a station picked from search: its card');
    await page.keyboard.press('Escape');
    await input.click(); await input.fill('A');
    await page.locator('#finder .opt').first().waitFor();
    await page.locator('#finder .opt').first().click();
    await page.waitForTimeout(1500);
    await snap('route-card', 'a rail line picked: its card');
    await page.evaluate(() => document.querySelector('#card .close')?.click());
    await page.evaluate(goTo, { zoom: 14, lat: 39.7527, lon: -105.0, expectId: null });
    await page.evaluate(() => document.querySelector('#inview')?.click());
    await page.waitForTimeout(800);
    await snap('in-view-list', 'the "list what is in view" card open');
    await closeSession(s);
  }
  return { states: rows };
}

// ---- places, zoom steps
async function placesFor(args, zooms) {
  const pins = JSON.parse(await readFile(new URL('../pins.json', import.meta.url), 'utf8')).pins;
  const meta = await readJson('sheets.json'), stations = (await readJson('stations.geojson')).features;
  return choosePlaces({ pins, hub: meta.hub, stations, seed: args.seed ?? 'phone-2026' });
}

// ---- mode jump: the clutter number 0.05 below and above each drawing's start, at each place
export async function modeJump(args, browser, out) {
  const probe = await startPage(browser, args, 'dark');
  const zooms = probe.zooms;
  await closeSession(probe);
  const places = await placesFor(args, zooms), bs = bands(zooms, zooms.max), n = bs.length - 1;
  let count = 0;
  for (const theme of themesOf(args)) {
    const s = await startPage(browser, args, theme);
    for (const pl of places) for (let i = 1; i < bs.length; i++) {
      const at = {};
      for (const [side, z] of [['from', bs[i].lo - 0.05], ['to', bs[i].lo + 0.05]]) {
        const cam = await s.page.evaluate(goSoft, { zoom: z, lat: pl.lat, lon: pl.lon, ids: zooms.ids, lows: zooms.zooms });
        at[side] = { zoom: Math.round(cam.zoom * 1000) / 1000, lat: cam.lat, lon: cam.lon, clutter: clutterOf(await mapAlone(s.page)) };
      }
      const id = `jump-d${bs[i].id}-${pl.id}`;
      await mkRecord(`${out}/${theme}/${id}`, { id, set: 'jump', why: `hand-over to drawing ${bs[i].id} at ${pl.name}`, theme, drawing: bs[i].id, camera: { requested: { zoom: at.to.zoom, lat: pl.lat, lon: pl.lon }, actual: { zoom: at.to.zoom, lat: at.to.lat, lon: at.to.lon } } }, { role: 'jump', jump: { place: pl.id, placeName: pl.name, from: { ...at.from, drawing: bs[i - 1].id }, to: { ...at.to, drawing: bs[i].id } } });
      count++;
    }
    console.log(`${theme}: ${count} hand-overs of ${n} x ${places.length}`);
    await closeSession(s);
  }
  return { places, handovers: count };
}

// ---- mode flicker: at each place, the lowest zoom to the highest in steps; which names, numbers and letters are placed
export async function modeFlicker(args, browser, out) {
  const probe = await startPage(browser, args, 'dark');
  const zooms = probe.zooms, lo = zooms.min, hi = zooms.max;
  await closeSession(probe);
  const places = await placesFor(args, zooms), step = args.step ? +args.step : 0.1, bs = bands(zooms, zooms.max);
  for (const theme of themesOf(args)) {
    const s = await startPage(browser, args, theme);
    for (const pl of args.only ? places.filter((p) => args.only.split(',').includes(p.id)) : places) {
      const steps = [];
      for (let z = Math.ceil(lo * 10) / 10; z <= hi + 1e-9; z += step) {
        const zz = Math.round(z * 100) / 100;
        const cam = await s.page.evaluate(goSoft, { zoom: zz, lat: pl.lat, lon: pl.lon, ids: zooms.ids, lows: zooms.zooms });
        const items = await s.page.evaluate(readPlaced, { classes: ['name', 'letter', 'bus-number', 'bus-stack'] });
        steps.push({ zoom: Math.round(cam.zoom * 100) / 100, drawing: bandAt(bs, cam.zoom)?.id ?? null, lat: cam.lat, lon: cam.lon, items, timedOut: cam.timedOut });
      }
      const id = `flicker-${pl.id}`;
      await mkRecord(`${out}/${theme}/${id}`, { id, set: 'flicker', why: `${pl.name}: zoom ${lo} to ${hi}`, theme, drawing: null, camera: { requested: { zoom: lo, lat: pl.lat, lon: pl.lon }, actual: { zoom: lo, lat: pl.lat, lon: pl.lon } } }, { role: 'flicker', flicker: { place: pl.id, placeName: pl.name, steps } });
      console.log(`${theme} ${pl.id} ${pl.name}: ${steps.length} steps`);
    }
    await closeSession(s);
  }
  return { places };
}

// ---- mode key: where the stop-group key is shown, its rows against what is drawn
export async function modeKey(args, browser, out) {
  const meta = await readJson('sheets.json'), groups = meta.groups ?? [];
  const probe = await startPage(browser, args, 'dark');
  const zooms = probe.zooms;
  await closeSession(probe);
  const bs = bands(zooms, zooms.max);
  let n = 0;
  for (const theme of themesOf(args)) {
    const s = await startPage(browser, args, theme);
    for (const [gi, g] of groups.entries()) for (const b of bandZooms(bs)) {
      const pts = g.at?.[b.id];
      if (!pts?.length) continue;
      const lat = pts.reduce((a, p) => a + p[1], 0) / pts.length, lon = pts.reduce((a, p) => a + p[0], 0) / pts.length;
      for (const [name, z] of [['bottom', b.bottom], ['middle', b.middle], ['top', b.top]]) {
        const cam = await s.page.evaluate(goSoft, { zoom: z, lat, lon, ids: zooms.ids, lows: zooms.zooms });
        await s.page.waitForTimeout(700);
        const k = await s.page.evaluate(readKey);
        const id = `key-g${gi}-d${b.id}-${name}`;
        await mkRecord(`${out}/${theme}/${id}`, { id, set: 'key', why: `${g.title}: drawing ${b.id} ${name}`, theme, drawing: b.id, camera: { requested: { zoom: z, lat, lon }, actual: { zoom: cam.zoom, lat: cam.lat, lon: cam.lon } } },
          { role: 'key', key: { shown: k.shown, key: { title: k.title, rows: k.rows }, drawn: { letters: k.letters, routes: k.routes }, box: k.box } });
        n++;
        console.log(`${theme} ${id}: key ${k.shown ? 'shown' : 'hidden'}, ${k.rows.length} rows, ${k.letters.length} letters drawn`);
      }
    }
    await closeSession(s);
  }
  return { groups: groups.length, views: n };
}

// ---- mode select: pick each rail line and 20 seeded bus routes by search; is the whole route in the clear part of the screen?
export async function modeSelect(args, browser, out) {
  const dir = (await readJson('directory.json')).routes, geo = await readJson('routes.geojson');
  const rand = mulberry32(hashSeed(`select|${args.seed ?? 'phone-2026'}`));
  const rails = dir.filter((r) => r.mode === 'rail'), buses = shuffle(dir.filter((r) => r.mode === 'bus'), rand).slice(0, 20);
  // The route as the drawing on screen draws it (sheet-<id>.geojson for rail, sheet-<id>-routes.geojson for bus); the real geometry when that drawing has none.
  const cache = {};
  const sheetFile = async (id, suffix) => (cache[`${id}${suffix}`] ??= await readJson(`sheet-${id}${suffix}.geojson`).catch(() => ({ features: [] })));
  const flat = (g) => (g.type === 'MultiLineString' ? g.coordinates : g.type === 'LineString' ? [g.coordinates] : []);
  const linesOf = async (r, id) => {
    const f = r.mode === 'rail' ? (await sheetFile(id, '')).features.filter((x) => x.properties.kind === 'rail' && String(x.properties.route) === r.route)
      : (await sheetFile(id, '-routes')).features.filter((x) => String(x.properties.routes ?? '').split(/,\s*/).includes(r.route));
    const own = f.flatMap((x) => flat(x.geometry));
    return own.length ? own : geo.features.filter((x) => x.properties.route === r.route && x.properties.mode === r.mode).flatMap((x) => flat(x.geometry));
  };
  let n = 0;
  for (const theme of themesOf(args)) {
    const s = await startPage(browser, args, theme);
    for (const r of [...rails, ...buses]) {
      await s.page.evaluate(goTo, { zoom: s.home.zoom, lat: s.home.lat, lon: s.home.lon, expectId: null });
      const input = s.page.locator('#finder input');
      await input.click(); await input.fill(r.mode === 'rail' ? r.route : r.route);
      const opts = s.page.locator('#finder .opt');
      await opts.first().waitFor({ timeout: 20000 });
      const labels = await opts.evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') ?? e.textContent));
      const want = r.mode === 'rail' ? `${r.route} Line,` : `Route ${r.route},`;
      const i = labels.findIndex((l) => l.startsWith(want));
      if (i < 0) { console.log(`${r.mode} ${r.route}: no result named "${want}"`); continue; }
      await opts.nth(i).click();
      const cam = await s.page.evaluate(settleHere, { ids: s.zooms.ids, lows: s.zooms.zooms });
      await s.page.waitForTimeout(600);
      const controls = await s.page.evaluate(paintedBoxes);
      const drawingId = bandAt(bands(s.zooms, s.zooms.max), cam.zoom)?.id;
      const points = samplePoints(await linesOf(r, drawingId));
      const fit = fitOf({ points, camera: cam, size: VIEWPORTS[VP], controls });
      const id = `select-${r.mode}-${safe(r.route)}`;
      await mkRecord(`${out}/${theme}/${id}`, { id, set: 'select', why: `picked ${r.mode} ${r.route} from the search`, theme, drawing: null, camera: { requested: cam, actual: cam }, controls: controls.map((c) => ({ ...c, opaque: true })) },
        { role: 'select', select: { route: r.route, mode: r.mode, picked: labels[i], zoomAfter: Math.round(cam.zoom * 100) / 100, drawing: drawingId, zoomAtMin: cam.zoom <= s.zooms.min + 0.01, fit } });
      await s.page.screenshot({ path: `${out}/${theme}/${id}/rider.png` });
      n++;
      console.log(`${theme} ${r.mode} ${r.route}: zoom ${cam.zoom.toFixed(2)}, ${fit.off} off, ${fit.under} under, of ${fit.total}`);
      await s.page.evaluate(() => document.querySelector('#card .close')?.click());
    }
    await closeSession(s);
  }
  return { picks: n };
}

const MODES = { views: modeViews, states: modeStates, jump: modeJump, flicker: modeFlicker, key: modeKey, select: modeSelect };
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = parseArgs(process.argv.slice(2));
  if (!args.url || !MODES[args.mode]) { console.error('--url and --mode views|states|jump|flicker|key|select are required'); process.exit(1); }
  const out = args.out ?? `qa/.scratch/screen/phone-${args.mode}`;
  await mkdir(out, { recursive: true });
  const browser = await launch(args.engine ?? 'chromium', {});
  try {
    const t0 = Date.now();
    const summary = await MODES[args.mode](args, browser, out);
    await writeFile(`${out}/summary.json`, JSON.stringify({ mode: args.mode, engine: args.engine ?? 'chromium', seconds: (Date.now() - t0) / 1000, ...summary }, null, 1));
    console.log(`wrote ${out} in ${Math.round((Date.now() - t0) / 1000)} s`);
  } finally { await browser.close(); }
}
