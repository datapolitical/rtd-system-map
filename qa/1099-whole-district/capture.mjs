// #1099: which city and town names render at the whole-district views, and why not.
//
// Runs against the dev server on the job's port (PORT=8794 npm run dev):
//
//   node qa/1099-whole-district/capture.mjs before
//
// For each viewport (phone 390x844 at dpr 2, desktop 1280x800 at dpr 1), theme
// (light, dark) and whole-district zoom (8.75, 9.5, 10, 11) it opens the map at
// the hub, then for every city/town in the active place layer's source that
// projects into the screen it records what the style admits and what MapLibre
// placed:
//
// - the style's place filter, clause by clause (class, a name a station takes,
//   a register entry, the district, the planned side, the screen-edge rule):
//   whether the name passes it;
// - the names queryRenderedFeatures says were placed;
// - pixel proof: a picture of the map and one with the place layers' text
//   opacity at 0 (a paint-only pass, so placement is not rerun). The changed
//   pixels are cut into connected pieces and each piece is given to the
//   nearest placed name. A name is visible only if its own glyph ink is in
//   the picture.
//
// Writes <label>/results.json and the PNG pairs.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { chromiumArgs } from '../perf/browser-args.mjs';
import { decodePng } from '../screen/pixels.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, '../..');
const BASE = (process.env.CHECK_URL || `http://127.0.0.1:${process.env.PORT || 8794}`).replace(/\/$/, '');
const label = process.argv[2] ?? 'before';
const OUT = path.join(here, label);
await mkdir(OUT, { recursive: true });

const sheets = JSON.parse(await readFile(path.join(ROOT, 'public/data/sheets.json'), 'utf8'));
const HUB = sheets.hub;
const ZOOMS = [8.75, 9.5, 10, 11];
const VIEWPORTS = {
  phone: { width: 390, height: 844, dpr: 2, isMobile: true, hasTouch: true },
  desktop: { width: 1280, height: 800, dpr: 1, isMobile: false, hasTouch: false },
};

const settled = (page) => page.waitForFunction(() => {
  const m = window.sheetsMap;
  return window.sheetsReady && m && !m.isMoving() && m.isStyleLoaded() && m.areTilesLoaded();
}, null, { timeout: 180_000 });

const repaint = (page) => page.evaluate(async () => {
  const m = window.sheetsMap;
  await new Promise((ok) => { const t = setTimeout(ok, 10_000); m.once('idle', () => { clearTimeout(t); ok(); }); m.triggerRepaint(); });
  await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
});

const state = (page) => page.evaluate(() => {
  const m = window.sheetsMap;
  const ids = m.getStyle().layers.filter((l) => /^place-[\d.]+(-planned)?$/.test(l.id)).map((l) => l.id);
  const zoom = m.getZoom();
  const active = ids.filter((id) => { const l = m.getLayer(id); return l && zoom >= (l.minzoom ?? 0) && zoom < (l.maxzoom ?? 24); });
  const pool = active.length ? active : ids;
  const rendered = m.queryRenderedFeatures({ layers: ids }).filter((f) => f.properties?.name)
    .map((f) => ({ name: String(f.properties.name), side: f.properties.side ?? null, layer: f.layer.id,
      anchor: f.geometry ? m.project(f.geometry.coordinates) : null }));
  // The layer whose filter decides admission: the planned one if it draws, else the fallback.
  const base = pool.find((id) => rendered.some((r) => r.layer === id)) ?? pool.find((id) => !id.endsWith('-planned')) ?? pool[0];
  const baseLayer = base ? m.getLayer(base) : null;
  const filter = base ? m.getFilter(base) : null;
  const width = m.getContainer().clientWidth, height = m.getContainer().clientHeight;
  const source = baseLayer?.source ?? null;
  const candidates = [];
  if (source && filter) {
    const seen = new Set();
    for (const f of m.querySourceFeatures(source, { sourceLayer: 'place', validate: false })) {
      if (!f.properties?.name || f.geometry?.type !== 'Point') continue;
      const cls = String(f.properties.class ?? '');
      if (!['city', 'town'].includes(cls)) continue;
      const p = m.project(f.geometry.coordinates);
      if (p.x < -160 || p.x > width + 160 || p.y < -60 || p.y > height + 60) continue;
      const k = `${f.properties.name}|${Math.round(p.x)}|${Math.round(p.y)}`;
      if (seen.has(k)) continue;
      seen.add(k);
      candidates.push({ name: String(f.properties.name), cls, rank: Number(f.properties.rank ?? 99), point: { x: p.x, y: p.y } });
    }
  }
  // Each clause of the style's place filter, tested on its own.
  const clauseSets = [];
  for (const clause of (filter ?? []).slice(1)) {
    const text = JSON.stringify(clause);
    const kind = text.startsWith('["in",["get","class"]') ? 'class'
      : text.includes('"upcase"') ? 'station-name'
      : text.includes('historic district') ? 'register-entry'
      : text.startsWith('["within"') ? 'district'
      : text.startsWith('["has","side"]') ? 'planned-side'
      : text.startsWith('["!",["in",["get","name"]') ? 'screen-edge' : 'other';
    let names = null;
    try { names = [...new Set(m.querySourceFeatures(source, { sourceLayer: 'place', filter: ['all', clause], validate: false }).map((f) => String(f.properties.name)))]; } catch { names = null; }
    clauseSets.push({ kind, names });
  }
  // Station names actually lettered on this drawing, and the on-screen controls.
  const stationNames = [...new Set(m.queryRenderedFeatures({ layers: m.getStyle().layers.filter((l) => /^name-/.test(l.id)).map((l) => l.id) })
    .map((f) => String(f.properties?.name ?? f.properties?.label ?? '')).filter(Boolean))].sort();
  const box = m.getContainer().getBoundingClientRect();
  const controls = ['#finder .bar', '#steps', '#theme-toggle', '#locate-toggle', '#mode-control', '#live-status', '#live-button', '#go-line', '.go-panel', '#key-toggle', '#key-panel', '#credit']
    .flatMap((sel) => [...document.querySelectorAll(sel)]).filter((el) => el.offsetParent !== null || el.getClientRects().length)
    .map((el) => { const r = el.getBoundingClientRect(); return { sel: el.id ? `#${el.id}` : el.className, left: r.left - box.left, top: r.top - box.top, right: r.right - box.left, bottom: r.bottom - box.top }; })
    .filter((r) => r.right > r.left && r.bottom > r.top);
  return { zoom, center: m.getCenter().toArray(), layers: ids, active: pool, base, source, filter: filter ?? null, stationNames, controls,
    rendered: rendered.map((r) => ({ ...r, anchor: r.anchor ? { x: Math.round(r.anchor.x), y: Math.round(r.anchor.y) } : null })),
    candidates, clauseSets };
});

const setTextOpacity = (page, ids, value) => page.evaluate(({ ids, value }) => {
  const m = window.sheetsMap;
  for (const id of ids) m.setPaintProperty(id, 'text-opacity', value);
}, { ids, value });

// Changed pixels between two decoded pictures and their 8-connected pieces.
function inkParts(a, b, tol = 12) {
  const w = a.w, h = a.h, mask = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const j = i * 4;
    if (Math.abs(a.data[j] - b.data[j]) + Math.abs(a.data[j + 1] - b.data[j + 1]) + Math.abs(a.data[j + 2] - b.data[j + 2]) > tol) mask[i] = 1;
  }
  const seen = new Uint8Array(w * h), parts = [];
  for (let i = 0; i < w * h; i++) {
    if (!mask[i] || seen[i]) continue;
    let n = 0, sx = 0, sy = 0;
    const stack = [i]; seen[i] = 1;
    while (stack.length) {
      const k = stack.pop(), x = k % w, y = (k / w) | 0;
      n++; sx += x; sy += y;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const q = ny * w + nx;
        if (mask[q] && !seen[q]) { seen[q] = 1; stack.push(q); }
      }
    }
    parts.push({ px: n, x: sx / n, y: sy / n });
  }
  return parts;
}

const browser = await chromium.launch({ args: chromiumArgs() });
const results = [];
try {
  for (const theme of ['light', 'dark']) {
    for (const [viewport, vp] of Object.entries(VIEWPORTS)) {
      const ctx = await browser.newContext({
        viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: vp.dpr,
        isMobile: vp.isMobile, hasTouch: vp.hasTouch, colorScheme: theme,
        serviceWorkers: 'block', browserName: 'chromium',
      });
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto(`${BASE}/?theme=${theme}`, { waitUntil: 'domcontentloaded' });
      await settled(page);
      // The opening view as a rider first sees it, then the whole-district view
      // the Whole district button frames, then the drawings at the hub.
      const views = [{ kind: 'open' }, { kind: 'whole' }, ...ZOOMS.map((zoom) => ({ kind: 'zoom', zoom }))];
      for (const view of views) {
        if (view.kind === 'whole') {
          await page.click('#whole');
          await page.waitForFunction(() => !window.sheetsMap.isMoving(), null, { timeout: 60_000 });
          await settled(page);
        } else if (view.kind === 'zoom') {
          await page.evaluate(({ center, zoom }) => {
            location.hash = `${zoom}/${center[1]}/${center[0]}`;
            window.sheetsMap.jumpTo({ center, zoom });
          }, { center: HUB, zoom: view.zoom });
          await settled(page);
        }
        await page.waitForTimeout(700);
        const s = await state(page);
        const stem = `${view.kind === 'zoom' ? `z${String(view.zoom).replace('.', '_')}` : view.kind}-${theme}-${viewport}`;
        const onPath = path.join(OUT, `${stem}.png`);
        await page.screenshot({ path: onPath });
        await setTextOpacity(page, s.layers, 0);
        await repaint(page);
        const offPath = path.join(OUT, `${stem}-no-place.png`);
        await page.screenshot({ path: offPath });
        await setTextOpacity(page, s.layers, null);
        const [on, off] = [await decodePng(await readFile(onPath)), await decodePng(await readFile(offPath))];
        const parts = inkParts(on, off);
        const dpr = vp.dpr;
        const placed = s.rendered.map((r) => ({ ...r, px: 0, partPx: 0 }));
        for (const part of parts) {
          let best = null, bestD = Infinity;
          for (const n of placed) {
            if (!n.anchor) continue;
            const d = Math.hypot(n.anchor.x * dpr - part.x, n.anchor.y * dpr - part.y);
            if (d < bestD) { bestD = d; best = n; }
          }
          if (best && bestD < 260 * dpr) { best.px += part.px; best.partPx += 1; }
        }
        const passOf = (name) => {
          const out = {};
          for (const c of s.clauseSets) if (c.names) out[c.kind] = c.names.includes(name);
          return out;
        };
        const drawn = new Set(s.rendered.map((r) => r.name));
        const rows = s.candidates.map((c) => {
          const p = placed.filter((x) => x.name === c.name);
          const under = s.controls.find((r) => c.point.x >= r.left && c.point.x <= r.right && c.point.y >= r.top && c.point.y <= r.bottom);
          return { ...c, pass: passOf(c.name), rendered: drawn.has(c.name),
            stationNamed: s.stationNames.some((n) => n.toUpperCase() === c.name.toUpperCase()),
            underControl: under?.sel ?? null,
            inkPx: p.reduce((sum, x) => sum + x.px, 0), sides: [...new Set(p.map((x) => x.side ?? '-'))] };
        });
        // Names rendered but not among the source candidates (a tile edge, a class filter): keep them visible in the report.
        const extra = placed.filter((p) => !s.candidates.some((c) => c.name === p.name)).map((p) => ({ name: p.name, side: p.side, layer: p.layer, px: p.px }));
        results.push({ stem, zoom: s.zoom, center: s.center, theme, viewport, base: s.base, source: s.source,
          filter: s.filter, clauseKinds: s.clauseSets.map((c) => c.kind), stationNames: s.stationNames, controls: s.controls,
          rows, extra, inkParts: parts.length, inkPx: parts.reduce((sum, p) => sum + p.px, 0) });
        const shown = rows.filter((r) => r.rendered && r.inkPx > 0).map((r) => r.name);
        const dropped = rows.filter((r) => !r.rendered).length;
        console.log(`${stem}: in view ${rows.length}, drawn ${shown.length}, dropped ${dropped}`);
      }
      if (errors.length) console.log(`${theme} ${viewport} page errors:`, errors.slice(0, 10));
      await ctx.close();
    }
  }
} finally {
  await browser.close();
}
await writeFile(path.join(OUT, 'results.json'), JSON.stringify({ base: BASE, capturedAt: new Date().toISOString(), hub: HUB, zooms: ZOOMS, results }, null, 2) + '\n');
console.log(`wrote ${path.join(OUT, 'results.json')}`);
