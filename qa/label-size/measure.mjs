// Measures the smallest map text on a phone, per label kind (#1140).
//
// For each place (downtown, a dense bus area, a suburb), each zoom the issue
// names (11, 13, 15, 16), and both themes, this opens the current sheet map at
// 390 x 844 CSS px, device scale 3, Chromium, and records:
//   - every active symbol layer's text-size, evaluated from the style at that
//     zoom (qa/lib/inpage.js qa.textSize, the style's own expressions);
//   - a sample label's rendered glyph height, measured in device pixels from
//     the capture itself: the same frame with every text-opacity set to 0,
//     diffed against the drawn frame, inside the label's placed box.
//
// Writes qa/label-size/captures/<theme>/<place>-z<zoom>.png and
// qa/label-size/records/<theme>-<place>-z<zoom>.json. REPORT.md is generated
// from the records by report.mjs.
//
//   node qa/label-size/measure.mjs [--only downtown] [--themes light,dark]
//
// The dev server must be up on PORT (npm run dev).
import { chromium, devices } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { checkURL } from '../../scripts/lib/ports.mjs';
import { stubAnalytics } from '../lib/analytics.mjs';
import { install } from '../lib/detect.mjs';
import { PLACES, ZOOMS, kindOf } from './kinds.mjs';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const OUT = path.join(ROOT, 'qa', 'label-size');
const BASE = checkURL();
const THEMES = ['light', 'dark'];
const DPR = 3;

// Layers that are marks, not words: their text is invisible (text-opacity 0)
// and only keeps other lettering off. Excluded before anything is measured.
const KEEP_OFF = /^keep-off/;

const arg = (name) => {
  const at = process.argv.indexOf(`--${name}`);
  return at > 0 ? process.argv[at + 1] : null;
};
const only = arg('only') ? arg('only').split(',') : null;
const themes = arg('themes') ? arg('themes').split(',') : THEMES;

function launch() {
  return chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
}

const phone = { ...devices['iPhone 14'] };
delete phone.defaultBrowserType;

async function open(browser, theme) {
  const context = await browser.newContext({ ...phone, viewport: { width: 390, height: 844 }, deviceScaleFactor: DPR, colorScheme: theme, serviceWorkers: 'block' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await stubAnalytics(page);
  await page.addInitScript(() => { try { localStorage.setItem('live', 'off'); } catch {} });
  await page.goto(`${BASE}/?theme=${theme}#13/39.7530/-105.0002`, { waitUntil: 'domcontentloaded', timeout: 90_000 });
  await page.waitForFunction(() => window.sheetsReady && window.sheetsMap && window.sheetsMap.loaded(), null, { timeout: 120_000 });
  await page.evaluate(() => { window.__map = window.sheetsMap; });
  await install(page);
  await page.evaluate(() => window.__qa.settle(700, 20_000));
  return { context, page, errors };
}

// Read every active, visible, word-drawing symbol layer at the current view.
async function readLayers(page) {
  return page.evaluate(async () => {
    const m = window.__map, qa = window.__qa, z = m.getZoom();
    const { evaluate } = await import('/js/evaluate.js');
    const rows = [];
    for (const S of m.getStyle().layers) {
      if (S.type !== 'symbol' || S.layout?.['text-field'] == null) continue;
      const L = m.getLayer(S.id);
      if (!L || z < (L.minzoom ?? 0) || z >= (L.maxzoom ?? 99)) continue;
      let opacity = 1;
      try { opacity = qa.value(S.id, 'text-opacity', {}, 'paint'); } catch {}
      if (opacity === 0) continue;
      if (/^keep-off/.test(S.id)) continue;
      let feats = [];
      try { feats = m.queryRenderedFeatures({ layers: [S.id] }); } catch {}
      const propSets = feats.slice(0, 12).map((f) => f.properties);
      const sizes = [], steady = [];
      const expr = m.getLayoutProperty(S.id, 'text-size');
      for (const props of (propSets.length ? propSets : [{}])) {
        try {
          const v = qa.textSize(S.id, props);
          if (typeof v === 'number' && Number.isFinite(v)) sizes.push(v);
        } catch {}
        // Half a zoom in, where a label introduced at this drawing's own zoom
        // has finished growing from three quarters (style.js smoothLayer).
        try {
          const v = evaluate(expr, { zoom: z + 0.5, props, state: {} });
          if (typeof v === 'number' && Number.isFinite(v)) steady.push(v);
        } catch {}
      }
      rows.push({
        id: S.id, minzoom: L.minzoom ?? 0, maxzoom: L.maxzoom ?? 24,
        features: feats.length, sizes: [...new Set(sizes)].sort((a, b) => a - b),
        steady: [...new Set(steady)].sort((a, b) => a - b),
        field: typeof S.layout['text-field'] === 'string' ? S.layout['text-field'] : 'expression',
      });
    }
    return { zoom: z, center: { lat: m.getCenter().lat, lon: m.getCenter().lng }, rows };
  });
}

// Candidate label boxes for the glyph sample: every placed box of a text
// layer that sits in the uncovered part of the screen, with how much other
// placed ink overlaps it (a clean box measures one label, not two). Node
// diffs the captures and picks the first candidate whose ink height matches
// its text size.
async function readSamples(page, layers) {
  return page.evaluate((layers) => {
    const qa = window.__qa;
    const placed = qa.placed();
    const area = qa.area();
    const byLayer = new Map();
    for (const p of placed) {
      const [x1, y1, x2, y2] = p.box;
      if (x2 - x1 < 3 || y2 - y1 < 3) continue;
      for (const id of p.layers) {
        if (!byLayer.has(id)) byLayer.set(id, []);
        byLayer.get(id).push(p);
      }
    }
    const out = [];
    for (const l of layers) {
      if (!l.sizes.length) continue;
      const size = l.sizes[0];
      for (const p of byLayer.get(l.id) ?? []) {
        const [x1, y1, x2, y2] = p.box;
        const w = x2 - x1, h = y2 - y1;
        if (x1 < area.x0 || y1 < area.y0 || x2 > area.x1 || y2 > area.y1) continue;
        let clash = 0;
        for (const q of placed) {
          if (q.key === p.key) continue;
          const ix = Math.min(x2, q.box[2]) - Math.max(x1, q.box[0]);
          const iy = Math.min(y2, q.box[3]) - Math.max(y1, q.box[1]);
          if (ix > 0 && iy > 0) clash += ix * iy;
        }
        const props = p.props ?? {};
        out.push({ layer: l.id, size, box: p.box, w, h, clash: clash / (w * h), boxLayers: p.layers,
          text: props.text ?? props.label ?? props.name ?? props.route ?? props.shield ?? null });
      }
    }
    return out.sort((a, b) => a.size - b.size || a.clash - b.clash || a.w * a.h - b.w * b.h);
  }, layers);
}

// The drawn frame with every word's text-opacity set to 0 (placement does not
// change: opacity is paint, not layout), so a diff of the two frames is the
// text's own ink and halo.
async function groundShot(page) {
  const restore = await page.evaluate(() => {
    const m = window.__map;
    const saved = [];
    for (const S of m.getStyle().layers) {
      if (S.type !== 'symbol' || S.layout?.['text-field'] == null) continue;
      const L = m.getLayer(S.id);
      if (!L || m.getZoom() < (L.minzoom ?? 0) || m.getZoom() >= (L.maxzoom ?? 99)) continue;
      const old = m.getPaintProperty(S.id, 'text-opacity');
      if (old === 0) continue;
      saved.push([S.id, old]);
      m.setPaintProperty(S.id, 'text-opacity', 0);
    }
    m.triggerRepaint();
    return saved;
  });
  await page.evaluate(() => new Promise((r) => {
    const m = window.__map;
    if (!m.isMoving() && m.loaded()) { m.once('idle', r); m.triggerRepaint(); } else m.once('idle', r);
  }));
  const shot = await page.screenshot();
  await page.evaluate((saved) => {
    const m = window.__map;
    for (const [id, old] of saved) m.setPaintProperty(id, 'text-opacity', old ?? 1);
    m.triggerRepaint();
  }, restore);
  return shot;
}

async function decode(buffer) {
  const image = await loadImage(buffer);
  const canvas = createCanvas(image.width, image.height);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(image, 0, 0);
  const { data } = ctx.getImageData(0, 0, image.width, image.height);
  return { w: image.width, h: image.height, data: new Uint8Array(data.buffer, data.byteOffset, data.length) };
}

// The ink of one sampled label: the changed pixels inside its placed box.
// `strong` keeps only pixels changed by more than a halo's blend (the glyph
// core); `any` is every changed pixel (glyph and halo) for comparison.
function inkHeight(a, b, box, dpr) {
  const [x1, y1, x2, y2] = box.map((v) => Math.max(0, Math.round(v * dpr)));
  let sy0 = Infinity, sy1 = -1, ay0 = Infinity, ay1 = -1, strong = 0, any = 0;
  for (let y = Math.max(0, y1); y < Math.min(a.h, y2); y++) {
    for (let x = Math.max(0, x1); x < Math.min(a.w, x2); x++) {
      const i = (y * a.w + x) * 4;
      const d = Math.max(Math.abs(a.data[i] - b.data[i]), Math.abs(a.data[i + 1] - b.data[i + 1]), Math.abs(a.data[i + 2] - b.data[i + 2]));
      if (d > 8) { any++; if (y < ay0) ay0 = y; if (y > ay1) ay1 = y; }
      if (d > 90) { strong++; if (y < sy0) sy0 = y; if (y > sy1) sy1 = y; }
    }
  }
  return {
    strongPx: strong, anyPx: any,
    strongHeight: sy1 >= sy0 ? (sy1 - sy0 + 1) / dpr : null,
    anyHeight: ay1 >= ay0 ? (ay1 - ay0 + 1) / dpr : null,
  };
}

async function view(page, place, zoom, theme, name) {
  await page.evaluate(({ zoom, lat, lon }) => { window.__map.jumpTo({ zoom, center: [lon, lat] }); }, { zoom, ...place });
  await page.evaluate(() => window.__qa.settle(700, 20_000));
  const shot = await page.screenshot();
  await mkdir(path.join(OUT, 'captures', theme), { recursive: true });
  await writeFile(path.join(OUT, 'captures', theme, `${name}.png`), shot);
  const read = await readLayers(page);
  const candidates = await readSamples(page, read.rows);
  const ground = await groundShot(page);
  const [drawn, plain] = [await decode(shot), await decode(ground)];
  const byKind = new Map();
  for (const c of candidates) {
    const k = kindOf(c.layer);
    if (!byKind.has(k)) byKind.set(k, []);
    byKind.get(k).push(c);
  }
  const samples = [];
  for (const [kind, cands] of byKind) {
    for (const c of cands.slice(0, 12)) {
      if (new Set(c.boxLayers.map(kindOf)).size > 1) continue;
      const ink = inkHeight(drawn, plain, c.box, DPR);
      if (ink.strongPx < 10 || ink.strongHeight == null) continue;
      const ratio = ink.strongHeight / c.size;
      if (ratio < 0.45 || ratio > 1.2) continue;
      samples.push({ kind, ...c, ...ink, ratio });
      break;
    }
  }
  const record = { theme, place: name.split('-z')[0], zoom, requested: { zoom, ...place }, actual: read.center, rows: read.rows, samples };
  await mkdir(path.join(OUT, 'records'), { recursive: true });
  await writeFile(path.join(OUT, 'records', `${theme}-${name}.json`), JSON.stringify(record, null, 1));
  const drawnKinds = new Set(read.rows.filter((r) => r.features).map((r) => r.id));
  console.log(`${theme} ${name}: ${read.rows.length} active text layers, ${drawnKinds.size} drawing features, ${samples.length} glyph samples`);
  return record;
}

const browser = await launch();
let failed = null;
try {
  for (const theme of themes) {
    const { context, page, errors } = await open(browser, theme);
    for (const [placeName, place] of Object.entries(PLACES)) {
      if (only && !only.includes(placeName)) continue;
      for (const zoom of ZOOMS) await view(page, place, zoom, theme, `${placeName}-z${zoom}`);
    }
    if (errors.length) failed = errors;
    await context.close();
  }
} finally {
  await browser.close();
}
if (failed) {
  console.error(`page errors: ${failed.join(' | ')}`);
  process.exitCode = 1;
}
