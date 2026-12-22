// Records what the front page needs before its map loads, from the site itself: the opening
// view (#poster's data-view, so a link to another view skips the early fetch), the drawing
// fingerprint, the early tile zooms, and the GL programs (public/data/programs.json for the
// publish check). The page shows an inline loading sketch, not a picture, so no screenshot
// is taken any more (#250).
//
//   node scripts/poster.mjs [site]
//
// scripts/poster-build.mjs runs this at the end of every build, on the site just built.
import { chromium } from 'playwright';
import { chromiumArgs } from './lib/browser-args.mjs';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { readPack } from './lib/basemap.mjs';
import { gunzipSync } from 'node:zlib';
import { readdir } from 'node:fs/promises';
import { openingTilePaths } from './lib/opening-tiles.mjs';

const site = process.argv[2] ?? 'https://rtd-system-map.pages.dev/';
const PAGE = fileURLToPath(new URL('../public/index.html', import.meta.url));
// The page sizes the recording is checked at, in CSS pixels (a phone and a wider screen).
const SIZES = [
  { name: 'phone', width: 480, height: 960, scales: [2] },
  { name: 'wide', width: 1800, height: 1200, scales: [1, 2] },
];
// The GL programs the opening view is drawn with (vertex and fragment source, as MapLibre links
// them), for the page to build in a worker before the map asks (index.html's head).
const RECORD_PROGRAMS = () => {
  window.linkedPrograms = [];
  const proto = WebGL2RenderingContext.prototype;
  const { shaderSource, createShader, attachShader, linkProgram } = proto;
  const shaders = new WeakMap(), attached = new WeakMap();
  proto.createShader = function (type) { const s = createShader.call(this, type); if (s) shaders.set(s, { type }); return s; };
  proto.shaderSource = function (s, text) { if (shaders.has(s)) shaders.get(s).text = text; return shaderSource.call(this, s, text); };
  proto.attachShader = function (p, s) { attached.set(p, [...(attached.get(p) ?? []), shaders.get(s)]); return attachShader.call(this, p, s); };
  proto.linkProgram = function (p) {
    const of = (type) => (attached.get(p) ?? []).find((s) => s?.type === type)?.text;
    window.linkedPrograms.push({ vertex: of(this.VERTEX_SHADER), fragment: of(this.FRAGMENT_SHADER) });
    return linkProgram.call(this, p);
  };
};
const programs = new Map();
let deep = false;
let tilesLogged = false;
// A view is recorded only once it is fully drawn: MapLibre idle, every source's
// tiles loaded, transit features actually on screen, and three frames in a row
// like that. A partial draw links only some programs (a CI run once recorded 3
// instead of 18), and a silently partial recording is worse than a failed build.
const DRAWN = () => {
  const m = window.sheetsMap;
  if (!m) { window.__drawnWhy = { map: false }; window.__stable = 0; return false; }
  // Tiles of the sources actually on screen (the poster env can leave an unused
  // source pending forever, which makes the map-wide areTilesLoaded() never true).
  const on = m.getStyle().layers.filter((l) => l.source && m.getLayer(l.id) && !m.getLayer(l.id).isHidden(m.getZoom()));
  const sources = [...new Set(on.map((l) => l.source))];
  const tiles = sources.every((id) => { const tm = m.style.tileManagers[id]; return !tm || tm.areTilesLoaded(); });
  const layers = m.getStyle().layers.filter((l) => l.source && l.source.startsWith('sheet-') && m.getLayer(l.id)).map((l) => l.id);
  let n = 0;
  try { n = m.queryRenderedFeatures({ layers }).length; } catch { n = 0; }
  // loaded() itself flickers in this environment, so it is reported, not required.
  const ok = !m.isMoving() && n > 0;
  // Tile readiness flickers while a source keeps loading, so it is required on the
  // passing frame rather than on every one of the stable frames.
  window.__drawnWhy = { map: true, loaded: m.loaded(), moving: m.isMoving(), tiles, transit: n, stable: window.__stable };
  window.__stable = ok ? (window.__stable || 0) + 1 : 0;
  window.__drawnWhy.stable = window.__stable;
  return window.__stable >= 2 && tiles;
};
const waitDrawn = async (page, what) => {
  try { await page.waitForFunction(DRAWN, null, { timeout: 90_000, polling: 'raf' }); }
  catch {
    const why = await page.evaluate(() => window.__drawnWhy).catch(() => null);
    throw new Error(`poster: ${what} never finished drawing within 90 s (${JSON.stringify(why)})`);
  }
};

const browser = await chromium.launch({ args: chromiumArgs() });
const views = new Set();
const drawings = new Set();
const earlies = new Set();
try {
  for (const theme of ['light', 'dark']) {
    for (const size of SIZES) {
      for (const scale of size.scales) {
        const page = await browser.newPage({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: scale, colorScheme: theme });
        await page.addInitScript(RECORD_PROGRAMS);
        // What the tile reader is actually given: a stale #poster stamp once made every
        // opening archive read come back as the wrong PMTiles magic (job 1789).
        await page.addInitScript(() => {
          window.__tileFetches = [];
          const of = window.fetch;
          window.fetch = async (...a) => {
            const url = typeof a[0] === 'string' ? a[0] : a[0]?.url ?? '';
            const r = await of(...a);
            if (url.includes('/tiles/') && window.__tileFetches.length < 60) {
              try {
                const b = new Uint8Array(await r.clone().arrayBuffer()).slice(0, 4);
                window.__tileFetches.push([url.split('/tiles/')[1], r.status, [...b].map((x) => x.toString(16).padStart(2, '0')).join('')]);
              } catch {}
            }
            return r;
          };
        });
        // SwiftShader on a CI runner is slow and jittery: one fresh-page retry
        // per config absorbs a transient timeout instead of losing the stamp.
        for (let attempt = 1; ; attempt++) {
          try {
            await page.goto(site, { timeout: 120_000, waitUntil: 'domcontentloaded' });
            await page.waitForFunction(() => window.sheetsReady && window.sheetsMap.loaded(), null, { timeout: 180_000 });
            await waitDrawn(page, `${theme}/${size.name}x${scale}`);
            break;
          } catch (e) {
            if (attempt >= 2) throw e;
            console.log(`poster: ${theme}/${size.name}x${scale} attempt ${attempt} timed out (${e.message.split('\n')[0]}), retrying`);
            await page.reload({ timeout: 120_000, waitUntil: 'domcontentloaded' }).catch(() => {});
          }
        }
        for (const p of await page.evaluate(() => window.linkedPrograms)) if (p.vertex && p.fragment) programs.set(`${p.vertex}\0${p.fragment}`, p);
        if (!await page.locator('#map').isVisible()) throw new Error('The map is not visible at the opening view');
        // Wait for the camera to settle, not a fixed 500ms: under software GL
        // the fit/centre can still be moving when loaded() first returns, which
        // made the same opening view record different centres per size (#733).
        await page.waitForFunction(() => {
          const m = window.sheetsMap; if (!m?.loaded()) return false;
          const c = m.getCenter(), z = m.getZoom();
          const prev = window.__posterCam;
          window.__posterCam = `${z}/${c.lat}/${c.lng}`;
          return prev === window.__posterCam;
        }, null, { timeout: 60_000, polling: 250 }).catch(() => {});
        const view = await page.evaluate(() => {
          const m = window.sheetsMap;
          const { lat, lng } = m.getCenter();
          return `${+m.getZoom().toFixed(2)}/${lat.toFixed(8)}/${lng.toFixed(8)}`;
        });
        const drawing = await page.evaluate(() => window.sheetsDrawing);
        if (!drawing) throw new Error('The map has no drawing fingerprint');
        // Each tile set the view is drawn from and the zoom of its tiles there, for the page to
        // fetch them as it loads (index.html, data-early).
        // loaded() can return before PMTiles tiles exist in the tile managers
        // on a slow runner (empty data-early on GitHub while the Mac stamps
        // ground+sheet-1); wait for the tiles themselves, then diagnose loudly.
        await page.waitForFunction(() => window.sheetsMap.areTilesLoaded ? window.sheetsMap.areTilesLoaded() : window.sheetsMap.loaded(), null, { timeout: 60_000, polling: 250 }).catch(() => {});
        const early = await page.evaluate(() => {
          const map = window.sheetsMap;
          const zoom = map.getZoom();
          const visible = new Set(map.getStyle().layers
            .filter(({ id, source }) => source && !map.getLayer(id).isHidden(zoom))
            .map(({ source }) => source));
          const zooms = {};
          for (const [name, tm] of Object.entries(map.style.tileManagers)) {
            if (!visible.has(name)) continue;
            const z = new Set(tm.getIds().map((id) => tm.getTileByID(id)?.tileID.canonical.z));
            if (z.size === 1 && tm.getSource().type === 'vector') zooms[name.startsWith('ground-') ? 'ground' : name] = [...z][0];
          }
          return Object.fromEntries(Object.entries(zooms).sort(([a], [b]) => a.localeCompare(b)));
        });
        if (!Object.keys(early).length) {
          const diag = await page.evaluate(() => Object.entries(window.sheetsMap.style.tileManagers ?? {}).map(([n, tm]) => `${n}:type=${tm.getSource?.().type},ids=${tm.getIds?.().length}`).join(' '));
          console.log(`poster: WARNING empty early tiles at ${theme}/${size.name}x${scale}; tileManagers: ${diag}`);
        }
        earlies.add(JSON.stringify(early));
        drawings.add(drawing);
        views.add(view);
        if (!tilesLogged) {
          tilesLogged = true;
          const tfs = await page.evaluate(() => window.__tileFetches || []);
          const kinds = {};
          for (const [, status, magic] of tfs) kinds[`${status}/${magic}`] = (kinds[`${status}/${magic}`] || 0) + 1;
          const common = Object.entries(kinds).sort((a, b) => b[1] - a[1])[0]?.[0];
          const odd = tfs.filter(([, status, magic]) => status !== 200 && status !== 206 || `${status}/${magic}` !== common);
          console.log(`poster: ${tfs.length} tile reads, ${JSON.stringify(kinds)}${odd.length ? `; unexpected: ${JSON.stringify(odd.slice(0, 5))}` : ''}`);
        }
        // The deepest drawing's programs too (#885): the opening view only ever draws
        // the district drawing, and the deepest drawing's own layers (stop dots, stop
        // letters, hall names) link programs no opening view has. Once is enough: a
        // program is its shader source, not its theme, size or scale. Wait for the
        // handoff to make the deepest drawing active: the loose "drawn" wait passed
        // while drawing 1 was still on screen at maxZoom, so the pass recorded nothing
        // and was removed as a false negative (#885).
        if (!deep) {
          deep = true;
          const before = programs.size;
          await page.evaluate(() => {
            const map = window.sheetsMap;
            map.jumpTo({ center: map.getCenter(), zoom: map.getMaxZoom() });
          });
          // The handoff's `active` only settles once the camera has stopped and the tiles are
          // in, which on a software-GL runner can take longer than a fixed two minutes; when
          // it did, every deploy failed here (the poster is the deploy's build step). Wait on
          // the map being idle at max zoom instead, which is the state the handoff settles to
          // (only the deepest drawing is gated in there), and treat the program linking as the
          // supplement it is (#885): a warning, never a failed build, when it does not settle.
          await page.waitForFunction(() => {
            const map = window.sheetsMap;
            return map && !map.isMoving() && map.isStyleLoaded() && (map.areTilesLoaded ? map.areTilesLoaded() : map.loaded());
          }, null, { timeout: 300_000, polling: 'raf' });
          await waitDrawn(page, 'the deepest drawing').catch((err) => console.log(`poster: WARNING the deepest drawing did not draw (${String(err).slice(0, 120)}); linking what is there`));
          const linked = await page.evaluate(() => window.linkedPrograms ?? []);
          for (const p of linked) if (p.vertex && p.fragment) programs.set(`${p.vertex}\0${p.fragment}`, p);
          console.log(`poster: deepest drawing recorded (${linked.length} programs linked on that page, ${programs.size - before} new)`);
        }
        await page.close();
      }
    }
  }
} finally {
  await browser.close();
}
if (earlies.size !== 1) throw new Error(`the views were drawn from different tiles: ${[...earlies].join(' | ')}`);
if (drawings.size !== 1) throw new Error('The views were captured from different drawings');
// Zoom must agree exactly; the centre may shift a hair between sizes (the
// layout fits the same intended view into very different boxes, #733), so
// allow a small tolerance around the first (canonical, light/phone) view and
// stamp that one. A genuinely different view still fails loudly.
{
  const parse = (v) => v.split('/').map(Number);
  const [cz, clat, clon] = parse([...views][0]);
  for (const v of views) {
    const [z, lat, lon] = parse(v);
    if (z !== cz || Math.abs(lat - clat) > 0.01 || Math.abs(lon - clon) > 0.01)
      throw new Error(`different sizes/themes show different views: ${[...views].join(', ')}`);
  }
  if (views.size > 1) console.log(`poster: layout-dependent centre shift tolerated, stamping canonical ${[...views][0]}`);
}
// Recorded with the drawing and MapLibre's version, which the publish check compares.
const maplibre = JSON.parse(await readFile(new URL('../node_modules/maplibre-gl/package.json', import.meta.url), 'utf8')).version;
// Sorted by shader source: the order programs are linked in depends on frame timing, so a
// build recorded a different order each run (queue task 860). The set is what the page builds.
const ordered = [...programs.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([, p]) => p);
await writeFile(new URL('../public/data/programs.json', import.meta.url), JSON.stringify({ drawing: [...drawings][0], maplibre, programs: ordered }));
console.log(`wrote public/data/programs.json (${programs.size} programs)`);
const [view] = views; // first recorded (light/phone) view; see tolerance check above
const [drawing] = drawings;
const [early] = earlies;
// The ground the opening view shows: the site's own, which the publish check compares with basemap/.
const ground = (await readPack())?.planet ?? '';

// Exact byte ranges of the opening view's tiles inside their PMTiles archives, stamped
// into #poster (data-ranges) so the head script fetches opening tiles directly — no
// header -> directory -> tile serial chain on first visit (#297). Derived from the built
// archives and this recorded view at the sizes the poster is recorded at; everything else
// still resolves through the loader.
async function openingRanges(view, earlyJson, archiveList) {
  const paths = openingTilePaths({ view, early: JSON.parse(earlyJson), sizes: SIZES });
  const find = (family, tz, tx, ty) => archiveList.find((e) => e.family === family && tz >= e.minZoom && tz <= e.maxZoom && (!e.bounds || (() => {
    const sh = tz - e.refZoom, rx = sh >= 0 ? Math.floor(tx / 2 ** sh) : tx * 2 ** (-sh), ry = sh >= 0 ? Math.floor(ty / 2 ** sh) : ty * 2 ** (-sh);
    const [a, b, c, d] = e.bounds; return rx >= a && rx < c && ry >= b && ry < d;
  })()));
  const u64 = (buf, off) => Number(buf.readBigUInt64LE(off));
  const rd = (buf, at) => { let v = 0, sh = 0, i = at; for (;;) { const b = buf[i++]; v += (b & 127) * 2 ** sh; if (b < 128) return [v, i]; sh += 7; } };
  const zxyId = (tz, tx, ty) => {
    const rot = (n, x, y, rx, ry) => { if (ry === 0) { if (rx === 1) { x = n - 1 - x; y = n - 1 - y; } const t = x; x = y; y = t; } return [x, y]; };
    let d = 0, x = tx, y = ty;
    for (let s2 = 2 ** (tz - 1); s2 > 0; s2 >>= 1) { const rx = (x & s2) > 0 ? 1 : 0, ry = (y & s2) > 0 ? 1 : 0; d += s2 * s2 * ((3 * rx) ^ ry); [x, y] = rot(s2, x, y, rx, ry); }
    let base = 0; for (let lev = 0; lev < tz; lev++) base += 4 ** lev;
    return base + d;
  };
  const byFile = new Map();
  for (const path of paths) {
    const m = /^\/tiles\/([^/]+)\/(\d+)\/(\d+)\/(\d+)\.pbf$/.exec(path);
    if (!m) continue;
    const a = find(m[1], +m[2], +m[3], +m[4]);
    if (a) { if (!byFile.has(a.file)) byFile.set(a.file, []); byFile.get(a.file).push({ path, z: +m[2], x: +m[3], y: +m[4] }); }
  }
  const ranges = {};
  for (const [file, list] of byFile) {
    const buf = await readFile(new URL(`../public/tiles/${file}`, import.meta.url));
    const rootOff = u64(buf, 8), rootLen = u64(buf, 16), tileOff = u64(buf, 56), intComp = buf[97], tileComp = buf[98];
    let raw = buf.subarray(rootOff, rootOff + rootLen);
    if (intComp === 2) raw = gunzipSync(raw);
    let [count, pos] = rd(raw, 0);
    const ids = [], lens = [], offs = [];
    let acc = 0;
    for (let i = 0; i < count; i++) { const [d, p2] = rd(raw, pos); pos = p2; acc += d; ids.push(acc); }
    pos = pos + count; // skip runLengths (same varint walk would be longer; recompute below properly)
    // Re-walk properly: runLengths, then lengths, then offsets.
    let at = rd(raw, 0)[1]; const take = (n2) => { const out = []; for (let i = 0; i < n2; i++) { const [v, p2] = rd(raw, at); at = p2; out.push(v); } return out; };
    take(count); const runsArr = take(count); const L = take(count), O = take(count);
    let prevEnd = tileOff;
    const abs = new Map();
    for (let i = 0; i < count; i++) { const o = O[i] === 0 ? prevEnd : tileOff + O[i] - 1; if (runsArr[i] > 0) abs.set(ids[i], o); prevEnd = o + L[i]; lens[i] = L[i]; offs[i] = o; }
    for (const t of list) {
      const id = zxyId(t.z, t.x, t.y), start = abs.get(id);
      if (start != null) ranges[t.path] = [file, start, start + lens[ids.indexOf(id)] - 1, tileComp];
    }
  }
  return ranges;
}

const attr = (v) => String(v).replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
const html = await readFile(PAGE, 'utf8');
if (!/<div id="poster"[^>]*>/.test(html)) throw new Error('index.html has no <div id="poster" data-view> to write the view in');
// The packed archives the opening view's ranges are read from (#297): recorded here, from
// archives.json as built, so the head warm-up and the loader start range reads with no
// archives.json round-trip (first visit). Empty when the build is loose (no packed tiles).
let archives = '';
try {
  const { archives: built } = JSON.parse(await readFile(new URL('../public/tiles/archives.json', import.meta.url), 'utf8'));
  archives = JSON.stringify(built);
} catch { /* loose build: nothing to embed */ }
const ranges = archives ? await openingRanges(view, early, JSON.parse(archives)) : {};
await writeFile(PAGE, html.replace(/<div id="poster"[^>]*>/, `<div id="poster" data-view="${view}" data-drawing="${drawing}" data-ground="${attr(ground)}" data-early="${attr(early)}" data-archives="${attr(archives)}" data-ranges="${attr(JSON.stringify(ranges))}">`));
console.log(`the view: ${view}`);
