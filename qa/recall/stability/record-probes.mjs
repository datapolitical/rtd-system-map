// Record the stability tier's probes from a running site (qa/recall/README.md, "The stability tier").
//
//   node qa/perf/serve.mjs public 8788            # in another shell
//   node qa/recall/stability/record-probes.mjs http://127.0.0.1:8788
//
// Each kind gets a clean record and a deliberately induced fault, both read
// from the real page at a phone viewport: a station name hidden at one zoom
// step (flicker), a label hidden in one of the two arrival runs, a label hidden
// after a 100 px pan, and the transit layers hidden at three successive zoom
// steps (a drawing-gap stall). The detector must raise nothing on the clean
// record and find the induced one. lost-tap has its own recorder
// (record-lost-tap.mjs). The tier (qa/recall/stability.mjs) replays these
// files; nothing here runs in check:recall.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const URL = (process.argv[2] ?? 'http://127.0.0.1:8788').replace(/\/$/, '');
const commit = process.env.CHECK_BUILD_COMMIT ?? execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const SIZE = { w: 402, h: 654 };
const THEME = 'dark';
const recorded = new Date().toISOString().slice(0, 10);
const dataBuilt = (() => { try { return JSON.parse(fs.readFileSync(new URL('../../../public/data/meta.json', import.meta.url), 'utf8')).built ?? null; } catch { return null; } })();
const write = (name, doc) => {
  const file = path.join(HERE, name);
  fs.writeFileSync(file, `${JSON.stringify({ ...doc, commit, data_built: dataBuilt, recorded }, null, 2)}\n`);
  console.log(`${name}: ${fs.statSync(file).size} bytes`);
};

const only = (process.env.ONLY ?? 'flicker,arrival,label-pan,drawing-gap').split(',');
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const context = () => browser.newContext({ viewport: { width: SIZE.w, height: SIZE.h }, deviceScaleFactor: 1, colorScheme: THEME, serviceWorkers: 'block' });
const frames = 'new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)))';

async function open(lat, lon, zoom, link = false) {
  const ctx = await context();
  const page = await ctx.newPage();
  await page.goto(`${URL}/?theme=${THEME}${link ? `#${zoom}/${lat}/${lon}` : ''}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction('window.sheetsReady && window.sheetsMap', null, { timeout: 120_000 });
  if (!link) await page.evaluate(({ zoom, lat, lon }) => { location.hash = `#${zoom}/${lat}/${lon}`; }, { zoom, lat, lon });
  await page.waitForFunction(({ zoom, lat, lon }) => {
    const m = window.sheetsMap, c = m.getCenter();
    return Math.abs(m.getZoom() - zoom) < 0.02 && Math.abs(c.lat - lat) < 1e-4 && Math.abs(c.lng - lon) < 1e-4
      && !m.isMoving() && m.isStyleLoaded() && m.areTilesLoaded() && m.loaded();
  }, { zoom, lat, lon }, { timeout: 60_000 });
  await page.evaluate(frames);
  return { ctx, page };
}

async function go(page, zoom, lat, lon) {
  await page.evaluate(({ zoom, lat, lon }) => { location.hash = `#${zoom}/${lat}/${lon}`; }, { zoom, lat, lon });
  await page.waitForFunction(({ zoom, lat, lon }) => {
    const m = window.sheetsMap, c = m.getCenter();
    return Math.abs(m.getZoom() - zoom) < 0.02 && Math.abs(c.lat - lat) < 1e-4 && Math.abs(c.lng - lon) < 1e-4
      && !m.isMoving() && m.isStyleLoaded() && m.areTilesLoaded() && m.loaded();
  }, { zoom, lat, lon }, { timeout: 60_000 });
  await page.evaluate(frames);
}

// One item per placed station name, in the shape flicker.mjs reads.
function readNames() {
  const map = window.sheetsMap, seen = new Map();
  const layer = (id) => id.replace(/-\d+(\.\d+)?$/, '');
  for (const l of map.getStyle().layers) {
    if (l.type !== 'symbol' || layer(l.id) !== 'name' || !l.layout?.['text-field'] || map.getLayer(l.id).minzoom >= 24) continue;
    for (const f of map.queryRenderedFeatures({ layers: [l.id] })) {
      const p = f.properties, g = f.geometry;
      const pt = g.type === 'Point' ? g.coordinates : g.type === 'MultiPoint' ? g.coordinates[0] : g.type === 'LineString' ? g.coordinates[0] : null;
      if (!pt) continue;
      const text = String(p.text ?? p.name ?? '').replace(/\s+/g, ' ').trim();
      if (!text) continue;
      const nid = p.nid ?? p.id ?? text;
      const key = `name|${nid}|${text}`;
      if (!seen.has(key)) seen.set(key, { key, cls: 'name', text, lon: pt[0], lat: pt[1] });
    }
  }
  return [...seen.values()];
}

// A screen record in the shape arrival.mjs reads; boxes are the projected
// anchor plus a nominal glyph box (the pixel measure's own boxes come from a
// full capture run; this is a record-level probe, not a pixel claim).
function readScreen() {
  const map = window.sheetsMap, layer = (id) => id.replace(/-\d+(\.\d+)?$/, ''), labels = [], marks = [];
  const textOf = (p) => p.text ?? p.name ?? p.route ?? p.routes ?? p.label ?? p.ref ?? null;
  for (const l of map.getStyle().layers) {
    if (l.type !== 'symbol' || /^keep-off/.test(l.id) || map.getLayer(l.id).minzoom >= 24) continue;
    const cls = layer(l.id), hasText = !!l.layout?.['text-field'], hasIcon = !!l.layout?.['icon-image'];
    for (const f of map.queryRenderedFeatures({ layers: [l.id] })) {
      const p = f.properties, g = f.geometry;
      const point = g.type === 'Point' ? g.coordinates : g.type === 'MultiPoint' ? g.coordinates[0] : g.type === 'LineString' ? g.coordinates[0] : null;
      if (!point) continue;
      const a = map.project(point);
      if (hasText) {
        const text = String(textOf(p) ?? '').replace(/\s+/g, ' ').trim();
        if (!text) continue;
        const w = Math.max(12, text.length * 6), h = 10;
        labels.push({ key: `${cls}|${text}`, cls, text, box: [a.x - w / 2, a.y - h, w, h], px: 100, stable: true, layer: l.id });
      } else if (hasIcon) marks.push({ key: `${cls}|${p.nid ?? p.id ?? null}`, cls, id: p.nid ?? p.id ?? null, box: [a.x - 4, a.y - 4, 8, 8], ink: 1 });
    }
  }
  return { size: { w: innerWidth, h: innerHeight }, labels, marks };
}

// Hide one property value on one layer, and restore the layer's own filter.
async function hide(page, layer, prop, value) {
  await page.evaluate(({ layer, prop, value }) => {
    const map = window.sheetsMap, old = map.getFilter(layer) ?? ['all'];
    map.setFilter(layer, ['all', old, ['!=', ['get', prop], value]]);
    map.triggerRepaint();
  }, { layer, prop, value });
  await page.evaluate(() => new Promise((ok) => setTimeout(ok, 200)));
}
async function restore(page, layer) {
  await page.evaluate((layer) => { const map = window.sheetsMap; map.setFilter(layer, null); map.triggerRepaint(); }, layer);
  await page.evaluate(frames);
}

// ---- flicker: Alameda's name at a mid step inside one drawing, shown, gone, shown again
if (only.includes('flicker')) {
  const place = { lat: 39.708681, lon: -104.993167, lo: 14, hi: 14.9 };
  const { ctx, page } = await open(place.lat, place.lon, place.lo);
  const read = async () => { const items = await page.evaluate(readNames); return items; };
  const steps = [];
  for (let z = place.lo; z <= place.hi + 1e-9; z += 0.1) {
    const zoom = Math.round(z * 10) / 10;
    await go(page, zoom, place.lat, place.lon);
    const cam = await page.evaluate(() => { const m = window.sheetsMap, c = m.getCenter(), zz = m.getZoom(), { zooms, ids } = window.sheetsZooms; let id = null; zooms.forEach((lo, i) => { if (zz >= lo - 1e-9) id = ids[i]; }); return { zoom: m.getZoom(), lat: c.lat, lon: c.lng, drawing: id }; });
    steps.push({ zoom: Math.round(cam.zoom * 100) / 100, drawing: cam.drawing, lat: cam.lat, lon: cam.lon, items: await read() });
  }
  const mid = steps.findIndex((s) => Math.abs(s.zoom - 14.4) < 1e-6);
  const item = steps[mid]?.items.find((x) => steps[mid - 1]?.items.some((y) => y.key === x.key) && steps[mid + 1]?.items.some((y) => y.key === x.key));
  const layer = item && steps[mid].items.length && (await page.evaluate(({ text }) => {
    const map = window.sheetsMap;
    for (const l of map.getStyle().layers) {
      if (l.type !== 'symbol' || !l.layout?.['text-field']) continue;
      for (const f of map.queryRenderedFeatures({ layers: [l.id] })) {
        const t = String(f.properties.text ?? f.properties.name ?? '').replace(/\s+/g, ' ').trim();
        if (t === text) return { layer: l.id, nid: f.properties.nid ?? f.properties.id ?? null };
      }
    }
    return null;
  }, { text: item.text }));
  if (!layer) throw new Error('flicker: no layer for the chosen name');
  write('flicker-clean.json', { about: 'Alameda, zoom 14.0 to 14.9 in 0.1 steps: the station names the page placed at each step. Clean: no name shown, gone and shown again while its place is on screen.', size: SIZE, place: 'Alameda', steps });
  const planted = [];
  for (const [i, s] of steps.entries()) {
    await go(page, s.zoom, place.lat, place.lon);
    if (i === mid) await hide(page, layer.layer, 'nid', layer.nid);
    if (i === mid) {
      const items = await page.evaluate(readNames);
      planted.push({ ...s, items });
      await restore(page, layer.layer);
    } else planted.push({ ...s, items: await read() });
  }
  write('flicker-planted.json', { about: `Alameda, the same steps with ${item.text} (nid ${layer.nid}) hidden at zoom ${steps[mid].zoom}: the name is shown at ${steps[mid - 1].zoom}, gone at ${steps[mid].zoom} although its place is on screen, and shown again at ${steps[mid + 1].zoom}.`, size: SIZE, place: 'Alameda', hidden: { text: item.text, nid: layer.nid, zoom: steps[mid].zoom }, steps: planted });
  await ctx.close();
}

// ---- arrival-differs: Alameda at zoom 14, moved to vs loaded from its address
if (only.includes('arrival')) {
  const place = { lat: 39.708681, lon: -104.993167, zoom: 14 };
  const mv = await open(place.lat, place.lon, place.zoom, false);
  const move = await mv.page.evaluate(readScreen);
  await mv.ctx.close();
  const lk = await open(place.lat, place.lon, place.zoom, true);
  const link = await lk.page.evaluate(readScreen);
  const target = link.labels.find((l) => l.cls === 'name') ?? link.labels[0];
  const found = await lk.page.evaluate(({ text }) => {
    const map = window.sheetsMap;
    for (const l of map.getStyle().layers) {
      if (l.type !== 'symbol' || !l.layout?.['text-field']) continue;
      for (const f of map.queryRenderedFeatures({ layers: [l.id] })) {
        const t = String(f.properties.text ?? f.properties.name ?? f.properties.route ?? f.properties.routes ?? '').replace(/\s+/g, ' ').trim();
        if (t === text) return { layer: l.id, nid: f.properties.nid ?? f.properties.id ?? null };
      }
    }
    return null;
  }, { text: target.text });
  if (!found) throw new Error('arrival: no layer for the chosen label');
  write('arrival-clean.json', { about: 'Alameda at zoom 14, dark: the same view reached by moving the camera and by loading its address; both runs place the same labels and marks.', move, link });
  await hide(lk.page, found.layer, 'nid', found.nid);
  const linkAfter = await lk.page.evaluate(readScreen);
  write('arrival-planted.json', { about: `Alameda at zoom 14, dark: the move run is the clean one; the link run has ${target.text} (nid ${found.nid}) hidden, so a label is drawn one way and not the other.`, move, link: linkAfter, hidden: { text: target.text, nid: found.nid } });
  await lk.ctx.close();
}

// ---- label-pan: Alameda at zoom 15, a 100 px pan, with one label hidden after it
if (only.includes('label-pan')) {
  const place = { lat: 39.708681, lon: -104.993167, zoom: 15 };
  const { ctx, page } = await open(place.lat, place.lon, place.zoom, true);
  const readLabels = async () => page.evaluate(() => {
    const map = window.sheetsMap, layer = (id) => id.replace(/-\d+(\.\d+)?$/, ''), labels = [];
    const textOf = (p) => p.text ?? p.name ?? p.route ?? p.routes ?? p.label ?? null;
    for (const l of map.getStyle().layers) {
      if (l.type !== 'symbol' || !l.layout?.['text-field'] || /^keep-off/.test(l.id) || map.getLayer(l.id).minzoom >= 24) continue;
      const cls = layer(l.id);
      for (const f of map.queryRenderedFeatures({ layers: [l.id] })) {
        const p = f.properties, g = f.geometry;
        const point = g.type === 'Point' ? g.coordinates : g.type === 'MultiPoint' ? g.coordinates[0] : g.type === 'LineString' ? g.coordinates[0] : null;
        if (!point) continue;
        const text = String(textOf(p) ?? '').replace(/\s+/g, ' ').trim();
        if (!text) continue;
        const a = map.project(point), w = Math.max(12, text.length * 6), h = 10;
        labels.push({ key: `${cls}|${text}`, cls, text, box: [a.x - w / 2, a.y - h, w, h], px: 100, stable: true, layer: l.id });
      }
    }
    return { size: { w: innerWidth, h: innerHeight }, labels };
  });
  const before = await readLabels();
  await page.evaluate(() => { window.sheetsMap.panBy([100, 0], { duration: 0 }); });
  await page.waitForFunction(() => { const m = window.sheetsMap; return !m.isMoving() && m.loaded() && m.areTilesLoaded(); }, null, { timeout: 60_000 });
  await page.evaluate(frames);
  const after = await readLabels();
  const shared = (l) => l.box[0] >= 100 && l.box[0] + l.box[2] <= before.size.w && after.labels.some((a) => a.key === l.key && a.layer === l.layer);
  const cand = before.labels.find((l) => l.cls === 'name' && shared(l)) ?? before.labels.find(shared);
  const found = cand && await page.evaluate(({ layer, text }) => {
    const map = window.sheetsMap;
    for (const f of map.queryRenderedFeatures({ layers: [layer] })) {
      const t = String(f.properties.text ?? f.properties.name ?? f.properties.route ?? f.properties.routes ?? '').replace(/\s+/g, ' ').trim();
      if (t === text) return { nid: f.properties.nid ?? f.properties.id ?? null };
    }
    return null;
  }, { layer: cand.layer, text: cand.text });
  if (!found) throw new Error('label-pan: no label in the shared area');
  write('label-pan-clean.json', { about: 'Alameda at zoom 15, dark: every label before and after a 100 px pan, clean.', before, after, dx: 100 });
  await hide(page, cand.layer, 'nid', found.nid);
  const afterHidden = await readLabels();
  write('label-pan-planted.json', { about: `Alameda at zoom 15, dark: ${cand.text} (nid ${found.nid}) is drawn before the 100 px pan and hidden after it, so it vanishes inside the shared area.`, before, after: afterHidden, dx: 100, hidden: { text: cand.text, nid: found.nid } });
  await ctx.close();
}

// ---- drawing-gap: Alameda, zoom 14.0 to 15.0 in 0.1 steps, with transit hidden for three steps
if (only.includes('drawing-gap')) {
  const place = { lat: 39.708681, lon: -104.993167, lo: 14, hi: 15 };
  const { ctx, page } = await open(place.lat, place.lon, place.lo);
  const readGap = () => page.evaluate(() => {
    const map = window.sheetsMap, layers = map.getStyle().layers;
    const rail = layers.filter(({ id, type }) => type === 'line' && id.startsWith('rail-')).map(({ id }) => id);
    const bus = layers.filter(({ id, type }) => type === 'line' && id.startsWith('bus-')).map(({ id }) => id);
    const ground = layers.filter(({ id, source }) => source === 'ground' && !/-[\d.]+$/.test(id)).map(({ id }) => id);
    const count = (ls) => map.queryRenderedFeatures({ layers: ls }).length;
    return { leg: 'in', zoom: map.getZoom(), ground: count(ground), rail: count(rail), bus: count(bus) };
  });
  const steps = [];
  for (let z = place.lo; z <= place.hi + 1e-9; z += 0.1) {
    const zoom = Math.round(z * 10) / 10;
    await go(page, zoom, place.lat, place.lon);
    steps.push(await readGap());
  }
  write('drawing-gap-clean.json', { about: 'Alameda, zoom 14.0 to 15.0 in 0.1 steps: ground and transit drawn at every step, so no frame has ground without transit.', frames: steps });
  const planted = [];
  for (const [i, s] of steps.entries()) {
    await go(page, s.zoom, place.lat, place.lon);
    const hideIt = i >= 5 && i <= 7;
    if (hideIt) {
      const hideLines = () => page.evaluate(() => { const m = window.sheetsMap; for (const l of m.getStyle().layers) if (l.type === 'line' && /^(rail|bus)/.test(l.id)) m.setLayoutProperty(l.id, 'visibility', 'none'); m.triggerRepaint(); });
      await hideLines();
      await page.evaluate(() => new Promise((ok) => setTimeout(ok, 200)));
      await hideLines();
      await page.evaluate(() => new Promise((ok) => setTimeout(ok, 150)));
    }
    planted.push(await readGap());
    if (hideIt) await page.evaluate(() => { const m = window.sheetsMap; for (const l of m.getStyle().layers) if (l.type === 'line' && /^(rail|bus)/.test(l.id)) m.setLayoutProperty(l.id, 'visibility', 'visible'); m.triggerRepaint(); });
  }
  write('drawing-gap-planted.json', { about: 'Alameda, the same steps with every rail and bus line hidden at zooms 14.5, 14.6 and 14.7: ground is drawn and transit is not for three steps, a stall.', frames: planted });
  await ctx.close();
}

await browser.close();
