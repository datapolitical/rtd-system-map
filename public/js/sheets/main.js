// The production drawings on one continuous camera.
import * as maplibregl from '/vendor/maplibre-gl.mjs';
import { wholeFit, roomFrom, latShift, openingZoomFor } from './fit.js';
import { SHEETS, DRAWINGS, OPENING, OPENING_ZOOM, LOWEST, HIGHEST, drawingAt, TILE_LAYER, sample, NAME_SIZE, NUMBER_SIZE, numberOffset, ROW_HEIGHT, busStreetWidth, RAIL_GAP, sheetStyle, PALETTES, GROUP, GROUP_INK, PLACE_SIZE, PLACE_MAJOR_RANK, AREA_SPACING, AREA_MAX_WIDTH, expressInk, airportInk, shortStreet, EXPRESS_SHIELD, AIRPORT_PLANE, PLANE_PATH, routeEndLayers } from './style.js';
import { endMetresPerPx, nearStationNames, plannedEnds, routeEndFeatures, routeEndRoom, withoutStationEnds } from './route-ends.js';
import { clearPoint } from './view.js';
import { drawingHandoff, drawingId, installDrawingLayersSoon } from './drawing-handoff.js';
import { themePlan, applyThemeOps } from './theme-switch.js';
import { createLoaderFromManifest, createPmtilesLoader } from './pmtiles.js';
import { createNetNotice, createPulse, retrying } from './net-retry.js';
import { withLandmarks } from './zoomin.js';
import { routeStopSource, routeStopLayers, nearestStop, nearestMark, markCenter } from '../route-stops.js';
import { KEEPOUT_SOURCE, keepoutLayer, watchKeepout, controlRects, nameChromeHeld, letteringScale, heldLabelPart, heldLabelEntries, heldLabelChanges } from './keepout.js';
import { MAP_TIMES, isMapTime, timeLabel, timeName } from './times.js';

// Inlined from startup.js (watchWebglContext) - avoids static import
function watchWebglContext(map, el) {
  if (!map || !el) return;
  map.on('webglcontextlost', () => { el.textContent = 'The map couldn\'t load. Reload the page to try again.'; el.hidden = false; });
  map.on('webglcontextrestored', () => { el.hidden = true; });
}

// Inlined from lang.js (mapLocale) - avoids static import for map creation
const mapTitles = {
  en: "Map of RTD bus and rail service. Tap a line, a station or a stop to hear what it is, or use the next button, List what's in view",
  es: 'Mapa del sistema de autobús y tren de RTD. Toca una línea, una estación o una parada para saber qué es, o usa el botón siguiente, Ver qué hay en pantalla',
};
function detectLanguage(tag) { return /^es(?:-|$)/i.test(String(tag ?? '')) ? 'es' : 'en'; }
function mapLocale() {
  const lang = document.documentElement.dataset.lang ?? navigator.languages?.[0] ?? navigator.language;
  return { 'Map.Title': mapTitles[detectLanguage(lang)] };
}

// Deferred modules (load after sheetsready or on first use)
let langCode = null, langPromise = null;
const loadLang = () => (langPromise ??= import('../lang.js').then((m) => { langCode = m; return m; }).catch((e) => { langPromise = null; throw e; }));
let programsCode = null, programsPromise = null;
const loadPrograms = () => (programsPromise ??= import('./programs.js').then((m) => { programsCode = m; return m; }).catch((e) => { programsPromise = null; throw e; }));
let overlaysCode = null, overlaysPromise = null;
const loadOverlays = () => (overlaysPromise ??= import('./overlays.js').then((m) => { overlaysCode = m; return m; }).catch((e) => { overlaysPromise = null; throw e; }));

// Modules the first frame does not need (load speed, Principle 2): they load
// after sheetsready, or on first use, and every control awaits them. Only
// what the opening view draws — maplibre, style.js (and its zoomin/color),
// fit, drawing-handoff, route-stops, keepout, view, and the
// pmtiles loader (needed before the map is made, #967) — stays static and
// preloaded. pick/say/live-phrases are tap-time words; address is read at
// once below but its file is tiny and share links must open exactly; faults
// observes only, so it starts after the first frame; locate's button waits
// for a tap; key/key-slot serve the Key panel and the stop-group key.
// lang (installLanguage) and programs (prewarmPrograms) are deferred to after sheetsready.
//   defer: dynamic import() after sheetsready, following live.js/panel.
let pickCode = null, sayCode = null, addressCode = null, locateCode = null, keyCode = null, keySlotCode = null, faultsCode = null;
let pickPromise = null, sayPromise = null, addressPromise = null, locatePromise = null, keyPromise = null, keySlotPromise = null, faultsPromise = null;
// A failed import must not poison the module for the page's life: clear the
// cached promise on rejection (and rethrow) so the next tap/use retries it.
const retryable = (get, set, load) => () => (get() ?? set(load().catch((e) => { set(null); throw e; })));
const loadPick = retryable(() => pickPromise, (p) => (pickPromise = p), () => import('./pick.js').then((m) => { pickCode = m; return m; }));
const loadSay = retryable(() => sayPromise, (p) => (sayPromise = p), () => import('./say.js').then((m) => { sayCode = m; return m; }));
const loadAddress = retryable(() => addressPromise, (p) => (addressPromise = p), () => import('./address.js').then((m) => { addressCode = m; return m; }));
const loadLocate = retryable(() => locatePromise, (p) => (locatePromise = p), () => import('../locate.js').then((m) => { locateCode = m; return m; }));
const loadKey = retryable(() => keyPromise, (p) => (keyPromise = p), () => import('./key.js').then((m) => { keyCode = m; return m; }));
const loadKeySlot = retryable(() => keySlotPromise, (p) => (keySlotPromise = p), () => import('./key-slot.js').then((m) => { keySlotCode = m; return m; }));
// Small synchronous fallbacks so a tap or a settling in the milliseconds
// before the deferred files land behaves exactly as before.
const routeName = (r) => (sayCode ? sayCode.routeName(r) : (r.mode === 'rail' ? `${r.route} Line` : `Route ${r.route}`));
const zoomSaid = (z) => (sayCode ? sayCode.zoomSaid(z) : `Zoom ${Number(z.toFixed(2))}`);
const pickSaid = (p) => (sayCode ? sayCode.pickSaid(p) : (p ? `${routeName(p)} shown, the rest faded` : 'Cleared'));
const cardSaid = (d) => (sayCode ? sayCode.cardSaid(d) : '');
const inkOn = (c) => (sayCode ? sayCode.inkOn(c) : '#10151d');
const routeList = (t) => (pickCode ? pickCode.routeList(t) : String(t ?? '').split(/,\s*/).map((r) => r.trim()).filter(Boolean));
const keyBottomAnchor = ({ tipVisible = false, locateTop = null, statusTop = null, tipTop = null, stepsTop }) => {
  const tops = [stepsTop];
  if (Number.isFinite(locateTop)) tops.push(locateTop);
  if (Number.isFinite(statusTop)) tops.push(statusTop);
  if (tipVisible && Number.isFinite(tipTop)) tops.push(tipTop);
  return Math.min(...tops);
};

// Build a Directions link to Google Maps (or Apple Maps on Apple devices) for a place.
function directionsLink(lat, lon, name) {
  const isApple = /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent);
  const encodedName = encodeURIComponent(name);
  if (isApple) {
    return `https://maps.apple.com/?daddr=${lat},${lon}&dirflg=r&t=m`;
  }
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}&travelmode=transit`;
}

// address.js is needed before the camera is set, so it loads now in parallel
// with meta/sheets (below), still off the modulepreload list: parse overlaps
// the data fetches instead of queuing behind them.
const addressReady = loadAddress();

// What the rider opens over the map (a card, the search results, the Key, Go) is one
// history entry (#1139, overlays.js): Back closes it before it leaves the site. It is
// wired once the mode control exists (below); until then, and while nothing opens, this
// does nothing. Opens and closes queue one sync, so a tap that closes one thing and opens
// another is one change, not a Back in between.
let overlayHistory = null;
let overlaySyncQueued = false;
// Only what the rider opens earns an entry. A card or a mode that came with the link is the
// first view: Back from it leaves the site as it always did (issue #1139).
let overlaysArmed = false;
for (const type of ['pointerdown', 'keydown', 'touchstart']) addEventListener(type, () => { overlaysArmed = true; }, { capture: true, passive: true, once: true });
const syncOverlays = () => {
  if (!overlaysArmed || overlaySyncQueued) return;
  overlaySyncQueued = true;
  queueMicrotask(() => { overlaySyncQueued = false; overlayHistory?.sync(); });
};

// Start the map's worker downloading while the two small files below load. With ?timing, the
// worker carries a stopwatch (timing.js sets the address).
if (window.timingWorker) maplibregl.setWorkerUrl(window.timingWorker);
performance.mark('rtd:main');
maplibregl.prewarm();
// Room to list every file and tile the first visit fetches, for the offline cache (sw.js, below).
performance.setResourceTimingBufferSize?.(2000);

const scheme = matchMedia('(prefers-color-scheme: dark)');
const root = document.documentElement;
let manualTheme = root.dataset.themeManual === 'true';
const theme = () => root.dataset.theme ?? (scheme.matches ? 'dark' : 'light');
// #519 (Chris's choice): bus lines pass UNDER rail at crossings by default (style.js).
// ?bridge=off is a QA comparison switch only; over/tick remain available for reference.
const bridgeParam = new URLSearchParams(location.search).get('bridge');
const bridge = ['off', 'over', 'tick'].includes(bridgeParam) ? bridgeParam : 'under';
let liveView = null;
let locateView = null;
// The zoom each sheet is drawn for: what an address says, whatever the screen.
const zooms = SHEETS.map((s) => s.zoom);

// Both at once: neither needs the other (index.html has already asked for them).
const search = new URLSearchParams(location.search);
const usePmtiles = search.get('tiles') !== 'loose';
// Tiles waiting for the network say so, once, under the loading line (#1141):
// the notice counts waiting reads, and each read retries with a backoff, on
// the browser's online event, or as soon as any other read succeeds.
const netNotice = createNetNotice(document.querySelector('#tile-status'));
const netRead = { pulse: createPulse(), onTrouble: () => netNotice.trouble(), onFine: () => netNotice.fine() };
const [meta, { hub, stations, colors, drawing, district, frame: wholeFrame, groups: stopGroups = [], lists = {}, drawingLists, routes: drawnRoutes = null } = {}, pmtilesLoader] = await Promise.all([
  fetch(new URL('../../data/meta.json', import.meta.url)).then((r) => r.json()),
  fetch(new URL('../../data/sheets.json', import.meta.url)).then((r) => r.json()).catch(() => ({})),
  usePmtiles ? Promise.resolve().then(() => {
    // The build-time archive list stamped into #poster (data-archives) means no
    // archives.json round-trip before the first tile range (#297); fall back to fetching it.
    let stamped = [];
    try { stamped = JSON.parse(document.getElementById('poster')?.dataset.archives || '[]'); } catch { stamped = []; }
    return stamped.length ? createLoaderFromManifest({ version: 1, archives: stamped }, new URL('../../tiles/', import.meta.url).href, null, undefined, netRead) : createPmtilesLoader(new URL('../../tiles/archives.json', import.meta.url).href, netRead);
  }).catch(() => null) : null,
]);
window.sheetsDrawing = drawing;
const [[west, south], [east, north]] = meta.bounds.core;

// An address keeps its fractional camera, including old links at sheet zooms.
const [[minLon, minLat], [maxLon, maxLat]] = meta.bounds.routes;
// Keep the district pannable and let the viewport fit at the minimum zoom.
const bounded = [[minLon - 0.3, minLat - 0.3], [maxLon + 0.3, maxLat + 0.3]];
function roomy() {
  const x = (lon) => (lon + 180) / 360;
  const y = (lat) => 0.5 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / (2 * Math.PI);
  const lon = (u) => u * 360 - 180;
  const lat = (v) => (360 / Math.PI) * Math.atan(Math.exp((0.5 - v) * 2 * Math.PI)) - 90;
  const box = document.getElementById('map');
  const world = 512 * 2 ** LOWEST;
  const [halfX, halfY] = [box.clientWidth / world / 2, box.clientHeight / world / 2];
  const [[w, s], [e, n]] = bounded;
  return [[lon(x(w) - halfX), lat(y(s) + halfY)], [lon(x(e) + halfX), lat(y(n) - halfY)]];
}

const onMap = ([lon, lat]) => {
  const [[w, s], [e, n]] = roomy();
  return lon >= w && lon <= e && lat >= s && lat <= n;
};
const { readView, writeView, withMode, withTime, drawsRoute, renamedRoutes } = await addressReady;
const view = readView(location.hash);
const asked = view?.center && !onMap(view.center) ? null : view;
// The time the lines are drawn for (#11): the address's, or weekday daytime. The reader
// picks another in the Key; the map never switches to the current time on its own.
let chosenTime = isMapTime(asked?.time) ? asked.time : 'weekday';
const clampZoom = (z) => Math.max(LOWEST, Math.min(HIGHEST, z));
// The width of the search bar's one breakpoint: from here a screen is a tablet or a desktop.
const WIDE_SCREEN = 768;
// The opening view sits below the search bar, not under it (#114 19): the bar's height in
// ground, at the opening zoom, moves the centre north so the N line's end and letter show.
const topBar = () => (document.querySelector('#finder .bar')?.getBoundingClientRect().bottom ?? 0) + 4;
const home = hub
  ? [hub[0], hub[1] - 0.035 + latShift(topBar(), hub[1], OPENING_ZOOM)]
  : [(west + east) / 2, (south + north) / 2];
// The southern end of the drawn network, from the build's own extent (never a place named here).
const southEnd = meta.bounds.network?.[0]?.[1] ?? meta.bounds.stations?.[0]?.[1];
// The opening zoom: on a wide screen it is fitted so that southern end clears the bottom
// controls instead of being cut by the edge. A phone keeps the opening sheet's own zoom,
// where its southern end runs off the screen on purpose.
const startZoom = () => {
  if (asked?.zoom != null || innerWidth < WIDE_SCREEN || southEnd == null) return OPENING_ZOOM;
  const box = document.getElementById('map')?.getBoundingClientRect();
  if (!box) return OPENING_ZOOM;
  const steps = document.querySelector('#steps')?.getBoundingClientRect();
  const bottom = steps ? Math.max(0, box.bottom - steps.top) : 0;
  return openingZoomFor({ height: box.height, bottom }, southEnd, home[1], OPENING_ZOOM);
};
const start = clampZoom(startZoom());
const initialDrawing = drawingAt(start);
let routeLines = asked?.pick?.mode === 'bus';
let openingZoom = !asked;

// The glyphs and tiles of the opening view, fetched by the page's head (index.html, early) as it
// loads, are handed to the map here, so the first drawing doesn't wait for requests the map makes
// only once it lays it out. Anything else is fetched here as it is asked for, by the page rather
// than the map's worker, so the service worker sees it (sw.js). A tile the site doesn't have is
// empty: the host answers a file it doesn't have with the front page.
const isTile = (path) => path.startsWith('/tiles/');
const notTile = (data) => new Uint8Array(data)[0] === 0x3c;
const readEarly = async (plain, signal) => {
  const path = new URL(plain).pathname;
  const response = await retrying(() => fetch(plain, { signal }), { signal, ...netRead });
  if (isTile(path) && !response.ok) return new ArrayBuffer(0);
  if (!response.ok) throw new Error(`${response.status} ${plain}`);
  const data = await response.arrayBuffer();
  // The front page comes back with the tiles' own type (public/_headers): it is known by its "<".
  return isTile(path) && notTile(data) ? new ArrayBuffer(0) : data;
};
let routeStopData = { type: 'FeatureCollection', features: [] };
const readRouteStops = routeStopSource(new URL('../../data/route-stops.geojson', import.meta.url));
let stopRequest = 0;
let stopStatus = '';
maplibregl.addProtocol('early', async ({ url }, abort) => {
  const plain = url.slice('early://'.length);
  const path = new URL(plain).pathname;
  // The opening view's archives were warmed by the head script (index.html): its range
  // reads are already in flight (and, on a repeat visit, answered by the worker's range
  // cache). Hand those bytes to the map first, as loose opening tiles are handed over,
  // instead of waiting for a fresh archive read to resolve the same tile (#297).
  const warmed = typeof window !== 'undefined' ? window.__pmtilesEarly?.[path] : null;
  if (warmed && isTile(path)) {
    const data = await warmed.catch(() => null);
    if (data?.byteLength) {
      const buf = data instanceof ArrayBuffer ? data : data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
      return { data: buf.slice(0) };
    }
    // Empty or failed warm-up: fall through to the loader and its tile-cache fallback below.
  }
  if (typeof pmtilesLoader !== 'undefined' && pmtilesLoader && isTile(path)) {
    let data;
    try {
      data = await pmtilesLoader.tile(path, abort.signal);
    } catch (error) {
      if (abort.signal.aborted) throw error;
      const saved = await caches.open('sheets-tiles-v3').then((cache) => cache.match(plain)).catch(() => null);
      if (saved) return { data: await saved.arrayBuffer() };
      throw error;
    }
    // No per-tile copy into sheets-tiles-v3: the service worker's range cache already
    // holds these bytes for repeat visits, and writing/scanning a second whole-tile
    // cache on the pan/zoom path cost time on every tile (review of PR #577).
    return { data };
  }
  const early = window.early?.[path];
  if (early) {
    const data = await early;
    // The continuous ground and a drawing's ground can ask for the same tile.
    // Keep the opening promise for both; each worker transfer needs its own buffer.
    // This is only the fixed startup set from index.html, never later views.
    if (data) return { data: data.slice(0) };
    // A failed page preload needs one shared retry, independent of either
    // consumer's cancellation, just like the original page-owned preload.
    const retry = window.early[path] === early ? (window.early[path] = readEarly(plain)) : window.early[path];
    try { return { data: (await retry).slice(0) }; }
    catch (error) {
      if (window.early[path] === retry) delete window.early[path];
      throw error;
    }
  }
  return { data: await readEarly(plain, abort.signal) };
});
// `only`: the drawings to install before the opening view is shown.
function mapStyle(t, only = null) {
  const style = sheetStyle(t, stations, colors, { district, routeLines, lists, drawingLists, continuous: true, only, bridge });
  style.sources['route-stops'] = { type: 'geojson', data: routeStopData };
  style.layers.push(...routeStopLayers(PALETTES[t]));
  // The picked route's end labels (#251): above every drawing's names, so they claim their
  // space and a city name beneath gives way, and under the keep-out so no control covers one.
  style.sources['route-ends'] = { type: 'geojson', data: routeEndFeatures(null) };
  style.layers.push(...routeEndLayers(PALETTES[t]));
  // Names keep out from under the page's controls (#366, keepout.js): the top layer, so it is placed before every name.
  style.sources[KEEPOUT_SOURCE] = { type: 'geojson', data: { type: 'FeatureCollection', features: [] } };
  style.layers.push(keepoutLayer(['Overpass Medium']));
  // Landmark names come before every other symbol layer, so they are placed last and give way (zoomin.js).
  // The last tier opens at the deepest sheet's own zoom (16), never past the map's maxZoom (16.6).
  withLandmarks(style, PALETTES[t], t, SHEETS.at(-1).zoom);
  const live = liveView?.styleParts(t, style.layers);
  if (live) {
    Object.assign(style.sources, live.sources);
    // A line's alert mark sits behind each sheet's labels and in front of its lines; the rest on top
    // (live.js belowLabels).
    for (const { before, layer } of live.under) {
      const at = before ? style.layers.findIndex((l) => l.id === before) : -1;
      if (at >= 0) style.layers.splice(at, 0, layer); else style.layers.push(layer);
    }
    style.layers.push(...live.over);
  }
  const mine = locateView?.styleParts();
  if (mine) {
    Object.assign(style.sources, mine.sources);
    // Accuracy fill sits below labels (never washes over names); halo/ring/dot sit on top so the dot stays visible over labels/roads.
    const below = mine.layers.filter((l) => l.id === 'my-location-accuracy' || l.id === 'my-location-heading');
    const above = mine.layers.filter((l) => !below.includes(l));
    const at = style.layers.findIndex((l) => l.type === 'symbol');
    if (at >= 0) style.layers.splice(at, 0, ...below); else style.layers.push(...below);
    style.layers.push(...above);
  }
  // Land cover uses the continuous base source. Each drawing's roads and
  // labels also read the ground tiles, at a stable zoom for that drawing.
  for (const { id } of DRAWINGS) style.sources[`ground-${id}`] = { ...style.sources.ground };
  for (const layer of style.layers) {
    const id = drawingId(layer);
    if (id === undefined) continue;
    // Allow the worker to prepare buckets on either side of the live gate.
    Object.assign(layer, { minzoom: 0, maxzoom: 24 });
    if (layer.source === 'ground') layer.source = `ground-${id}`;
  }
  for (const source of Object.values(style.sources)) if (source.tiles) source.tiles = source.tiles.map((u) => `early://${u}`);
  return { ...style, glyphs: `early://${style.glyphs}` };
}
// Install the remaining drawing bands after MapLibre has drawn the opening view.
// test/pages.test.mjs validates the style with MapLibre's style spec.
// In slices, not one task (#970): adding the other drawings' hundreds of layers took a
// ~500 ms task at 4x CPU, and taps queued behind it. Each slice attaches what it added,
// so a new layer is gated as soon as it exists; the map is fully installed when the
// slices finish, before any drawing they carry can be needed on screen.
// Building the full style is one long task of its own (hundreds of layer
// specs), and the first pinch can begin the moment the map is ready: do it, and
// every install slice after it, in idle time, and never while the camera moves.
// requestIdleCallback yields to the rider's input; a callback that times out
// during a gesture waits for moveend (#1185).
const whenIdle = (fn) => {
  if (map.isMoving()) { map.once('moveend', () => whenIdle(fn)); return; }
  const run = () => {
    if (map.isMoving()) { map.once('moveend', () => whenIdle(fn)); return; }
    fn();
  };
  if (window.requestIdleCallback) requestIdleCallback(run, { timeout: 1500 });
  else setTimeout(run, 50);
};
async function addOtherSheets() {
  const all = mapStyle(theme()).layers;
  // The last layer of each drawing in style order: once it is in, all of that drawing's
  // layers are (they are installed in order), so the handoff may paint it (#1064).
  lastLayerOf = new Map();
  for (const spec of all) {
    const id = drawingId(spec);
    if (id !== undefined) lastLayerOf.set(id, spec.id);
  }
  // #1154: install a drawing only when the camera first needs it, rather than every
  // drawing at ready: installing all 421 layers right after ready put a tap in the
  // first seconds behind MapLibre's re-placement of them (input delay 79-108 ms).
  // handoff.needed() already works out which drawings each frame needs, in style
  // order, and the cover drawing stays drawn through every move, so a drawing's
  // layers are installed (in slices, #970) only when needed, and its tiles start
  // loading then too. A drawing never visited installs nothing.
  // The build and each install slice run in idle time, never while the camera moves
  // (#1185). A drawing installed this way is not shown until it is complete (#1064).
  const byDrawing = new Map();
  const shared = [];
  for (const spec of all) {
    const id = drawingId(spec);
    if (id === undefined) { shared.push(spec); continue; }
    if (!byDrawing.has(id)) byDrawing.set(id, []);
    byDrawing.get(id).push(spec);
  }
  const installed = new Set();
  for (const layer of map.getStyle().layers) {
    const id = drawingId(layer);
    if (id !== undefined) installed.add(id);
  }
  let chain = Promise.resolve();
  const installDrawing = (id) => {
    if (installed.has(id)) return;
    const specs = byDrawing.get(id);
    if (!specs) return;
    installed.add(id);
    chain = chain.then(async () => {
      await installDrawingLayersSoon(map, specs, { afterSlice: () => handoff.attachLayers(specs), schedule: whenIdle });
      // #424 gate Q4: copies Live made before this sheet was in carry narrow per-drawing bands and
      // lose tag placement (alert route text at z10). Re-running its install now that the sheet is
      // in replaces them with the wide-band copies the button path gets. No-op until Live's route
      // data has landed (install guards on it), and Live-off pages have no liveView.
      liveView?.styleChanged({ replaced: false });
      locateView?.raise(); // layers added after the dot never cover it (#467)
      programWarm.schedule(handoff.active(), true);
    });
  };
  const installNeeded = () => { for (const id of handoff.needed()) installDrawing(id); };
  if (shared.some((spec) => !map.getLayer(spec.id))) await installDrawingLayersSoon(map, shared, { afterSlice: () => handoff.attachLayers(shared), schedule: whenIdle });
  installNeeded();
  map.on('moveend', installNeeded);
  map.on('idle', installNeeded);
  map._update(true);
}

// On a fast visit the sketch may still be drawing in. Show its finished lines before the map
// constructor can block a frame. The timer lets startup proceed if the tab stops painting.
const poster = document.querySelector('#poster');
const sketch = poster?.querySelector('#sketch');
const drawingIn = !document.hidden && sketch?.getAnimations({ subtree: true }).some((animation) => animation.playState === 'running');
poster?.classList.add('settled');
if (drawingIn) {
  await new Promise((resolve) => {
    const fallback = setTimeout(resolve, 50);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      clearTimeout(fallback);
      resolve();
    }));
  });
}

// The camera stays continuous between the district and the closest drawing.
const openingStyle = mapStyle(theme(), initialDrawing.whole ? [initialDrawing.id, SHEETS[OPENING].id] : [initialDrawing.id]);
const map = new maplibregl.Map({
  container: 'map',
  // The district's first fallback with local lettering needs time to load
  // before a fast pinch can take the region's few names off the screen.
  style: openingStyle,
  validateStyle: false,
  center: asked?.center ?? home,
  zoom: start,
  minZoom: LOWEST,
  maxZoom: HIGHEST,
  maxBounds: roomy(),
  dragRotate: false,
  pitchWithRotate: false,
  touchPitch: false,
  attributionControl: false,
  fadeDuration: 0,
  // What a screen reader calls the map (#14). Its canvas takes focus, and Tab moves on from it.
  // A screen reader can't tap a chosen spot on it, so the label names the list that can (#135).
  locale: mapLocale(),
  // Keep neighbouring drawings and recently viewed tiles in the same bounded cache.
  maxTileCacheZoomLevels: 12,
  // The site's vector tiles already have the per-source zooms the drawing needs.
  zoomLevelsToOverscale: undefined,
});
performance.mark('rtd:map-made');
// Load speed: the opening view's stamped tile ranges start now (index.html defines
// this). Every module has run, so the pipe is free for the sheet's own bytes; started
// earlier they competed with the module graph (post-main profile), and left at the
// loader's 'default' they queued behind its header reads for ~2 s.
window.__startEarlyTiles?.();
// The chosen time (#11) once the style is in: MapLibre will not take global state before it.
map.once('load', () => map.setGlobalStateProperty('time', chosenTime));
// A WebGL context lost mid-session is not the no-WebGL startup failure (#548): the
// browser had WebGL, MapLibre tries to restore the context, and while it is gone
// the reload advice shows in #map-error (startup.js). Restored, it hides again.
watchWebglContext(map, document.querySelector('#map-error'));
// Self-reported faults (#305): observe only, never touch the drawing. Off
// with ?faults=off; otherwise at most one report per kind per page load.
// Load speed: faults.js loads after sheetsready (it observes only, so a
// delivery a few hundred ms later loses nothing the map draws).
{
  const startFaults = async () => {
    try {
      faultsCode = await (faultsPromise ??= import('./faults.js').then((m) => { faultsCode = m; return m; }).catch((e) => { faultsPromise = null; throw e; }));
    } catch { return; }
    const { createReporter, faultsOff, tileCountsOf, watchErrors, watchMap, watchTiles } = faultsCode;
    if (faultsOff()) return;
    let buildCommit = null;
    const reporter = createReporter({
      send: (payload) => fetch('/faults', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload), keepalive: true }),
      context: () => ({
        zoom: map.getZoom(), centre: map.getCenter().toArray(), drawing: drawingAt(map.getZoom()).id,
        ...tileCountsOf(map), theme: theme(), viewport: [innerWidth, innerHeight], ua: navigator.userAgent, commit: buildCommit,
      }),
    });
    window.__faultReporter = reporter;
    watchErrors(reporter);
    window.fetch = watchTiles(reporter, {});
    watchMap(map, reporter);
    fetch('/deploy-manifest.json', { cache: 'no-store' }).then((r) => r.json()).then((m) => { buildCommit = m.commit ?? null; }).catch(() => {});
  };
  if (window.sheetsReady) startFaults(); else window.addEventListener('sheetsready', startFaults, { once: true });
}
// The page's controls that names keep out from under: the keepout marks' rectangles, and
// (namesOffChrome, below) the station names the marks cannot hold back.
const chromeElements = () => [document.querySelector('#finder .bar'), document.querySelector('#steps'), document.querySelector('#theme-toggle'), document.querySelector('#locate-toggle'), document.querySelector('#mode-control'), document.querySelector('#locate-status'), document.querySelector('#live-status'), document.querySelector('#live-button'), document.querySelector('#go-line'), document.querySelector('.go-panel'), document.querySelector('#key'), document.querySelector('#key-toggle'), document.querySelector('#key-panel'), document.querySelector('#credit')];
watchKeepout(map, chromeElements);
// Which layers are in, for "can this drawing paint": installDrawingLayersSoon adds the other
// drawings a slice at a time, and a drawing is complete once its last layer (in style order)
// is in the map. Null until addOtherSheets computes it; the opening's drawings are complete
// before then, and the handoff treats every drawing as complete.
let lastLayerOf = null;
const handoff = drawingHandoff(map, initialDrawing, {
  canWarm: () => initialDrawing.whole || window.sheetsReady,
  routesVisible: () => routeLines,
  isComplete: ({ id }) => !lastLayerOf || map.getLayer(lastLayerOf.get(id)) !== undefined,
});
const activeDrawing = handoff.active;
window.__handoffDebug = () => handoff.debug();
// Link the next handoff's programs in the map's own context while the map is idle
// (#885): the worker prewarm compiles them, but the first draw of drawing 4 still
// linked five in one frame. One program per step, and a pinch drops the rest.
// Deferred to after sheetsready (loadPrograms).
let programWarm = null;
map.on('idle', async () => {
  const { prewarmPrograms } = await loadPrograms();
  programWarm = prewarmPrograms(map);
  programWarm.schedule(handoff.active());
  window.__programWarm = programWarm;
});
map.touchZoomRotate.disableRotation();
map.keyboard.disableRotation();
// Locate (#386): opt-in only; nothing is asked of the browser until its button is tapped.
// Load speed: locate.js loads after sheetsready (or on the first tap on the
// button, which the button forwards until init lands): the button is visible
// from the first paint, and a tap right after it awaits the import.
const locateButtonEl = document.querySelector('#locate-toggle');
const initLocateDeferred = async () => {
  if (locateView) return locateView;
  const m = await loadLocate();
  locateView ??= m.initLocate(map, { button: locateButtonEl, status: document.querySelector('#locate-status'), offButton: document.querySelector('#locate-off'), tip: document.querySelector('#locate-tip'), tipClose: document.querySelector('#locate-tip-close') });
  return locateView;
};
// A tap that lands while locate.js is still importing is remembered and
// replayed once init resolves (start() is the tap's own action), instead of
// being swallowed by the capture handler above.
let locateTapPending = false;
locateButtonEl?.addEventListener('click', (e) => {
  if (locateView) return;
  e.preventDefault();
  locateTapPending = true;
  initLocateDeferred().then(() => {
    if (!locateTapPending) return;
    locateTapPending = false;
    locateView?.start();
  }).catch(() => { locateTapPending = false; });
}, true);
if (window.sheetsReady) initLocateDeferred(); else window.addEventListener('sheetsready', () => { initLocateDeferred(); }, { once: true });
// A theme change only recolours the drawing; keep its camera, card and route selection.
const themeButton = document.querySelector('#theme-toggle');
function themeButtonState() {
  const dark = theme() === 'dark';
  themeButton.setAttribute('aria-pressed', String(dark));
  themeButton.title = `Switch to ${dark ? 'light' : 'dark'} mode`;
}
let themeRun = 0;
// The style last made for a theme, kept so a switch diffs against it instead of building
// both themes again. Reused only when the map's layers are still exactly its layers; a
// layer added or removed since (Live, a pick, the location dot) sends it back to mapStyle.
let themeStyle = { theme: theme(), style: openingStyle };
const layersMatch = (style) => map.getLayersOrder().join() === style.layers.map((l) => l.id).join();
function changeTheme(next) {
  if (next === theme()) return;
  const was = theme();
  root.dataset.theme = next;
  for (const meta of document.querySelectorAll('meta[name="theme-color"]')) meta.content = PALETTES[next].ground;
  themeButtonState();
  reveal();
  const from = themeStyle.theme === was && layersMatch(themeStyle.style) ? themeStyle.style : mapStyle(was);
  const to = mapStyle(next);
  const plan = themePlan(from, to);
  if (!plan || !layersMatch(from)) {
    map.once('styledata', () => {
      themeStyle = { theme: next, style: to };
      setPick(picked); map.setGlobalStateProperty('time', chosenTime); liveView?.styleChanged(); locateView?.styleChanged();
    });
    map.setStyle(to);
    return;
  }
  // What the rider can see recolours in this task; the other drawings follow, one frame
  // each, so no task carries all of them.
  const now = new Set(['shared', ...handoff.needed().map(String)]);
  const later = [...plan.groups.keys()].filter((g) => !now.has(g));
  const run = ++themeRun;
  for (const g of now) applyThemeOps(map, plan.groups.get(g), plan.order);
  themeStyle = { theme: next, style: to };
  const step = () => {
    if (run !== themeRun || !later.length) return;
    applyThemeOps(map, plan.groups.get(later.shift()), plan.order);
    if (later.length) requestAnimationFrame(step);
  };
  if (later.length) requestAnimationFrame(step);
}
themeButtonState();
themeButton.disabled = false;
themeButton.addEventListener('click', () => {
  const next = theme() === 'dark' ? 'light' : 'dark';
  manualTheme = true;
  try { localStorage.setItem('rtd-sheets-theme', next); } catch {}
  // Keep an explicitly themed link consistent with the choice on reload.
  const url = new URL(location.href);
  if (url.searchParams.has('theme')) {
    url.searchParams.set('theme', next);
    history.replaceState(history.state, '', url);
  }
  changeTheme(next);
});
scheme.addEventListener('change', () => {
  if (!manualTheme) changeTheme(scheme.matches ? 'dark' : 'light');
});
// Build the style a switch will diff against in idle time, so the first tap does not.
map.once('idle', () => {
  const warm = () => { if (themeStyle.theme !== theme() || !layersMatch(themeStyle.style)) themeStyle = { theme: theme(), style: mapStyle(theme()) }; };
  if (window.requestIdleCallback) requestIdleCallback(warm, { timeout: 4000 }); else setTimeout(warm, 1500);
});

// --- Waiting for the reader before doing what is for later ------------------------

const SETTLE_MS = 5000;
let settled = false;
const later = [];
function whenSettled(fn) { if (settled) fn(); else later.push(fn); }
const settleOn = ['pointerdown', 'wheel', 'keydown'];
let touched = false; // before the opening is drawn, a touch only brings the start forward
function readerHasIt() {
  if (settled) return;
  if (!window.sheetsReady) { touched = true; return; }
  settled = true;
  for (const type of settleOn) removeEventListener(type, readerHasIt, true);
  for (const fn of later.splice(0)) fn();
}
for (const type of settleOn) addEventListener(type, readerHasIt, { capture: true, passive: true });

// A screen reader hears what changed (#14): a zoom, a card, a pick. Cleared first, so the same
// words said twice are said again.
const voice = document.querySelector('#say');
let quiet = 0;
function say(text) {
  if (!voice) return;
  voice.textContent = '';
  clearTimeout(quiet);
  quiet = setTimeout(() => { voice.textContent = text; }, 60);
}
// The whole-district control fits the built network (the build's `frame`, with every served stop)
// in the map between the search bar and the zoom buttons, as fit.js works it out (#152, #285).
let framed = false;
const frameCentre = wholeFrame && (() => {
  const [w, s, e, n] = wholeFrame;
  const y = (lat) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
  const mid = (y(s) + y(n)) / 2;
  return [(w + e) / 2, (2 * Math.atan(Math.exp(mid)) - Math.PI / 2) * (180 / Math.PI)];
})();
function wholeRoom() {
  const box = document.getElementById('map').getBoundingClientRect();
  const panel = document.querySelector('#key-panel');
  return roomFrom(
    box,
    document.querySelector('#finder .bar')?.getBoundingClientRect(),
    document.querySelector('#steps')?.getBoundingClientRect(),
    panel && !panel.hidden ? panel.getBoundingClientRect() : null,
  );
}
function showDistrict(duration = 380) {
  if (!wholeFrame) return;
  const { zoom, offset } = wholeFit(wholeFrame, wholeRoom());
  const top = DRAWINGS[1].zoom - 0.05;
  map.easeTo({
    zoom: Number.isFinite(zoom) ? Math.max(LOWEST, Math.min(top, zoom)) : top,
    center: frameCentre,
    offset: [0, offset],
    duration,
    easing: (t) => t,
  }, { district: true });
  framed = true;
}
const out = document.querySelector('#out');
const closer = document.querySelector('#in');
const whole = document.querySelector('#whole');
whole.disabled = !wholeFrame;
whole.addEventListener('click', () => { showDistrict(); say('Whole district'); });
let target = null;
function zoomButtons() {
  out.disabled = map.getZoom() <= map.getMinZoom() + 0.001;
  closer.disabled = map.getZoom() >= map.getMaxZoom() - 0.001;
}
map.on('zoom', zoomButtons);
map.on('movestart', (e) => {
  if (!e.district) framed = false;
  if (e.originalEvent || e.district) {
    target = null;
    openingZoom = false;
  }
});
let settledZoom = map.getZoom();
map.on('moveend', (e) => {
  target = null;
  const before = settledZoom;
  const zoom = map.getZoom();
  settledZoom = zoom;
  // Report explicit controls and noticeable gesture changes once the camera settles.
  // Camera adjustments to keep a search result or card in view have their own message.
  const noticeable = Math.abs(zoom - before) >= 0.25 || drawingAt(zoom) !== drawingAt(before);
  if (zoom !== before && (e.zoomControl || (e.originalEvent && noticeable))) say(zoomSaid(zoom));
});
zoomButtons();
// Keep consecutive taps one zoom apart even when the preceding animation is
// still in flight. Safari may suppress the click after a quick second tap.
for (const [button, direction] of [[out, -1], [closer, 1]]) {
  let tappedAt = -Infinity;
  const move = () => {
    let zoom = clampZoom((target ?? map.getZoom()) + direction);
    // Land mid-band, not on a drawing's edge: labels new to the drawing grow
    // from its zoom to zoom+0.5 (style.js smoothLayer), so resting exactly on
    // the edge left every new name and number at grow-start size (#508,
    // Principle 2). Pinch grow is untouched.
    const drawing = drawingAt(zoom);
    // Only at or past the drawing's edge: below the first drawing (clamped at
    // LOWEST, where drawingAt falls back to it) a zoom-out must stay clamped
    // out, not bump back in by over a level (clamp test, steps.spec.mjs).
    if (zoom >= drawing.zoom && zoom - drawing.zoom < 0.5) zoom = clampZoom(drawing.zoom + 0.5);
    map.easeTo({ zoom, around: direction > 0 && openingZoom ? hub : undefined, duration: 380 }, { zoomControl: true });
    target = map.isMoving() ? zoom : null;
  };
  button.addEventListener('pointerup', (e) => {
    if (e.pointerType === 'mouse' || button.disabled || !e.isPrimary) return;
    const box = button.getBoundingClientRect();
    if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom) return;
    tappedAt = performance.now();
    reveal();
    move();
  });
  button.addEventListener('click', (e) => {
    if (e.detail && performance.now() - tappedAt < 800) return;
    move();
  });
}

// --- What is this? Tap a line, a station or a stop --------------------------------
// The card names what is under the finger; each route on it is a button, and picking one
// highlights that route on every sheet, the rest faded (style.js, PICKED). A tap on empty
// ground clears both.

const card = document.querySelector('#card');
// While a card is up, the locate pill rides above it instead of over its bottom line (#445);
// --card-lift is the card's height (plus the few px between the card's foot and the pill's).
const liftLocate = () => document.documentElement.style.setProperty('--card-lift', card.hidden ? '0px' : `${card.offsetHeight + 12}px`);
new ResizeObserver(liftLocate).observe(card);
new MutationObserver(liftLocate).observe(card, { attributes: true, attributeFilter: ['hidden'] });
liftLocate();
const esc = (t) => String(t).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
let picked = null; // { mode: 'bus' | 'rail', route }
let shown = null; // what the card names: { title, note, routes: [{ mode, route, color }] }
let opener = null; // the button the card was opened from (the list, #135), where closing it returns
let selectedAt = null;
// Live predictions for the open card (showDepartures): the module, its connection, and the card's redraw.
let liveCode = null;
let liveWatch = null;
let redrawDepartures = null;
const searchBar = document.querySelector('#finder .bar');
const searchBox = document.querySelector('#search');
// The place search found, ringed on the map until the next tap (goTo, below).
const found = new maplibregl.Marker({ anchor: 'center', element: Object.assign(document.createElement('div'), { className: 'found' }) });
let foundPlace = null;
let panelOpen = false; // the route panel's fold (tell)
// The route panel's words (js/panel/route.js) are not the opening view's: they load once it has
// settled, or with the first route's card if that comes sooner.
let panelCode = null;
const loadPanel = () => import('../panel/route.js').then((m) => { panelCode = m; });
whenSettled(() => loadPanel().catch(() => {}));
let timeWindows = {}; // the hours the build measured each frequency in (directory.json, windows)
// The picked route's two ends, named on the map (#251). The build's lettering plan says which
// ends each drawing names and on which side (#331, route-ends.json); the page only draws them,
// and changes them when the drawing does. A later pick's answer replaces an earlier one.
let endsRequest = 0;
let endPlan = null;
const readEndPlan = () => (endPlan ??= fetch(new URL('../../data/route-ends.json', import.meta.url)).then((r) => (r.ok ? r.json() : null)).catch(() => null));
let endsDrawn = null; // { p, drawing } the ends on screen were planned for
function drawPlannedEnds(p, plan) {
  const drawing = activeDrawing().id;
  const planned = plannedEnds(plan, p, drawing);
  if (!planned) return false;
  map.getSource('route-ends')?.setData(planned);
  endsDrawn = { p, plan, drawing };
  return true;
}
// One comparison per zoom frame; the source changes only when the drawing hands over.
map.on('zoom', () => {
  if (endsDrawn && endsDrawn.p === picked && endsDrawn.drawing !== activeDrawing().id) drawPlannedEnds(endsDrawn.p, endsDrawn.plan);
});
function showRouteEnds(p) {
  const request = ++endsRequest;
  endsDrawn = null;
  map.getSource('route-ends')?.setData(routeEndFeatures(null));
  if (!p) return;
  readEndPlan().then((plan) => {
    if (request !== endsRequest) return;
    if (drawPlannedEnds(p, plan)) return;
    routeEntry(p).then((r) => { if (request === endsRequest && r) checkedEnds(r, request); });
  });
}
// A build whose plan has no entry for the route: name its ends from the directory, and drop
// one a nearby station name in the current drawing already says (#331, #841).
function checkedEnds(r, request) {
  const ends = routeEndFeatures(r).features;
  let attempts = 0;
  let lastSignature = null;
  let stable = 0;
  const applyEnds = () => {
    if (request !== endsRequest) return true;
    let nearNames = [];
    let stations = [];
    try {
      const source = `sheet-${activeDrawing().id}`;
      const shown = (props) => String(props?.edge ?? '') === '';
      stations = (map.getSource(source)
        ? map.querySourceFeatures(source, { sourceLayer: TILE_LAYER, filter: ['all', ['==', ['get', 'kind'], 'station'], ['==', ['get', 'shape'], 'name']], validate: false })
        : []).filter((f) => shown(f.properties ?? {}));
      const metresPerPx = endMetresPerPx(ends[0]?.geometry.coordinates[1] ?? 39.75, map.getZoom());
      nearNames = nearStationNames(ends, stations, (at) => { const q = map.project(at); return [q.x, q.y]; }, metresPerPx);
    } catch { nearNames = []; }
    const kept = withoutStationEnds(ends, nearNames);
    map.getSource('route-ends')?.setData({ type: 'FeatureCollection', features: kept });
    const signature = JSON.stringify([stations.length, nearNames.slice().sort()]);
    if (signature === lastSignature) stable++; else { stable = 0; lastSignature = signature; }
    return kept.length === 0 || (stations.length > 0 && stable >= 1);
  };
  const retry = () => {
    if (request !== endsRequest) return;
    if (!applyEnds() && attempts++ < 90) setTimeout(retry, 1000);
  };
  retry();
  map.once('idle', retry);
}
function setPick(p) {
  picked = p;
  if (map.getGlobalState().busFallbackSheet !== -1) map.setGlobalStateProperty('busFallbackSheet', -1);
  // A picked bus route is drawn from its sheets' route lines, whose layers show only now (#193).
  if (p?.mode === 'bus' && !routeLines) {
    routeLines = true;
    for (const l of map.getStyle().layers) if (l.source?.startsWith('routes-')) map.setLayoutProperty(l.id, 'visibility', 'visible');
  }
  map.setGlobalStateProperty('bus', p?.mode === 'bus' ? p.route : '');
  map.setGlobalStateProperty('rail', p?.mode === 'rail' ? p.route : '');
  window.sheetsPick = p;
  document.documentElement.classList.toggle('picked', !!p);
  showRouteStops(p);
  showRouteEnds(p);
  remember();
  markKey();
}
function stopHint() {
  return stopStatus === 'loading' ? 'Loading stops…' : stopStatus === 'error' ? 'Stops aren’t loading. Tap this line again to retry.'
    : routeStopData.features.length ? 'Tap a stop for next arrivals' : 'No stops listed for this line';
}
function updateStopHint() {
  const hint = card.querySelector('[data-stop-hint]');
  if (hint) hint.textContent = stopHint();
}
async function showRouteStops(p) {
  const request = ++stopRequest;
  routeStopData = { type: 'FeatureCollection', features: [] };
  map.getSource('route-stops')?.setData(routeStopData);
  stopStatus = p ? 'loading' : '';
  updateStopHint();
  if (!p) return;
  try {
    const data = await readRouteStops(p);
    if (request !== stopRequest) return;
    routeStopData = data;
    map.getSource('route-stops')?.setData(data);
    stopStatus = 'ready';
  } catch { if (request !== stopRequest) return; stopStatus = 'error'; }
  updateStopHint();
}
map.on('idle', () => { if (pickCode) pickCode.busFallback(map, picked, activeDrawing().id); });
function chip(r) {
  const on = picked?.mode === r.mode && picked.route === r.route;
  const look = r.mode === 'rail' ? ` style="background:${esc(r.color)};color:${esc(inkOn(r.color))}"` : '';
  return `<button type="button" class="${r.mode}" data-mode="${r.mode}" data-route="${esc(r.route)}" aria-label="${esc(routeName(r))}" aria-pressed="${on}"${look}>${esc(r.route)}</button>`;
}
// A stop group's rows ("X 1 15 | Y 10 28", scripts/lib/sheets.mjs, groupRows): each letter in a
// square like the map's, then its routes, each one a button like the card's other routes.
const groupList = (rows) => String(rows ?? '').split(' | ').filter(Boolean).map((row) => {
  const [letter, ...routes] = row.split(' ');
  return { letter, routes: routes.filter(Boolean).map((route) => ({ mode: 'bus', route })) };
});
const routesOf = (what) => [...(what.routes ?? []), ...(what.groups ?? []).flatMap((g) => g.routes)];
function hintFor(routes) {
  if (!routes.length || shown?.list) return '';
  return picked && routes.some((r) => r.mode === picked.mode && r.route === picked.route) ? 'Tap empty ground to clear' : routes.length > 1 ? 'Tap a route to highlight it' : 'Tap to highlight this route';
}
// A visual separator gets its spacing from layout; speech uses punctuation (say.js).
const detail = (text) => esc(text).replace(/\s*·\s*/g, '<span class="sep" aria-hidden="true">·</span>');
// The rider's date and the timetable's end, for a card that says the schedule may be out of date (#1198).
const todayYmd = () => { const d = new Date(); return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`; };
const scheduleThrough = () => meta.sources?.gtfs?.end ?? null;
const routePanelOf = (entry) => panelCode.routePanel(entry, timeWindows, { today: todayYmd(), through: scheduleThrough() });
function keepVisible() {
  if (!selectedAt || card.hidden || !map.isStyleLoaded()) return;
  const box = map.getContainer().getBoundingClientRect();
  const p = map.project(selectedAt);
  const blocks = [card, document.querySelector('#steps'), document.querySelector('#credit'), themeButton, searchBar, document.querySelector('#mode-control'), document.querySelector('#live-status.shown, #live-status.fading'), document.querySelector('#go-strip:not([hidden])')]
    .filter((el) => el && !el.hidden).map((el) => {
      const r = el.getBoundingClientRect();
      return { left: r.left - box.left, top: r.top - box.top, right: r.right - box.left, bottom: r.bottom - box.top };
    });
  const to = clearPoint([p.x, p.y], box, blocks);
  if (to && Math.hypot(p.x - to[0], p.y - to[1]) > 1) map.panBy([p.x - to[0], p.y - to[1]], { duration: 0 });
}
function tell(what, { pick = null, announce = true } = {}) {
  shown = what;
  // What is open is what the address shares: a station card puts its id there (a route card
  // clears it), so a link copied now reopens this card (#1162).
  remember();
  syncOverlays();
  // A card redrawn while the keyboard is in it (a route's, when RTD's name for it arrives) keeps the focus.
  // It goes back to the same route's button when the redrawn card has one, not to the card's first.
  const held = card.contains(document.activeElement);
  const heldChip = held ? document.activeElement.closest?.('button[data-route]') : null;
  const keepFocus = () => {
    if (!held || card.contains(document.activeElement)) return;
    const same = heldChip && [...card.querySelectorAll('button[data-route]')].find((b) => b.dataset.mode === heldChip.dataset.mode && b.dataset.route === heldChip.dataset.route);
    (same ?? card.querySelector('button:not(.close)') ?? card.querySelector('button.close'))?.focus({ preventScroll: true });
  };
  const { title, note, lead, groups = [] } = what;
  const routes = routesOf(what);
  const hint = hintFor(routes);
  const sayCard = (details) => {
    if (!announce) return;
    const heard = () => [pick && pickSaid(pick), cardSaid({ ...details, routes })].filter(Boolean).join('. ');
    if (sayCode) say(heard()); else loadSay().then(() => { if (shown === what) say(heard()); }).catch(() => say(heard()));
  };
  // A picked route's own card: its chip and RTD's name on one line, its ends and how often it
  // runs under them, and nothing else, so it covers as little of the map as it can (DESIGN.md).
  card.classList.toggle('route', what.kind === 'route');
  const arrivals = what.station != null || what.stops?.length;
  card.classList.toggle('arrival', Boolean(arrivals));
  if (what.kind === 'route') {
    // The route panel (js/panel/route.js): how often it runs through the week, its first and
    // last trips and RTD's timetable, folded under the card's two lines until asked for.
    const panel = what.entry && panelCode ? routePanelOf(what.entry) : null;
    if (what.entry && !panelCode) loadPanel().then(() => { if (shown === what) tell(what, { announce: false }); }, () => {});
    card.classList.toggle('open', Boolean(panel) && panelOpen);
    card.innerHTML = `<div class="head"><div class="routes">${routes.map(chip).join('')}</div><b id="card-title" role="heading" aria-level="2">${esc(what.name)}</b></div>`
      + `${what.line ? `<span class="line">${detail(what.line)}</span>` : ''}`
      + '<div class="route-alerts" hidden></div><div class="route-vehicles" hidden></div>'
      + `<span class="hint" data-stop-hint>${stopHint()}</span>`
      + (panel?.stale ? panelCode.outOfDateHtml(panel.stale) : '')
      + (panel ? `<button type="button" class="more" aria-expanded="${panelOpen}" aria-controls="route-more">Times through the week<svg viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="m5.5 8 4.5 4.5L14.5 8"/></svg></button>`
        + `<div id="route-more"${panelOpen ? '' : ' hidden'}>${panelCode.routePanelHtml(panel)}</div>` : '')
      + '<button type="button" class="close" aria-label="Close">\u00d7</button>';
    card.hidden = false;
    clearInterval(departuresTimer);
    // Alerts and (in Live) vehicles on the route's own card (#13): the card connection asks
    // for alerts alone (a route has no stops to watch), in either view, and redraws only
    // these sections when answers arrive, so the panel fold and focus stay put.
    redrawDepartures = () => { if (shown === what && !card.hidden) { renderRouteAlerts(what); renderRouteVehicles(what); } };
    loadLive().then(() => { if (shown === what) { liveWatch?.watch([], { alerts: true }); renderRouteAlerts(what); renderRouteVehicles(what); } }).catch(() => {});
    renderRouteVehicles(what);
    sayCard({ title: what.name, note: what.line });
    keepFocus();
    requestAnimationFrame(keepVisible);
    return;
  }
  // Each letter is said as its stop ("Stop A"), then its routes.
  const rows = groups.length ? `<div class="rows">${groups.map((g, i) => `<i class="g${i % GROUP_INK.light.length}"><span class="sr">Stop </span>${esc(g.letter)}</i><div class="routes">${g.routes.map(chip).join('')}</div>`).join('')}</div>` : '';
  const list = !arrivals && what.routes?.length ? `${what.also ? `<span>${esc(what.also)}</span>` : ''}<div class="routes">${what.routes.map(chip).join('')}</div>` : '';
  // A plain card says what it is before its routes; a stop-group card leads with its letters.
  const said = note ? `<span>${detail(note)}</span>` : '';
  // Directions link for stations and stops (DESIGN.md: "place, stop, and 'From here' panels have a Directions link")
  const directions = what.place?.geometry?.coordinates ? `<a class="link" href="${directionsLink(what.place.geometry.coordinates[1], what.place.geometry.coordinates[0], what.place.properties.name)}" target="_blank" rel="noopener">Directions<svg viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M8 4.5H4.5v11h11V12M11 4.5h4.5V9M15.5 4.5 9 11"/></svg><span class="sr"> (opens in a new tab)</span></a>` : '';
  card.innerHTML = `<b id="card-title" role="heading" aria-level="2">${title}</b>${lead ? `<span>${esc(lead)}</span>` : ''}${groups.length ? '' : said}${arrivals ? '' : rows}${list}${groups.length ? said : ''}${arrivals ? '' : `<span class="hint">${hint}</span>`}`
    + (directions ? `<div class="directions">${directions}</div>` : '')
    + '<div class="departures" hidden></div>'
    + '<button type="button" class="close" aria-label="Close">\u00d7</button>';
  showDepartures(what);
  card.classList.remove('list');
  card.hidden = false;
  sayCard({ title: card.querySelector('#card-title').textContent, note, lead });
  keepFocus();
  requestAnimationFrame(keepVisible);
}
// An open route card's line carries Live's wording while Live is on; when Live turns off (or
// the minute-old tiers roll), re-say it from the picked route's entry so no stale Live words
// outlive Live. Shown stays the card's routes; only the line is rebuilt.
const registerLivePhrases = async () => {
  const { onLivePhrases } = await import('../live-phrases.js');
  onLivePhrases(() => {
  if (card.hidden || shown?.kind !== 'route' || !shown.entry) return;
  const p = picked ?? (shown.routes?.[0] ? { mode: shown.routes[0].mode, route: shown.routes[0].route } : null);
  if (!p) return;
  if (!pickCode) { loadPick(); return; }
  const what = pickCode.pickCard(p, shown.entry);
  if (what && what.line !== shown.line) tell({ ...what, entry: shown.entry, routes: shown.routes }, { pick: p });
  });
};
registerLivePhrases().catch(() => {});
// Closing the card is a tap on empty ground: the card goes, and so does a pick.
function close({ focus = false } = {}) {
  if (card.hidden && !picked) return;
  card.hidden = true;
  if (redrawDepartures) { redrawDepartures = null; liveWatch?.watch([]); }
  shown = null;
  selectedAt = null;
  foundPlace = null;
  clearInterval(departuresTimer);
  if (picked) { setPick(null); say(pickSaid(null)); }
  // Nothing is open now: the address goes back to the view alone (#1162).
  remember();
  if (focus) (opener ?? map.getCanvas()).focus({ preventScroll: true });
  syncOverlays();
}
card.addEventListener('click', (e) => {
  // A vehicle row on a route card (#13): that vehicle's own card.
  const vehicleRow = e.target.closest('button[data-vehicle]');
  if (vehicleRow) { const v = liveView?.vehicleDetail?.(vehicleRow.dataset.vehicle); if (v) showVehicle(v); return; }
  if (e.target.closest('button.all-departures')) {
    shown.moreDepartures = !shown.moreDepartures;
    redrawDepartures?.();
    card.querySelector('button.all-departures')?.focus({ preventScroll: true });
    return;
  }
  // The route panel's fold: open or shut, it stays that way for the next route too.
  const more = e.target.closest('button.more');
  if (more) {
    panelOpen = !panelOpen;
    more.setAttribute('aria-expanded', String(panelOpen));
    card.querySelector('#route-more').hidden = !panelOpen;
    card.classList.toggle('open', panelOpen);
    if (panelOpen && shown?.entry) say(panelCode.routePanelSaid(routePanelOf(shown.entry)));
    return;
  }
  // Back to where the card was opened from; not to the search box after a touch, which would raise a phone's keyboard.
  if (e.target.closest('button.close')) { found.remove(); return close({ focus: e.detail === 0 || opener !== searchBox }); }
  const place = e.target.closest('button[data-place]');
  if (place) return placeCard(shown.places[Number(place.dataset.place)], { focus: true });
  const b = e.target.closest('button[data-route]');
  if (!b) return;
  const p = { mode: b.dataset.mode, route: b.dataset.route };
  // A vehicle card's chip opens that route's card (#13).
  if (shown?.kind === 'vehicle') { setPick(p); openCard(p); return; }
  setPick(picked?.mode === p.mode && picked.route === p.route ? null : p);
  say(pickSaid(picked));
  // Changed in place, so the button pressed keeps its focus (and a screen reader its place).
  for (const other of card.querySelectorAll('button[data-route]')) {
    other.setAttribute('aria-pressed', String(picked?.mode === other.dataset.mode && picked.route === other.dataset.route));
  }
  for (const row of card.querySelectorAll('.rows > .routes')) row.previousElementSibling.classList.toggle('selected', !!row.querySelector('[aria-pressed="true"]'));
  const hint = card.querySelector('.hint');
  if (shown && hint) hint.textContent = hintFor(routesOf(shown));
  if (shown && card.classList.contains('arrival')) {
    shown.departureRoute = picked?.route;
    // A chip pressed inside the departures box is redrawn with the box, so the box stays open and the
    // chip gets its focus back when it is drawn (the keyboard must be able to press it again to clear).
    const inBox = Boolean(b.closest('.departures'));
    if (!inBox) shown.moreDepartures = false;
    shown.focusChip = inBox ? p : null;
    showDepartures(shown);
  }
});
addEventListener('keydown', (e) => { if (e.key === 'Escape') { found.remove(); close({ focus: card.contains(document.activeElement) }); } });
// Panning only moves the sheet. Names keep the places chosen by the build.
map.on('idle', keepVisible);
// A handoff can settle after the search's first idle. Re-anchor to the visible mark each time,
// including later zooms and a theme change, rather than keeping the original survey point.
function alignFound() {
  if (!foundPlace || !selectedAt || !found.getElement().isConnected) return;
  const n = activeDrawing().id;
  const ids = ['route-stops', ...(foundPlace.kind === 'stop' ? ['stop', 'pick-stop', 'group-stop'] : ['station']).map((k) => `${k}-${n}`)]
    .filter((id) => map.getLayer(id));
  const mark = map.queryRenderedFeatures({ layers: ids }).find((f) => String(f.properties.id) === String(foundPlace.id)
    && (f.properties.mode ? (f.properties.mode === 'rail' ? 'station' : 'stop') === foundPlace.kind : true));
  if (!mark) return;
  const at = markCenter(mark);
  found.setLngLat(at);
  selectedAt = at;
}
map.on('idle', alignFound);
// A city or town name that would run off the screen is left off, not cut (Chris, 2026-11-20, of
// Boulder and Parker at a phone's edges): each name is measured where it is placed (style.js,
// place: its size, capitals and spacing) and kept only whole on the screen. Panning brings it
// back where it fits. Cities and towns are named on the wide drawings (n < 2.5; the opening and
// the whole district among them), closer in the layer names neighbourhoods, which are not judged
// here. The clause is kept per drawing so each place layer strips only its own previous clause.
const townClause = new Map();
function townsOnScreen() {
  const n = activeDrawing().id;
  // The planned place layer (#331) carries the same names at their baked side; the
  // off-screen clause applies to it too, measured where its text stands (the baked
  // side and the radial offset), not around the point.
  const ids = [`place-${n}`, `place-${n}-planned`].filter((id) => map.getLayer(id));
  if (n >= 2.5 || !ids.length) return;
  const { clientWidth: wide, clientHeight: high } = map.getContainer();
  const off = new Set();
  for (const t of map.querySourceFeatures('ground', { sourceLayer: 'place', filter: ['in', ['get', 'class'], ['literal', ['city', 'town']]], validate: false })) {
    const name = t.properties.name;
    if (!name || t.geometry.type !== 'Point') continue;
    const major = t.properties.class === 'city' && Number(t.properties.rank ?? 99) <= PLACE_MAJOR_RANK;
    const size = sample(PLACE_SIZE, n) + (major ? 2 : 0);
    const half = (name.length * size * (0.68 + (major ? 0.26 : 0.22))) / 2 + 2;
    const p = map.project(t.geometry.coordinates);
    // A planned name stands on its baked side (style.js, place-<n>-planned), its
    // text set away from the point by the radial offset; the box is measured
    // there, not around the point, so a name whose text is whole on the screen
    // is kept. A name with no side is centred, as the variable anchors were.
    const side = String(t.properties.side ?? 'center');
    const gap = side === 'center' ? 0 : size * 0.9;
    const x = p.x + (side.includes('right') ? -(half + gap) : side.includes('left') ? half + gap : 0);
    const y = p.y + (side.includes('bottom') ? -(size + gap) : side.includes('top') ? size + gap : 0);
    if (x - half < 0 || x + half > wide || y - size < 0 || y + size > high) off.add(name);
  }
  const clause = ['!', ['in', ['get', 'name'], ['literal', [...off].sort()]]];
  for (const id of ids) {
    let filter = map.getFilter(id);
    const prev = townClause.get(id);
    const had = prev && Array.isArray(filter) && JSON.stringify(filter.at(-1)) === JSON.stringify(prev);
    if (had) filter = filter.slice(0, -1);
    if (had && JSON.stringify(clause) === JSON.stringify(prev)) continue;
    townClause.set(id, clause);
    map.setFilter(id, [...filter, clause]);
  }
}
map.on('moveend', townsOnScreen);
map.on('idle', townsOnScreen);
// A station's name keeps out from under the page's controls (#435): the name layer lets its
// names overlap every other symbol (style.js), so the keepout marks cannot hold them back,
// and a name could sit half under the search bar or the theme button. Each name's measured
// box (`bx` in the tiles, px from its point) is checked against the controls' rectangles as
// the town names above are checked against the screen's edges; a covered name, and its
// letters, are left off rather than half-hidden. Panning brings the name back where it fits.
// Station names and pointing names alike are judged against the screen's edges (#579): a
// name cut by the screen reads as cut, so it is kept whole on the screen or not at all,
// its letters and arrow with it. Nothing a rider acts on is served by half a name
// (PR709 evidence, residuals 19 and 40: "Eastlake / 124th Ave", "Wheat Ridge / Ward Road"
// and the AURORA / Peoria / Thornton Crossroads edges). Panning or zooming brings it back.
// What each drawing's station names are held off, by nid, from the last pass. A state
// change is sent only where this differs, so a pan that moves nothing under a control
// sends nothing at all.
const nameChromeState = new Map();
// Held-state changes gathered this pass, sent together in one frame (flushNameChrome).
let pendingNameChrome = [];
// The station names one drawing's source holds in view, asked once per view (a
// moveend and the idle after it each ask; one query is 6-7 ms at a dense phone view).
const namesOf = (drawing) => sourceFeatures(`sheet-${drawing.id}`, { sourceLayer: TILE_LAYER,
  filter: ['all', ['==', ['get', 'kind'], 'station'], ['==', ['get', 'shape'], 'name']] });
// Names already read this view, so the settling step after the immediate pass reuses
// them instead of asking the map a second time (a new tile throws them away).
const nameRead = new Map();
/** Keep one drawing's station names and their letters off the controls.
 * Every drawing the handoff keeps drawn is judged, not just the active one: at a band
 * edge the neighbouring drawing's names are still drawn (fadesAtEdge), and filtering only
 * the active drawing let the neighbour's copy run under the search bar (#926).
 *
 * The held set reaches the layers as feature-state (#1076), not as a filter: `nid` is each
 * feature's id (style.js, promoteId), and the name, letter, chip and arrow layers each read
 * a key of it. One state update per changed station hides all of them at once, where a
 * filter per layer reloaded the drawing's tiles and forced a placement pass for each. */
function namesOffChromeFor(drawing, rects, box) {
  const n = drawing.id;
  if (!map.getLayer(`name-${n}`)) return;
  // Reuse names already read this view (by holdNamesNow on moveend) so the settling
  // pass doesn't query the map a second time. The cached names are keyed by drawing id
  // with the view/epoch they were read at; if the view matches the current settling
  // view, they're still fresh.
  const read = nameRead.get(n);
  holdNamesFor(drawing, read && read.view === settleView ? read.names : namesOf(drawing), rects, box);
}


/** Send every drawing's changed held states in one frame. The updates are cheap (a state
 * write, not a tile reload), so batching them costs nothing and lets one placement serve
 * all the drawings instead of one each. */
function flushNameChrome() {
  const all = pendingNameChrome;
  pendingNameChrome = [];
  for (const [n, changes] of all) for (const [nid, state] of changes) map.setFeatureState({ source: `sheet-${n}`, sourceLayer: TILE_LAYER, id: nid }, state);
}
// --- Settling work, one step an idle callback (#979, #1084) ----------------------
// Work that follows every gesture (names off the controls, the key's corner, rail
// colours, street names) asks the map for source or rendered features. One gesture
// used to run it all in a few tasks, each holding several queries: 0.8-1.7 s of
// first-party map work after every pan, pinch and fling on a phone (#959). Steps now
// run one per idle callback from a shared queue, so a tap is answered between them,
// and a step whose view has gone is dropped. An idle callback, not an animation
// frame: a frame's task also holds MapLibre's render, and our query beside it made
// a long task of ours (#1084). A view is the camera, style, size and theme since the
// last change; source data has its own epoch, so tiles arriving never throw the work
// away (they only make the answers worth asking again, which the next settling does).
// Inlined from settle-queue.js to avoid static import.
function createSettleQueue({ schedule, view = () => 0 } = {}) {
  if (typeof schedule !== 'function') throw new TypeError('createSettleQueue needs a schedule function');
  const queue = [];
  let planned = false;
  const plan = () => { if (planned) return; planned = true; schedule(pump); };
  function pump() {
    planned = false;
    const step = queue.shift();
    if (step && step.view === view()) step.run();
    if (queue.length) plan();
  }
  return {
    enqueue(run, label = '') { queue.push({ view: view(), run, label }); plan(); },
    clear() { queue.length = 0; },
    pending: () => queue.length,
  };
}
let settleView = 0;
let settleEpoch = 0;
const enqueueSettle = (run, label) => settleQueue.enqueue(run, label);
const settleNewView = () => { settleView++; settleQueue.clear(); };
// The keepout source is redrawn by the map's own moveend handler; it is not a
// name, mark or line any of this scores, so it does not count as new data.
// Vehicle and Go marker updates cannot change what the key scores (key-slot.js asks only
// about names, alert marks, route lists, rail letters and shields), so a feed refresh does
// not throw its scores away and start a rescore (#1086).
const steersKey = (id) => id !== 'live-vehicles' && id !== 'live-go';
map.on('sourcedata', (e) => { if (e.sourceId !== KEEPOUT_SOURCE && steersKey(e.sourceId)) settleEpoch++; });
map.on('movestart', settleNewView);
map.on('resize', settleNewView);
map.on('style.load', settleNewView);
// A theme change edits the style in place (no style.load): its layers are a new view too.
new MutationObserver(settleNewView).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
let namesPassView = -1;
function namesOffChrome() {
  if (!map.isStyleLoaded() || map.isMoving() || namesPassView === settleView) return;
  namesPassView = settleView;
  pendingNameChrome = [];
  const box = map.getContainer().getBoundingClientRect();
  const rects = controlRects(chromeElements(), box);
  // Every drawing the handoff keeps drawn, not every drawing with a name layer: the
  // others' names are not on screen, so their stations cannot sit under a control or
  // past an edge. A handoff's outgoing drawing is still in `needed`, so it is judged
  // too, as the old all-drawings loop did for anything actually drawn.
  const ids = [...new Set([activeDrawing().id, ...handoff.needed()])];
  for (const id of ids) {
    const drawing = DRAWINGS.find((d) => d.id === id);
    if (!drawing || !map.getLayer(`name-${drawing.id}`)) continue;
    // The query is one step and the name work the next: a step holds one map query.
    enqueueSettle(() => namesOf(drawing), `namesOf:${drawing.id}`);
    enqueueSettle(() => namesOffChromeFor(drawing, rects, box), `namesOff:${drawing.id}`);
    enqueueSettle(() => labelsOffChromeFor(drawing, rects), `labelsOff:${drawing.id}`);
  }
  // After every drawing's pass, one frame applies all their changes (the passes above
  // only gather them), so one placement serves the whole gesture.
  enqueueSettle(flushNameChrome);
}
map.on('moveend', namesOffChrome);
map.on('idle', namesOffChrome);
/** Apply the held states at once on the move's own end, so the first frame after a pan
 * never shows a name under a control (#1152). The settling pass that follows asks again
 * in idle time and corrects anything the tiles brought in since. One source query is
 * 6-7 ms at a dense phone view: well under a long task, while the idle steps can take
 * long enough for a covered name to show. */
/**
 * Judge the given station name features against the controls and screen edges, and
 * queue the held-state changes for flushNameChrome. Used by holdNamesNow (immediate
 * pass on moveend) and by namesOffChromeFor (settling pass, reusing cached names).
 * @param {Object} drawing - The drawing object
 * @param {Array} features - The station name features (from namesOf or nameRead)
 * @param {Array} rects - Control rectangles from controlRects
 * @param {Object} box - Map container bounding box {width, height}
 */
function holdNamesFor(drawing, features, rects, box) {
  const n = drawing.id;
  if (!map.getLayer(`name-${n}`)) return;
  // `bx` is in the drawing's own pixels at its font size; on screen the box grows only as
  // far as the lettering grows across the band (keepout.js, letteringScale), never by the
  // ground's spread (#445, corrected screen-checks 2026-12-14). Minor names keep one size
  // (10 px at every drawing), so this ratio, theirs included, overstates them by at most
  // the regular size's growth across a band.
  const nextDrawing = DRAWINGS[DRAWINGS.indexOf(drawing) + 1];
  const scale = letteringScale(map.getZoom(), drawing.zoom, nextDrawing?.zoom, sample(NAME_SIZE, drawing.id), sample(NAME_SIZE, nextDrawing?.id ?? drawing.id));
  const at = (c) => map.project(c);
  const wanted = nameChromeHeld(features, rects, { width: box.width, height: box.height }, at, scale);
  // On the whole-district sheet a chip names its line's far end, kept at its station even
  // when the name goes (#925), so it is never held off there.
  if (drawing.whole) for (const state of wanted.values()) state.offChip = false;
  const changes = [];
  for (const [nid, state] of wanted) {
    const key = `${n}\u0000${nid}`;
    const prev = nameChromeState.get(key);
    if (prev && prev.offName === state.offName && prev.offLetter === state.offLetter && prev.offChip === state.offChip && prev.offPointer === state.offPointer) continue;
    nameChromeState.set(key, state);
    changes.push([nid, state]);
  }
  if (changes.length) pendingNameChrome.push([n, changes]);
}

function holdNamesNow() {
  if (!map.isStyleLoaded() || map.isMoving() || !map.areTilesLoaded()) return;
  const box = map.getContainer().getBoundingClientRect();
  const rects = controlRects(chromeElements(), box);
  for (const id of new Set([activeDrawing().id, ...handoff.needed()])) {
    const drawing = DRAWINGS.find((d) => d.id === id);
    if (!drawing || !map.getLayer(`name-${drawing.id}`)) continue;
    const names = namesOf(drawing);
    nameRead.set(id, { view: settleView, epoch: settleEpoch, names });
    holdNamesFor(drawing, names, rects, box);
  }
  flushNameChrome();
}
map.on('moveend', holdNamesNow);
map.on('idle', holdNamesNow);
// Route numbers and rail letters allow overlap (style.js), so the unseen keepout marks cannot
// hold them back and a control can cover them whole (#1137). They read a held state on the
// feature id the build gives every feature (fid): each control's box is asked which of these
// labels it meets, and those are hidden. A held label is no longer drawn, so it cannot be asked
// about again; its stored geometry is re-tested against the controls every pass and its state
// cleared once it is clear of them.
let heldLabels = new Map(); // `${source}\0${part}\0${id}` -> { source, sourceLayer, id, part, geometry }
const underBox = (box, r) => box.left < r.right && box.right > r.left && box.top < r.bottom && box.bottom > r.top;
/** The on-screen box of a held label's geometry, with the air its text needs. */
function labelBox(geometry) {
  if (!geometry) return null;
  const g = geometry, pts = g.type === 'Point' ? [g.coordinates] : g.type === 'MultiPoint' ? g.coordinates
    : g.type === 'LineString' ? g.coordinates : g.type === 'MultiLineString' ? g.coordinates.flat()
      : g.type === 'Polygon' ? g.coordinates.flat() : g.type === 'MultiPolygon' ? g.coordinates.flat(2) : [];
  if (!pts.length) return null;
  const xy = pts.map((c) => map.project(c)), pad = 8;
  return { left: Math.min(...xy.map((p) => p.x)) - pad, top: Math.min(...xy.map((p) => p.y)) - pad,
    right: Math.max(...xy.map((p) => p.x)) + pad, bottom: Math.max(...xy.map((p) => p.y)) + pad };
}
function labelsOffChromeFor(drawing, rects) {
  const source = `sheet-${drawing.id}`;
  const layers = map.getStyle().layers.filter((l) => l.source === source && heldLabelPart(l.id) && map.getLayer(l.id)?.minzoom < 24).map((l) => l.id);
  if (!layers.length) return;
  const was = new Map([...heldLabels].filter(([, v]) => v.source === source));
  const now = new Map();
  for (const [k, v] of was) if (rects.some((r) => { const b = labelBox(v.geometry); return b && underBox(b, r); })) now.set(k, v);
  for (const r of rects) {
    let found = [];
    try { found = map.queryRenderedFeatures([[r.left, r.top], [r.right, r.bottom]], { layers }); } catch { /* a layer not drawn yet answers nothing */ }
    for (const [k, v] of heldLabelEntries(found)) if (!now.has(k)) now.set(k, v);
  }
  const { set, clear } = heldLabelChanges(was, now);
  for (const [target, state] of set) map.setFeatureState(target, state);
  for (const [target, state] of clear) map.setFeatureState(target, state);
  for (const k of was.keys()) heldLabels.delete(k);
  for (const [k, v] of now) heldLabels.set(k, v);
}
// A street our own lettering names on the screen (a bus street's name, or the name leading its
// route list) is not named again beside it by the ground's tiles (#174: "E 17th Ave" twice). The
// two are matched in the short form the sheets set ("W Alameda Ave"), without a direction before
// it. Panning brings the ground's name back where ours is off the screen.
const bareStreet = (name) => String(name).replace(/^[NSEW] /, '');
const groundStreet = ['let', 'short', shortStreet(['let', 'label', ['to-string', ['coalesce', ['get', 'name'], '']], ['case', ['==', ['var', 'label'], ''], ['to-string', ['coalesce', ['get', 'ref'], '']], ['var', 'label']]]),
  ['case', ['in', ['slice', ['var', 'short'], 0, 2], ['literal', ['N ', 'S ', 'E ', 'W ']]], ['slice', ['var', 'short'], 2], ['var', 'short']]];
const streetBase = new Map();
let streetKey = '';
function streetsOnScreen() {
  const n = activeDrawing().id;
  const id = `street-name-${n}`;
  if (!map.getLayer(id)) return;
  if (!streetBase.has(id)) streetBase.set(id, map.getFilter(id));
  const ours = ['bus-street', 'picked-street', 'bus-number', 'picked-number'].map((l) => `${l}-${n}`).filter((l) => map.getLayer(l));
  // One rendered query per layer, a step each: all four in one query was 37-62
  // ms of ours in one task (#1084). The names are the same union either way.
  if (!ours.length) return applyStreetNames(id, []);
  const names = new Set();
  let left = ours.length;
  for (const layer of ours) enqueueSettle(() => {
    for (const f of map.queryRenderedFeatures({ layers: [layer] })) {
      const name = f.properties.kind === 'bus-street' ? f.properties.label : f.properties.street;
      if (name) names.add(bareStreet(name));
    }
    if (--left === 0) applyStreetNames(id, [...names].sort());
  }, `streetNames:${layer}`);
}
function applyStreetNames(id, list) {
  const filter = list.length ? ['all', streetBase.get(id), ['!', ['in', groundStreet, ['literal', list]]]] : streetBase.get(id);
  // (A new style, on a change of theme, comes with the layer's own filter again.)
  const key = JSON.stringify(filter);
  if (key === streetKey && JSON.stringify(map.getFilter(id)) === key) return;
  streetKey = key;
  map.setFilter(id, filter);
}
let streetView = -1;
map.on('idle', () => { if (streetView !== settleView) { streetView = settleView; enqueueSettle(streetsOnScreen, 'streets'); } });
new ResizeObserver(keepVisible).observe(card);
// Each line's colour, as the sheets draw it (a station lists its lines by letter only).
const colorOf = new Map();
function readRailColours() {
  const source = `sheet-${activeDrawing().id}`;
  if (!map.getSource(source)) return;
  for (const f of sourceFeatures(source, { sourceLayer: TILE_LAYER, filter: ['==', ['get', 'kind'], 'rail'] })) colorOf.set(f.properties.route, f.properties.color);
}
let railView = -1;
map.on('idle', () => {
  if (railView === settleView) return;
  railView = settleView;
  // One source query, in its own step with the names' (settle queue, #979).
  enqueueSettle(readRailColours, 'railColors');
});
const rails = (list) => list.map((route) => ({ mode: 'rail', route, color: colorOf.get(route) ?? '#888888' }));
const buses = (text) => routeList(text).map((route) => ({ mode: 'bus', route }));
// A hall's station: its name beside it (the label carries no id) names the hall,
// and a rail station's hall carries that station's own id.
const hallNamed = (label) => {
  if (!label) return null;
  const text = String(label.properties.text ?? '');
  const halls = sourceFeatures(`sheet-${activeDrawing().id}`, { sourceLayer: TILE_LAYER, filter: ['==', ['get', 'kind'], 'hall'] });
  return halls.find((f) => String(f.properties.name ?? '').replace(/ Station$/, '') === text) ?? null;
};
const stationOfHall = (hall) => {
  const source = `sheet-${activeDrawing().id}`;
  return sourceFeatures(source, { sourceLayer: TILE_LAYER, filter: ['all', ['==', ['get', 'kind'], 'station'], ['==', ['get', 'shape'], 'name']] })
    .find((f) => String(f.properties.id) === String(hall.id))?.properties ?? null;
};
map.on('click', async (e) => {
  if (liveView?.alertTap?.(e)) return;
  const vehicleHit = liveView?.vehicleTap?.(e);
  if (vehicleHit) return showVehicle(vehicleHit);
  await Promise.all([loadPick(), loadSay()]);
  const { pickFrom } = pickCode;
  opener = null;
  found.remove();
  foundPlace = null;
  selectedAt = e.lngLat;
  const n = activeDrawing().id;
  const touch = [[e.point.x - 22, e.point.y - 22], [e.point.x + 22, e.point.y + 22]];
  const selectedStop = nearestStop(map.getLayer('route-stops') ? map.queryRenderedFeatures(touch, { layers: ['route-stops'] }) : [], e.point, (at) => map.project(at));
  if (selectedStop) return placeCard({ [selectedStop.properties.mode === 'rail' ? 'station' : 'stop']: selectedStop.properties,
    feature: selectedStop, departureRoute: picked?.route });
  const reach = 9;
  const box = [[e.point.x - reach, e.point.y - reach], [e.point.x + reach, e.point.y + reach]];
  const hit = (ids) => map.queryRenderedFeatures(box, { layers: ids.map((id) => `${id}-${n}`).filter((id) => map.getLayer(id)) });
  // One box can hold several stops, names or letters in a crowded corner: the
  // one under the finger is the nearest drawn mark, not the first listed.
  const nearest = (ids) => nearestMark(hit(ids), e.point, (at) => map.project(at));
  for (const f of hit(['rail', 'letter'])) if (f.properties.color) colorOf.set(f.properties.route, f.properties.color);
  // RTD's stop groups first: a lettered stop, or a street whose stops are lettered, lists its
  // routes by the letter of the stop each one uses (the table itself is the key, below).
  const station = nearest(['station', 'name'])?.properties;
  const lettered = station ? null : nearest(['group-stop', 'pick-letter', 'stop-letter'])?.properties;
  if (lettered?.letter) return placeCard({ lettered });
  const bus = hit(['bus']).map((f) => f.properties).sort((a, b) => b.n - a.n)[0];
  const stopMark = nearestStop(hit(['stop', 'pick-stop']), e.point, (at) => map.project(at));
  const stop = stopMark?.properties;
  if (stop) return placeCard({ stop, feature: stopMark });
  // A hall is a station's room, not the street it stands on (DESIGN.md, "Terminals"):
  // a rail station's hall carries that station's id, and a bus-only hall names itself.
  // Its name beside it counts as the hall.
  const hall = nearest(['hall']) ?? hallNamed(nearest(['hall-label']));
  if (hall) {
    const at = stationOfHall(hall.properties);
    if (at) return placeCard({ station: at });
    // A hall with no drawn station name is still somewhere a rider waits: open RTD's
    // stop or station for it (named by GTFS) with its routes and next departures,
    // rather than a "Bus station" dead end (#1120). Match its id, then its name,
    // then the nearest stop within a short walk; the drawn name is the last fallback.
    const hallId = hall.properties.station ?? hall.properties.id;
    const hallName = String(hall.properties.name ?? '');
    const mark = { ...hall, properties: { ...hall.properties, id: hallId } };
    const [hx, hy] = markCenter(hall);
    const metres = (s) => Math.hypot(((s.at?.[0] ?? Infinity) - hx) * 85000, ((s.at?.[1] ?? Infinity) - hy) * 111000);
    const open = (entry) => {
      const lines = String(entry.lines ?? '').trim();
      const busRoutes = String(entry.buses ?? '').trim().split(/\s+/).filter(Boolean).join(', ');
      if (lines) return placeCard({ station: entry, feature: mark });
      if (busRoutes) return placeCard({ stop: { ...entry, name: entry.name ?? entry.label, routes: busRoutes, mode: 'bus', heading: '' }, feature: mark });
      return placeCard({ station: entry, feature: mark });
    };
    readDirectory().then((d) => {
      const all = d.stations ?? [];
      const near = all.slice().sort((a, b) => metres(a) - metres(b))[0];
      const entry = all.find((s) => String(s.id) === String(hallId))
        ?? all.find((s) => String(s.name ?? s.label ?? '').replace(/ Station$/, '') === hallName.replace(/ Station$/, ''))
        ?? (near && metres(near) < 250 ? near : null);
      if (entry) open(entry); else tell({ title: esc(hallName), note: 'Bus station' });
    }).catch(() => tell({ title: esc(hallName), note: 'Bus station' }));
    return;
  }
  const what = pickFrom({
    station,
    letter: nearest(['letter'])?.properties,
    rail: [...new Map(hit(['rail']).map((f) => [f.properties.route, f.properties])).values()],
    stop,
    label: nearest(['picked-number', 'picked-stack', 'bus-number', 'bus-stack'])?.properties,
    bus,
  });
  if (!what) {
    return close();
  }
  if (what.bus === bus?.routes && bus?.groups) {
    return tell({ title: esc(bus.street), lead: 'Routes by the letter of their stop', groups: groupList(bus.groups),
      routes: buses(bus.others ?? ''), also: bus.others ? 'Also on this street' : '', note: what.note === 'Bus' ? '' : what.note });
  }
  const routes = [...rails(what.rail ?? []), ...buses(what.bus ?? '')];
  // A line with only one route on it can mean only that route: it is picked at once, and named
  // on its own small card, not a card asking the reader to pick it.
  if (routes.length === 1 && !station && !stop) {
    const p = { mode: routes[0].mode, route: routes[0].route };
    setPick(p);
    return openCard(p);
  }
  tell({ title: what.title, note: what.note, routes, ...leaves({ station, stop: station ? null : stop }) });
});
map.on('dragstart', () => {
  selectedAt = null;
  if (picked) {
    // A selected route remains named while panning; its compact card takes little room.
    const focused = card.contains(document.activeElement);
    if (shown?.kind !== 'route') openCard(picked);
    if (focused) map.getCanvas().focus({ preventScroll: true });
  } else close();
});

// --- Next departures (js/panel/departures.js; #13) ---------------------------------
// The panel reads RTD's timetable and knows nothing of the sheets. This is the part that does:
// which stop or station a card is for, and where on the card its departures go. Scheduled
// times, redrawn each half minute while the card shows them, so a bus that has left drops off.
// The panel's code and RTD's timetable load with the first stop's or station's card, not with the page.
let departuresCode = null;
let departures = null;
const loadDepartures = async () => {
  departuresCode ??= await import('../panel/departures.js');
  departures ??= departuresCode.departureSource(new URL('../../data/departures/', import.meta.url));
  return departuresCode;
};
// What a tapped place's card asks the timetable for: a station's platforms, or one stop.
const leaves = ({ station, stop }) => (station?.id != null ? { station: station.id } : stop?.id != null ? { stops: [String(stop.id)] } : {});
let departuresTimer = 0;
let departureRequest = 0;
const departureChip = (row) => {
  const mode = drawnRoutes?.rail?.includes(row.route) ? 'rail' : 'bus';
  const color = mode === 'rail' ? colorOf.get(row.route) : null;
  const look = color ? ` class="chip rail" style="background:${esc(color)};color:${esc(inkOn(color))}"` : ' class="chip"';
  return `<button type="button"${look} data-mode="${mode}" data-route="${esc(row.route)}" aria-pressed="${picked?.mode === mode && picked.route === row.route}"><span class="sr">${color ? '' : 'Route '}</span>${esc(row.name)}<span class="sr">${color ? ' Line' : ''}</span></button>`;
};
// RTD's live predictions for the card's stops (js/panel/live.js), asked of the site's relay only
// while a stop's or a station's card is open. Without them (an older relay, a feed that fails, a
// dropped connection, data built before trips were kept) the card shows the timetable, and says so.
const loadLive = async () => {
  liveCode ??= await import('../panel/live.js');
  if (!liveWatch) {
    const url = new URL('../../live/stream?for=card', import.meta.url);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    liveWatch = liveCode.watcher(url.href, { changed: () => redrawDepartures?.() });
  }
  return liveCode;
};
// Panel alerts and the vehicle panel's words (js/panel/alerts.js, vehicle.js; #13), loaded
// with the first card that asks, like the departures and route panels.
let alertsCode = null;
let vehicleCode = null;
const loadAlerts = async () => (alertsCode ??= await import('../panel/alerts.js'));
const loadVehicle = async () => (vehicleCode ??= await import('../panel/vehicle.js'));
// Whether a route is on the map (the same drawn routes a chip's mode is read from).
const knownRoute = (r) => Boolean(drawnRoutes?.rail?.includes(r) || drawnRoutes?.bus?.includes(r));
const panelAlertOpts = () => ({ aliases: meta.live?.routes ?? {}, known: knownRoute });

// The alerts section of an open route card (#13): only RTD's in-effect alerts naming this
// route, only while they are arriving fresh. Redrawn in place; a keyboard focus inside the
// section keeps its place by leaving the old words alone.
async function renderRouteAlerts(what) {
  const box = card.querySelector('.route-alerts');
  if (!box || shown !== what || box.contains(document.activeElement)) return;
  const code = await loadAlerts().catch(() => null);
  const live = await loadLive().catch(() => null);
  if (!code || shown !== what || !box.isConnected || box.contains(document.activeElement)) return;
  const state = liveWatch?.state();
  const route = picked?.route ?? what.routes?.[0]?.route;
  const list = route && live?.alertsFresh(state, Date.now())
    ? code.alertsForRoute(state.alerts, route, panelAlertOpts()) : [];
  box.innerHTML = code.panelAlertsHtml(list);
  box.hidden = !list.length;
}

// The vehicles on an open route's line right now (#13, in Live): the count is the fact,
// each row a vehicle a tap opens. Positions only; nothing here moves a vehicle (Principle 1).
async function renderRouteVehicles(what) {
  const box = card.querySelector('.route-vehicles');
  if (!box || shown !== what || box.contains(document.activeElement)) return;
  const code = await loadVehicle().catch(() => null);
  if (!code || shown !== what || !box.isConnected || box.contains(document.activeElement)) return;
  const route = picked?.route ?? what.routes?.[0]?.route;
  const vs = route ? (liveView?.go.vehicles() ?? []).filter((v) => v.route === route) : [];
  if (!vs.length) { box.innerHTML = ''; box.hidden = true; return; }
  const rows = vs.slice(0, 4).map((v) => `<li><button type="button" class="vehicle-row" data-vehicle="${esc(v.id)}">${esc(code.compass(v.bearing) || (v.mode === 'rail' ? 'Train' : 'Bus'))}</button></li>`).join('');
  box.innerHTML = `<span class="head" role="heading" aria-level="3">Vehicles now</span><ul>${rows}${vs.length > 4 ? `<li class="more-row">and ${vs.length - 4} more</li>` : ''}</ul>`;
  box.hidden = false;
}

// A tapped vehicle's card (#13): its route, where it is headed and its next stop, how late
// it is (when a prediction matches its trip at that stop), and how full. Lines with no
// honest source stay out (js/panel/vehicle.js). Its chip opens the route's card.
function showVehicle(v) {
  if (!v?.route) return;
  clearInterval(departuresTimer);
  redrawDepartures = null;
  card.classList.remove('arrival', 'list', 'open');
  card.classList.add('route'); // the compact head layout a route card uses (chip + name on one line)
  const mode = v.mode === 'rail' ? 'rail' : 'bus';
  const what = { kind: 'vehicle', vehicle: v, routes: [{ mode, route: v.route, ...(mode === 'rail' ? { color: colorOf.get(v.route) ?? '#888888' } : {}) }] };
  shown = what;
  let name = mode === 'rail' ? `${v.route} Line` : `Route ${v.route}`;
  let delayMin = null;
  let announced = false;
  const render = () => {
    if (shown !== what) return;
    const lines = vehicleCode ? vehicleCode.vehicleLines(v, { delayMin }) : [];
    card.innerHTML = `<div class="head"><div class="routes">${chip(what.routes[0])}</div><b id="card-title" role="heading" aria-level="2">${esc(name)}</b></div>`
      + (lines.length ? `<span class="line">${detail(lines.join(' · '))}</span>` : '')
      + '<button type="button" class="close" aria-label="Close">\u00d7</button>';
    card.hidden = false;
    syncOverlays();
    if (!announced && vehicleCode) { announced = true; say(vehicleCode.vehicleSaid(name, lines)); }
  };
  loadVehicle().then(() => render(), () => {});
  routeEntry({ mode, route: v.route }).then((r) => {
    if (r && mode === 'bus' && r.name) { name = String(r.name); render(); }
  }).catch(() => {});
  if (v.stopId && v.trip) armVehicleDelay(what, v, (minutes) => { delayMin = minutes; render(); });
  requestAnimationFrame(keepVisible);
}

// How late the tapped vehicle is: its trip's prediction at its next stop against the
// timetable there, matched the same way a card's live times are (#13). No match, no line.
async function armVehicleDelay(what, v, applyDelay) {
  try {
    const dep = await loadDepartures();
    const { index, records, ids } = await departures.stops({ stops: [v.stopId] });
    if (!records.length || shown !== what) return;
    const tripsStop = (await departures.trips(ids))[0];
    const live = await loadLive().catch(() => null);
    if (!live || shown !== what) return;
    const fill = () => {
      if (shown !== what || card.hidden) return;
      const state = liveWatch.state();
      if (!live.fresh(state, Date.now())) return;
      const next = dep.upcoming(records, index, dep.clockIn(new Date(), index.tz), {
        only: (route) => route === v.route,
        live: live.liveFor(state, ids, [tripsStop], index, Date.now()),
      });
      const t = next.rows.flatMap((row) => row.times).find((x) => x.live && x.trip === String(v.trip));
      if (t) applyDelay(t.minutes - t.scheduled);
    };
    liveWatch.watch(ids);
    redrawDepartures = () => { if (shown === what && !card.hidden) fill(); };
    departuresTimer = setInterval(() => {
      if (shown === what && !card.hidden) { liveWatch.watch(ids); fill(); }
      else { clearInterval(departuresTimer); if (redrawDepartures) { redrawDepartures = null; liveWatch?.watch([]); } }
    }, 15_000);
    fill();
  } catch { /* no honest delay: the line stays out */ }
}
// How long live times may take to arrive before the card says they aren't loading.
const LIVE_WAIT_MS = 20_000;
async function showDepartures(what) {
  const request = ++departureRequest;
  clearInterval(departuresTimer);
  redrawDepartures = null;
  const box = card.querySelector('.departures');
  if (!box || (what.station == null && !what.stops?.length)) { liveWatch?.watch([]); return; }
  box.innerHTML = '<p class="none">Loading departures…</p>';
  box.hidden = false;
  liveWatch?.watch([]);
  // #1154: the card paints first. Its departures (RTD's timetable read, then the
  // rows built) ran in the same frames as the card's first paint, and at 4x CPU
  // that put the card's paint over 100 ms. One frame later the card is on screen
  // and the placeholder fills in.
  await new Promise((resolve) => requestAnimationFrame(resolve));
  try {
    const { upcoming, clockIn, departuresHtml, accessible, lastTripTonight, lastTripHtml } = await loadDepartures();
    const { index, records, ids } = await departures.stops({ stops: what.stops ?? [], station: what.station ?? null });
    if (request !== departureRequest || shown !== what || !box.isConnected) return;
    // A stop's own line under its departures: its number, and whether a wheelchair can board there.
    const about = what.stops?.length === 1 ? [what.note?.includes(what.stops[0]) ? '' : `Stop ${what.stops[0]}`, accessible(records[0])].filter(Boolean).join(' · ') : '';
    const live = records.length ? await loadLive().catch(() => null) : null;
    if (request !== departureRequest || shown !== what || !box.isConnected) return;
    const alertsMod = records.length ? await loadAlerts().catch(() => null) : null;
    if (request !== departureRequest || shown !== what || !box.isConnected) return;
    const asked = Date.now();
    let trips = null; // each departure's trip, read once predictions arrive
    let tripsAsked = false;
    const draw = () => {
      if (request !== departureRequest || shown !== what || !box.isConnected) return;
      const now = Date.now();
      const state = live ? liveWatch.state() : null;
      const isFresh = Boolean(live && state && live.fresh(state, now));
      if (isFresh && !tripsAsked) {
        tripsAsked = true;
        departures.trips(ids).then((t) => { trips = t; if (shown === what) draw(); }, () => {});
      }
      const next = records.length ? upcoming(records, index, clockIn(new Date(now), index.tz), {
        first: (route) => Boolean(drawnRoutes?.rail?.includes(route)),
        only: (route) => !what.departureRoute || route === what.departureRoute,
        live: isFresh && trips ? live.liveFor(state, ids, trips, index, now) : null,
      }) : null;
      // Which kind of time is shown is always said. Live times were tried and are not here: said too.
      const failed = live && !isFresh && (state?.problem || now - asked > LIVE_WAIT_MS);
      const kind = next?.live ? 'Minutes live · clock times scheduled' : failed && next?.rows.length ? 'Scheduled · live times unavailable' : '';
      // Collapsed, one row per route serving here (#333): at a hub the soonest three hid
      // whole lines (the A to Denver Airport behind "All departures"), frequency unstated.
      const most = what.moreDepartures ? Infinity : Math.max(3, new Set((next?.rows ?? []).map((r) => r.name)).size);
      const lines = routesOf(what);
      // Alerts in the panel (#13): every in-effect alert naming these stops or a route
      // serving them, while alerts are arriving fresh. Drawn marks keep their own words on
      // the map; here the text belongs with the departures it changes.
      const serving = new Set([...lines.map((r) => r.route), ...records.flatMap((rec) => (rec?.d ?? []).map(([p]) => index.patterns[p]?.[0])).filter(Boolean)]);
      const alertList = alertsMod && live && state && live.alertsFresh(state, now)
        ? alertsMod.alertsForPlace(state.alerts, { stops: ids, routes: [...serving] }, panelAlertOpts()) : [];
      const alertsSegment = alertsMod ? alertsMod.panelAlertsHtml(alertList) : '';
      const expand = (next?.rows.length ?? 0) > 3 || lines.length > 1;
      // A redraw while the keyboard is in the box (a live update, or a chip pressed) keeps its place.
      const heldChip = box.contains(document.activeElement) ? document.activeElement.closest('button[data-route]') : null;
      const keep = what.focusChip ?? (heldChip ? { mode: heldChip.dataset.mode, route: heldChip.dataset.route } : null);
      const heldMore = box.contains(document.activeElement) && document.activeElement.matches('button.all-departures');
      what.focusChip = null;
      // A stop's own last trip tonight (#333, C3): the next-departures rows stop three hours out, so this reads the whole day.
      const lastTrip = what.stops?.length === 1 && records.length && !next?.through ? lastTripTonight(records, index, clockIn(new Date(now), index.tz)) : null;
      box.innerHTML = `<span class="head" role="heading" aria-level="3">Next departures${what.departureRoute ? ` · ${esc(what.departureRoute)}` : ''}, ${next?.live ? 'live' : 'scheduled'}</span>`
        + (next ? departuresHtml(next, { chip: departureChip, most, eachRoute: !what.moreDepartures }) : '<p class="none">RTD’s timetable lists no trips here.</p>')
        + alertsSegment
        + (expand ? `<button type="button" class="all-departures" aria-expanded="${Boolean(what.moreDepartures)}">${what.moreDepartures ? 'Show less' : next?.rows.length > most ? 'All departures and lines' : 'Lines here'}</button>` : '')
        + (what.moreDepartures && lines.length > 1 ? `<div class="routes">${lines.map(chip).join('')}</div>` : '')
        + (kind ? `<p class="kind">${esc(kind)}</p>` : '')
        + (lastTrip ? lastTripHtml(lastTrip) : '')
        + (about ? `<p class="about">${detail(about)}</p>` : '');
      box.dataset.kind = next?.live ? 'live' : 'scheduled';
      box.hidden = false;
      const back = keep && [...box.querySelectorAll('button[data-route]')].find((c) => c.dataset.mode === keep.mode && c.dataset.route === keep.route);
      (back ?? (heldMore ? box.querySelector('button.all-departures') : null))?.focus({ preventScroll: true });
    };
    draw();
    redrawDepartures = () => { if (shown === what && box.isConnected && !card.hidden) draw(); };
    if (live) {
      liveWatch.watch(ids);
    }
    departuresTimer = setInterval(() => {
      if (shown === what && box.isConnected && !card.hidden) { if (live) liveWatch.watch(ids); draw(); }
      else { clearInterval(departuresTimer); if (redrawDepartures) { redrawDepartures = null; liveWatch?.watch([]); } }
    }, 15_000);
  } catch {
    if (request !== departureRequest || shown !== what || !box.isConnected) return;
    box.innerHTML = '<p class="none">Departure times aren’t loading. Check your connection.</p>';
    box.hidden = false;
  }
}

// A station's or a stop's card, from a tap or from the list of what's in view.
function placeCard({ station, lettered, stop, feature, departureRoute }, { focus = false } = {}) {
  if (feature) {
    selectedAt = markCenter(feature);
    foundPlace = { id: feature.properties.id, kind: station ? 'station' : 'stop' };
    found.getElement().classList.toggle('stop', !station);
    found.setLngLat(selectedAt).addTo(map);
  }
  if (lettered) {
    if (!pickCode) { loadPick().then(() => placeCard({ station, lettered, stop, feature, departureRoute }, { focus })); return; }
    tell({ title: esc(lettered.name), note: `Bus stop ${lettered.letter}${lettered.heading ? ` · ${lettered.heading}` : ''}`,
      groups: groupList(`${lettered.letter} ${routeList(lettered.routes).join(' ')}`), ...leaves({ stop: lettered }), place: lettered });
  } else {
    if (!pickCode) { loadPick().then(() => placeCard({ station, lettered, stop, feature, departureRoute }, { focus })); return; }
    const what = pickCode.pickFrom({ station, stop });
    tell({ title: what.title, note: what.note, departureRoute, routes: [...rails(what.rail ?? []), ...buses(what.bus ?? '')], ...leaves({ station, stop }), place: station ?? stop });
  }
  // Opened from the list, the card takes the focus its button had: the button is gone.
  if (focus) (card.querySelector('button:not(.close)') ?? card.querySelector('button.close')).focus();
}

// --- The stop groups' key (#198) --------------------------------------------------
// Where RTD letters its stops (downtown's 15th and 17th Streets), the table saying which routes
// stop at which letter is a key on the screen, not a plate on the map: it shows whenever one of
// the lettered stops is in view, in whichever corner of the screen is free of them, the open
// card and the controls, covering no place or station name, Live alert mark, rail letter or route-number
// list where a corner avoids them (#431), and fades out while the map moves when its corner covers a stop or the
// stops go off the screen, to fade in again, moved if need be, once the map stops (Chris,
// 2026-11-25: "it should always be on screen when it is supposed to be on screen"). The build
// says where each group's stops are on each sheet (sheets.json, groups). A tap opens its table
// on the card, its routes buttons there as on any card.
const keyBox = document.querySelector('#key');
const SLOTS = ['top-right', 'top-left', 'bottom-right', 'bottom-left'];
// The room kept clear of a stop's letter, and between the key and the screen's edges.
const KEY_CLEAR = 10;
let keyGroup = null; // the group the key shows, by its index in stopGroups
let keySlot = null;
function keyRows(g) {
  return groupList(g.rows).map((r, i) => `<span class="row"><i class="g${i % GROUP_INK.light.length}">${esc(r.letter)}</i><span class="routes">${r.routes
    .map((x) => `<span data-route="${esc(x.route)}">${esc(x.route)}</span>`).join('')}</span></span>`).join('');
}
// A picked route's row in the key: its letter's square ringed and the route set as the card's
// pressed chip is, so the reader sees which stop it uses.
function markKey() {
  if (!keyBox || keyGroup === null) return;
  for (const row of keyBox.querySelectorAll('.row')) {
    let on = false;
    for (const r of row.querySelectorAll('[data-route]')) {
      const it = picked?.mode === 'bus' && picked.route === r.dataset.route;
      r.classList.toggle('picked', it);
      on ||= it;
    }
    row.classList.toggle('picked', on);
  }
}
// Each group's stops on the screen now, in the map's own pixels.
function keyStops() {
  const box = map.getContainer();
  const w = box.clientWidth;
  const h = box.clientHeight;
  const id = activeDrawing().id;
  return stopGroups.map((g) => (g.at?.[id] ?? []).map((c) => map.project(c)).filter((p) => p.x >= 0 && p.y >= 0 && p.x <= w && p.y <= h));
}
// Each corner's rectangle for the key, in the map's pixels: the top corners under the top edge
// (where the keyboard's list button sits), the bottom ones above the sheet buttons and the
// theme button, where the card opens.
function slotRect(slot) {
  const box = map.getContainer().getBoundingClientRect();
  const steps = document.querySelector('#steps').getBoundingClientRect();
  const toggle = themeButton.getBoundingClientRect();
  const live = document.querySelector('#live-status.shown, #live-status.fading') ?? document.querySelector('#mode-control');
  // Go's line hangs below the mode control in the same stack (#400): the key's top slots start
  // under the whole stack, or the line prints over the key's rows.
  const goStack = ['#go-line:not([hidden]):not(.sr)'].map((s) => document.querySelector(s)).filter(Boolean);
  const stackBottom = Math.max(live.getBoundingClientRect().bottom, ...goStack.map((e) => e.getBoundingClientRect().bottom));
  const top = stackBottom - box.top + 12;
  const w = keyBox.offsetWidth;
  const h = keyBox.offsetHeight;
  // Fully on screen at its natural width at any corner (#423, Principle 2): the width is its
  // own (index.html, width: max-content), never the squeezed width of wherever it last stood.
  const left = Math.max(12, Math.min(slot.endsWith('left') ? steps.left - box.left : toggle.right - box.left - w, box.width - 12 - w));
  const locateEl = slot.endsWith('left') ? document.querySelector('#locate-toggle') : null;
  const offEl = slot.endsWith('left') ? document.querySelector('#locate-off') : null;
  const statusEl = slot.endsWith('left') ? document.querySelector('#locate-status') : null;
  // the locate button is always visible above #steps, so always clear it; when
  // on, its #locate-off button protrudes 10px above the circle (index.html),
  // so clear the higher of the two tops
  const locateTop = locateEl ? Math.min(locateEl.getBoundingClientRect().top,
    ...(offEl && !offEl.hidden ? [offEl.getBoundingClientRect().top] : [])) : null;
  const bottomAnchor = keyBottomAnchor({
    tipVisible: Boolean(document.querySelector('#locate-tip:not([hidden])')),
    locateTop,
    statusTop: Math.min(statusEl?.textContent.trim() ? statusEl.getBoundingClientRect().top : Infinity, document.querySelector('#locate-recovery:not([hidden])')?.getBoundingClientRect().top ?? Infinity) === Infinity ? null : Math.min(statusEl?.textContent.trim() ? statusEl.getBoundingClientRect().top : Infinity, document.querySelector('#locate-recovery:not([hidden])')?.getBoundingClientRect().top ?? Infinity),
    tipTop: document.querySelector('#locate-tip:not([hidden])')?.getBoundingClientRect().top ?? null,
    stepsTop: steps.top,
  }) - box.top; // key clears the locate button (and any status pill/tip) above #steps
  const y = slot.startsWith('top') ? top : bottomAnchor - 12 - h;
  return { left, top: y, right: left + w, bottom: y + h };
}
const overlaps = (a, b, pad = 0) => a.left - pad < b.right && b.left - pad < a.right && a.top - pad < b.bottom && b.top - pad < a.bottom;
function slotFree(slot, stops) {
  const r = slotRect(slot);
  if (stops.some((p) => p.x > r.left - KEY_CLEAR && p.x < r.right + KEY_CLEAR && p.y > r.top - KEY_CLEAR && p.y < r.bottom + KEY_CLEAR)) return false;
  if (!card.hidden) {
    const box = map.getContainer().getBoundingClientRect();
    const c = card.getBoundingClientRect();
    if (overlaps(r, { left: c.left - box.left, top: c.top - box.top, right: c.right - box.left, bottom: c.bottom - box.top }, 8)) return false;
  }
  // The Key's button and open panel (#492) are HTML over the map like the card: no slot under either.
  const box2 = map.getContainer().getBoundingClientRect();
  for (const el of [document.querySelector('#key-toggle'), document.querySelector('#key-panel')]) {
    if (!el || el.hidden) continue;
    const c = el.getBoundingClientRect();
    if (c.width && overlaps(r, { left: c.left - box2.left, top: c.top - box2.top, right: c.right - box2.left, bottom: c.bottom - box2.top }, 8)) return false;
  }
  // Go's strip along the bottom (#400) is HTML over the map like the card: no slot under it.
  const strip = document.querySelector('#go-strip:not([hidden])');
  if (strip) {
    const box = map.getContainer().getBoundingClientRect();
    const g = strip.getBoundingClientRect();
    if (overlaps(r, { left: g.left - box.left, top: g.top - box.top, right: g.right - box.left, bottom: g.bottom - box.top }, 8)) return false;
  }
  return true;
}
// How much of a corner a rider would lose under the key (#431, gates 482 and 484):
// the place, station, hall and landmark names, the Live alert marks (a closed
// stop's X first among them), the rail lines' letters and the route-number lists
// whose words meet the corner's rectangle, counted once each. Names, route lists
// and letters are scored by what is actually drawn, with a source fallback only
// where the key itself hides what it covers (key-slot.js): a name slid under the
// key is dropped by namesOffChrome (#435) or held off by the keepout marks (#366),
// so names keep their source boxes (a station name's measured `bx`, a place, hall
// or landmark name's estimated box); a route list slid under the key is held off
// by the same keepout marks (the route symbols place with collision on), so route
// lists keep a tight source box for their own glyphs — centred and lifted as
// style.js sets them, with no pad grown round the street's run, which scored a
// corner clear in pixels as covering lists (gate 484, Union). Rail letters are
// scored as rendered alone: their layers draw over collision, so the key's
// keepout cannot suppress them, and the held chips the #435 filter can drop sit
// inside their station name's box, already counted there. Source boxes do not
// depend on where the key stands, and moving the key can only shrink a corner's
// rendered part, so choosing on settling cannot oscillate. Only the key moves for
// these: names, route lists, letters and marks are never shifted or hidden for it.
// The queries one scoring asks, named as the entries they feed. `n` is the
// active drawing's id: the sheet source, its place classes and the landmark tiers
// all follow from it and the map's zoom, never from a typed-in zoom or layer list.
function slotQueries(n) {
  const sheetSource = `sheet-${n}`;
  // Place names as this drawing sets them (style.js): cities and towns on the wide
  // drawings, neighbourhoods closer in, a place sharing a station's name not set twice.
  const classes = n < 2.5 ? ['city', 'town'] : ['suburb', 'quarter', 'neighbourhood'];
  const tiers = [[1, 15], [2, 16], [3, 17]].filter(([, minzoom]) => map.getZoom() >= minzoom).map(([tier]) => tier);
  return {
    station: { source: sheetSource, opts: { sourceLayer: TILE_LAYER,
      filter: ['all', ['==', ['get', 'kind'], 'station'], ['==', ['get', 'shape'], 'name']] } },
    place: { source: 'ground', opts: { sourceLayer: 'place',
      filter: ['in', ['get', 'class'], ['literal', classes]] } },
    hall: { source: sheetSource, opts: { sourceLayer: TILE_LAYER, filter: ['==', ['get', 'kind'], 'hall-label'] } },
    landmarks: tiers.length ? { source: 'landmarks', opts: { filter: ['in', ['get', 'tier'], ['literal', tiers]] } } : null,
    routes: { source: sheetSource, opts: { sourceLayer: TILE_LAYER,
      filter: ['in', ['get', 'kind'], ['literal', ['bus-label', 'bus-stack']]] } },
  };
}
// Source features already asked for in this view. A view is the camera, style and
// source data since the last move, data update, resize or theme change (settleView
// and settleEpoch above), so one query serves the entries step and any later trigger in the same
// view, and nothing is re-asked. The map's own features are the truth: no query is
// answered from a copy of the source.
let keyFeatures = null; // { view, byQuery: Map }
function sourceFeatures(source, opts) {
  if (!map.getSource(source)) return [];
  const query = opts?.filter ? { ...opts, validate: false } : opts;
  if (keyFeatures?.view !== settleView || keyFeatures?.epoch !== settleEpoch) keyFeatures = { view: settleView, epoch: settleEpoch, byQuery: new Map() };
  const key = `${source}|${JSON.stringify(query ?? {})}`;
  if (!keyFeatures.byQuery.has(key)) {
    let features = [];
    try { features = map.querySourceFeatures(source, query); } catch { /* a source still loading answers nothing */ }
    keyFeatures.byQuery.set(key, features);
  }
  return keyFeatures.byQuery.get(key);
}
function slotSourceEntries() {
  if (!keySlotCode) return { station: [], place: [], hall: [], landmark: [], routes: [] };
  const { stationEntries, placeEntries, hallEntries, landmarkEntries, routeEntries } = keySlotCode;
  const n = activeDrawing().id;
  const queries = slotQueries(n);
  const project = (c) => map.project(c);
  let state = {};
  try { state = map.getGlobalState() ?? {}; } catch {}
  const station = stationEntries(sourceFeatures(queries.station.source, queries.station.opts), project, state);
  const place = placeEntries(sourceFeatures(queries.place.source, queries.place.opts), project, {
    named: new Set(stations.map((s) => String(s).toUpperCase())),
    sizeFor: (p) => {
      const major = p.class === 'city' && Number(p.rank ?? 99) <= PLACE_MAJOR_RANK;
      const area = ['suburb', 'quarter', 'neighbourhood'].includes(p.class);
      return { size: sample(PLACE_SIZE, n) + (major ? 2 : 0), spacing: major ? 0.26 : area ? sample(AREA_SPACING, n) : 0.22,
        upper: !area, maxEm: area ? AREA_MAX_WIDTH : 8 };
    },
  });
  const hall = hallEntries(sourceFeatures(queries.hall.source, queries.hall.opts), project, sample(NAME_SIZE, n) - 2);
  const landmark = queries.landmarks ? landmarkEntries(sourceFeatures(queries.landmarks.source, queries.landmarks.opts), project) : [];
  // A route list's lift beside its street, as style.js sets it (liftBeside): beside
  // a paired street, clear of both lines and the gap between them.
  const numberSize = sample(NUMBER_SIZE, n);
  const streetWidth = (p) => (p.acls
    ? busStreetWidth(n, p.xcls ?? p.cls) + 2 * sample(RAIL_GAP, n) + 2 * busStreetWidth(n, p.acls)
    : busStreetWidth(n, p.cls));
  const liftFor = (p, stack) => (-numberOffset(n, streetWidth(p)) + (stack ? ROW_HEIGHT / 2 : 0)) * numberSize;
  const routes = routeEntries(sourceFeatures(queries.routes.source, queries.routes.opts), project, numberSize, liftFor);
  return { station, place, hall, landmark, routes };
}
/** For each corner, the source entries whose box it covers. One pass over the
 * entries answers all four corners: a pass per corner was most of a corner's
 * 51 ms step at z16 (#1084). */
function slotSourceNames(source = slotSourceEntries()) {
  const names = Object.fromEntries(SLOTS.map((slot) => [slot, new Set()]));
  if (!keySlotCode) return names;
  const { boxesIntersect } = keySlotCode;
  const rects = Object.fromEntries(SLOTS.map((slot) => [slot, slotRect(slot)]));
  for (const e of [...source.station, ...source.place, ...source.hall, ...source.landmark]) {
    for (const slot of SLOTS) if (boxesIntersect(e.box, rects[slot])) names[slot].add(e.id);
  }
  return names;
}
/** The layers a scoring asks about, read once: map.getStyle() serializes the
 * whole style, and asking it from every corner step was most of a corner's
 * 48 ms at z16 (#1084). */
function slotScoreContext() {
  if (!keySlotCode) return null;
  const { keyNameLayerIds, keyAlertLayerIds, keyRouteLayerIds, keyLetterLayerIds, keyShieldLayerIds } = keySlotCode;
  const n = activeDrawing().id;
  // The style's layers as the key's predicates read them (id, type, source,
  // visibility, zoom band), built from the public layer order: map.getStyle()
  // serializes the whole style, ~30 ms at z16 (#1084).
  const layers = map.getLayersOrder().map((id) => {
    const l = map.getLayer(id);
    return { id, type: l.type, source: l.source, layout: { visibility: map.getLayoutProperty(id, 'visibility') ?? 'visible' }, minzoom: l.minzoom, maxzoom: l.maxzoom };
  });
  const present = (ids) => ids.filter((id) => !map.getLayer || map.getLayer(id));
  return {
    nameIds: present(keyNameLayerIds(layers)),
    alertIds: present(keyAlertLayerIds(layers)),
    routeIds: present(keyRouteLayerIds(layers)).filter((id) => id.endsWith(`-${n}`)),
    letterIds: present(keyLetterLayerIds(layers)).filter((id) => id.endsWith(`-${n}`)),
    shieldIds: present(keyShieldLayerIds(layers)).filter((id) => id.endsWith(`-${n}`)),
    networkIds: layers.filter((l) => l.source?.startsWith('sheet-') && l.type !== 'symbol').map((l) => l.id),
  };
}
function slotScores(source = slotSourceEntries(), slots = SLOTS, sourceNames = null, ctx = slotScoreContext()) {
  if (!keySlotCode) return Object.fromEntries(slots.map((slot) => [slot, { names: 0, marks: 0, letters: 0, shields: 0, routes: 0, network: 0 }]));
  const { distinctCount, countLetters, countShields, countRouteLists, nameIdentity, boxesIntersect } = keySlotCode;
  const { nameIds, alertIds, routeIds, letterIds, shieldIds, networkIds } = ctx;
  const sourceRoutes = routeIds.length ? source.routes : [];
  const scores = {};
  for (const slot of slots) {
    const r = slotRect(slot);
    const box = [[r.left, r.top], [r.right, r.bottom]];
    const names = new Set();
    if (nameIds.length) for (const f of map.queryRenderedFeatures(box, { layers: nameIds })) names.add(nameIdentity(f));
    if (sourceNames) for (const id of sourceNames[slot]) names.add(id);
    else for (const e of [...source.station, ...source.place, ...source.hall, ...source.landmark]) if (boxesIntersect(e.box, r)) names.add(e.id);
    scores[slot] = {
      names: names.size,
      marks: alertIds.length ? distinctCount(map.queryRenderedFeatures(box, { layers: alertIds })) : 0,
      // Rail letters as rendered: they draw over collision, so the key's keepout
      // cannot hide one from this query while it stands over it.
      letters: letterIds.length ? countLetters(map.queryRenderedFeatures(box, { layers: letterIds })) : 0,
      // Express shields as rendered (#502): placed before the lettering that
      // follows and untouched by the chrome filter, so a shield drawn under the
      // key still answers this query there.
      shields: shieldIds.length ? countShields(map.queryRenderedFeatures(box, { layers: shieldIds })) : 0,
      // Route lists as rendered, plus their own tight glyph boxes from source for
      // a list the keepout has held off the corner the key now occupies.
      routes: countRouteLists(routeIds.length ? map.queryRenderedFeatures(box, { layers: routeIds }) : [], sourceRoutes, r),
      // How much of the network a corner would cover, after the counts above.
      network: networkIds.length ? map.queryRenderedFeatures(box, { layers: networkIds }).length : 0,
    };
  }
  return scores;
}
function keyShown(on) {
  keyBox.classList.toggle('off', !on);
  keyBox.setAttribute('aria-hidden', String(!on));
  keyBox.tabIndex = on ? 0 : -1;
}
// While the map moves: the key stays where it is, and fades out if that corner is no longer
// free or its stops have left the screen; it fades back in if both come right again there.
// The key explains letter markers, so it shows only at zooms where a marker layer is
// drawn (#521). The threshold is read once from sheetStyle()'s own marker bands —
// mapStyle widens every live band to 0–24 (above), so the map's style cannot say it.
let markerFromZoom;
function keyMarkersLive() {
  if (markerFromZoom === undefined) {
    if (!keySlotCode) return false;
    try { markerFromZoom = keySlotCode.markerLiveFromZoom(sheetStyle(theme(), stations, colors, { district, routeLines, lists, drawingLists, continuous: true }).layers) ?? Infinity; }
    catch { markerFromZoom = Infinity; }
  }
  return map.getZoom() >= markerFromZoom;
}
function keyMoving() {
  if (!keyBox || keyGroup === null) return;
  const stops = keyStops()[keyGroup];
  keyShown(!(shown?.key) && keyMarkersLive() && stops.length > 0 && !!keySlot && slotFree(keySlot, stops));
}
// Once the map stops (or the card opens or closes): the group whose stops are in view, in its
// corner if that is still free of its stops and covers no place or station name, Live alert
// mark, rail letter or route-number list, or else in the free corner covering the least of
// those first (names, marks and letters, then route lists: key-slot.js), then of the
// network. A name or route list the map has slid under the key — counted from its source
// box, since the key's own keepout has dropped it from what is rendered — a rail letter
// now under it, or a closure mark Live has just drawn there, sends it moving; if every
// free corner covers one of them, the least-covering one is taken and the key stays on
// screen (#431). Only the key moves.
//
// The scores come from the map a query at a time (startKeyScore below): this fast part
// decides whether a scoring is needed and starts it. The key keeps its corner until
// the scores land, and a repeat trigger for the same view reuses the last scores.
function placeKey() {
  if (!keyBox || !map.isStyleLoaded() || map.isMoving()) return;
  const stops = keyStops();
  const g = stops.findIndex((s) => s.length);
  // keyMarkersLive() is false until key-slot.js loads, so trigger that load
  // (and re-place when it lands) before the gate, or a stationary map would
  // never gain its key.
  if (g >= 0 && !shown?.key && !keySlotCode) { loadKeySlot().then(() => placeKey()).catch(() => {}); return keyShown(false); }
  if (g < 0 || shown?.key || !keyMarkersLive()) return keyShown(false);
  if (g !== keyGroup) {
    keyGroup = g;
    keySlot = null;
    const group = stopGroups[g];
    keyBox.innerHTML = `<b>${esc(group.title)}</b>${keyRows(group)}`;
    keyBox.setAttribute('aria-label', `${group.title}: which routes stop at each lettered stop`);
    markKey();
  }
  const free = SLOTS.filter((slot) => slotFree(slot, stops[g]));
  if (!free.length) return keyShown(false);
  if (!keySlotCode) { loadKeySlot().then(() => placeKey()); return; }
  // One free corner needs no scores: it is taken whichever corner covers less.
  if (free.length === 1) { keySlot = free[0]; return showKeySlot(); }
  if (keyScores?.view === settleView && keyScores.epoch === settleEpoch) return keyApply(keyScores.scores);
  if (keyRun?.view === settleView) return; // the scoring in flight places it
  startKeyScore();
}
// Puts the key in its chosen corner. A key that moves corner is set there unseen,
// then fades in.
function showKeySlot() {
  if (!keySlot) return keyShown(false);
  const r = slotRect(keySlot);
  const moved = keyBox.dataset.slot !== keySlot;
  if (moved) {
    keyShown(false);
    keyBox.classList.add('still');
    keyBox.dataset.slot = keySlot;
    void keyBox.offsetWidth;
    keyBox.classList.remove('still');
  }
  // Status height can change without changing the chosen corner.
  keyBox.style.left = `${r.left}px`;
  keyBox.style.top = `${r.top}px`;
  keyShown(true);
}
// Takes the least-covering free corner from a finished scoring. The stops and free
// corners are read again now: the card or a control may have changed while it ran.
function keyApply(scores) {
  const stops = keyGroup === null ? [] : (keyStops()[keyGroup] ?? []);
  const free = stops.length ? SLOTS.filter((slot) => slotFree(slot, stops)) : [];
  if (!free.length) return keyShown(false);
  const keep = keySlot && free.includes(keySlot) && !keySlotCode.coversProtected(scores[keySlot]);
  if (!keep) keySlot = keySlotCode.chooseSlot(free, (slot) => scores[slot]);
  showKeySlot();
}
// --- The key's scoring schedule (#979) ------------------------------------------
// A scoring asks the map what a corner would cover (slotSourceEntries, slotScores).
// One gesture used to run several full scorings, each a run of source queries in one
// task: 0.8-1.7 s of first-party map work after every pan, pinch and fling (#959).
// A scoring now runs one map query per animation frame, so a tap is answered
// between them. A repeat trigger in the same view reuses the scores; a camera move,
// source data, a resize, a style or theme change is a new view, and a scoring for
// an older view stops at its next step.
let keyScores = null; // { view, epoch, scores }: the last finished scoring
let keyRun = null; // { view, source, scores }: the scoring in flight
let keyPlanned = false;
// Every trigger (moveend, idle, a card opening, Live's refresh) shares one run a frame.
function planKey() {
  if (keyPlanned) return;
  keyPlanned = true;
  requestAnimationFrame(() => { keyPlanned = false; placeKey(); });
}
// One map query per step, in the shared settling queue (settleView above): each
// step's cost is one query (the largest measured single call was 48 ms on a phone
// GPU), never a settling's whole set.
function startKeyScore() {
  const queries = slotQueries(activeDrawing().id);
  const run = { view: settleView, epoch: settleEpoch, source: null, names: null, ctx: null, scores: {} };
  keyRun = run;
  for (const q of Object.values(queries)) if (q) enqueueSettle(() => sourceFeatures(q.source, q.opts), `keySource:${q.source}`);
  enqueueSettle(() => { run.source = slotSourceEntries(); }, 'keyEntries');
  enqueueSettle(() => { run.names = slotSourceNames(run.source); }, 'keySourceNames');
  enqueueSettle(() => { run.ctx = slotScoreContext(); }, 'keyContext');
  // One corner a step: the four corners' rendered queries were 64 ms in one task
  // at z16 (#1084), and each corner is independent.
  for (const slot of SLOTS) enqueueSettle(() => { run.scores[slot] = slotScores(run.source, [slot], run.names, run.ctx)[slot]; }, `keyScore:${slot}`);
  enqueueSettle(() => {
    if (keyRun === run) keyRun = null;
    keyScores = { view: run.view, epoch: run.epoch, scores: run.scores };
    if (run.view === settleView) keyApply(run.scores);
  }, 'keyApply');
}
if (keyBox) {
  keyShown(false);
  map.on('move', keyMoving);
  map.on('moveend', placeKey);
  map.on('idle', placeKey);
  addEventListener('resize', () => { keySlot = null; planKey(); });
  new MutationObserver(planKey).observe(card, { attributes: true, attributeFilter: ['hidden', 'class'] });
  // The locate stack can appear/disappear without a map move (tap -> denied
  // pill, tip show/dismiss, locate on/off showing its off button): re-place
  // the key so it never sits under any of them (PR #394 review, serious).
  for (const [sel, opts] of [['#locate-status', { childList: true, characterData: true }],
    ['#locate-tip', { attributes: true, attributeFilter: ['hidden'], childList: true }],
    ['#locate-off', { attributes: true, attributeFilter: ['hidden'] }], ['#locate-recovery', { attributes: true, attributeFilter: ['hidden'] }],
    // Go's line appears and changes without a map move (#400): re-place the key then,
    // or it stays printed over by the stack it has just grown under.
    ['#go-line', { attributes: true, attributeFilter: ['hidden', 'class'], childList: true, characterData: true }]]) {
    const el = document.querySelector(sel);
    if (el) new MutationObserver(planKey).observe(el, opts);
  }
  new ResizeObserver(planKey).observe(card);
  keyBox.addEventListener('click', (e) => {
    if (keyGroup === null) return;
    const g = stopGroups[keyGroup];
    opener = keyBox;
    selectedAt = null;
    tell({ title: esc(g.title), lead: 'Each stop serves the routes of its letter', groups: groupList(g.rows), key: true });
    keyShown(false);
    // From the keyboard (a click with no pointer), the card takes the key's focus: the key is gone.
    if (e.detail === 0) (card.querySelector('button:not(.close)') ?? card.querySelector('button.close')).focus({ preventScroll: true });
  });
}

// --- The Key (#492): what the marks mean ----------------------------------------
// A button always on screen (index.html, #key-toggle) opens a panel listing, for the drawing on
// screen now, every transit symbol it draws and what it means (key.js builds the rows from
// style.js's own constants and the data's colours and letters, so a swatch is the map's mark at
// its drawn size). The stop-group key above is unchanged: it still appears where a lettered stop
// is in view, in a free corner, and its corner choice now also keeps clear of this button and
// panel (slotFree). The panel rebuilds when the map settles at a new drawing or the theme
// changes, closes when a card opens over it or Go steps the furniture aside, and gives its
// focus back to the button on close.
const keyToggle = document.querySelector('#key-toggle');
const keyPanel = document.querySelector('#key-panel');
const keyBody = document.querySelector('#key-body');
const keyClose = document.querySelector('#key-close');
let keyOpen = false;
function buildKeyPanel() {
  if (!keyCode) { loadKey().then(() => { if (keyOpen) buildKeyPanel(); }); return; }
  // The panel is bottom-anchored, so a rebuild that changes its height moves the
  // close button up under a finger already on it (a rest settle can change the
  // drawing just after opening). While it is open, keep the outer box as it is
  // and let new content scroll inside; the first build, before the reveal, sizes
  // it naturally.
  const openHeight = keyOpen ? keyPanel.getBoundingClientRect().height : 0;
  keyBody.innerHTML = keyCode.keySectionsHtml(keyCode.keySections({
    theme: theme(), drawingId: activeDrawing().id, colors, rail: meta.rail ?? [],
    groupLetters: groupList(stopGroups[0]?.rows ?? '').map((r) => r.letter),
    extras: meta.extras ?? [],
    time: chosenTime,
  }));
  updateTimeUI();
  if (openHeight) keyPanel.style.height = `${openHeight}px`;
  // The measured hours the chooser names come from the directory (readDirectory below);
  // once they are in, the words gain them.
  readDirectory().then(() => updateTimeUI()).catch(() => {});
}
// --- The Key's time chooser (#11) ---------------------------------------------------
// Under the panel's title: one time named, four picks. Picking redraws the lines for
// that time (the style's `time` global state) and writes the choice in the address.
// Live replaces the chosen time while it is on (the chooser sleeps), and turning Live
// off brings the chosen time back: its restyle captures and restores these paints.
const keyTimes = document.querySelector('#key-times');
const keyTimeNow = document.querySelector('#key-time-now');
function updateTimeUI() {
  if (!keyTimes) return;
  const windows = { midday: timeWindows.midday ?? (meta.window ? [meta.window.from, meta.window.to] : undefined), eve: timeWindows.eve };
  if (keyTimeNow) keyTimeNow.textContent = mode === 'live' || mode === 'go'
    ? 'Live, next 90 minutes'
    : `Showing ${timeLabel(chosenTime, windows)}`;
  if (!keyTimes.children.length) {
    for (const t of MAP_TIMES) {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.time = t;
      button.textContent = timeName(t);
      // Like the Key button above: a touch acts as the finger lifts, and a click it may
      // still make is not counted again.
      let tappedAt = -Infinity;
      button.addEventListener('pointerup', (e) => {
        if (e.pointerType === 'mouse' || !e.isPrimary) return;
        const box = button.getBoundingClientRect();
        if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom) return;
        tappedAt = performance.now();
        setChosenTime(t);
      });
      button.addEventListener('click', (e) => {
        if (e.detail && performance.now() - tappedAt < 800) return;
        setChosenTime(t);
      });
      keyTimes.append(button);
    }
  }
  const asleep = mode !== 'network';
  for (const button of keyTimes.children) {
    button.setAttribute('aria-pressed', String(button.dataset.time === chosenTime));
    button.disabled = asleep;
    button.setAttribute('aria-label', `Show ${timeLabel(button.dataset.time, windows)}`);
  }
}
function setChosenTime(t) {
  if (!isMapTime(t) || t === chosenTime) { updateTimeUI(); return; }
  chosenTime = t;
  map.setGlobalStateProperty('time', t);
  // The address's time part only (like writeMode below): a time tap never rewrites the centre.
  const next = withTime(location.hash || opening, t);
  if (next !== location.hash) history.replaceState(history.state, '', next);
  updateTimeUI();
  if (keyOpen) buildKeyPanel();
  readDirectory().then(() => { updateTimeUI(); say(`Showing ${timeLabel(t, { midday: timeWindows.midday ?? (meta.window ? [meta.window.from, meta.window.to] : undefined), eve: timeWindows.eve })}`); }).catch(() => say(`Showing ${timeName(t)}`));
}
let keyOpenRequest = 0;
async function setKeyOpen(on, { focus = true } = {}) {
  if (!keyToggle || !keyPanel) return;
  const request = ++keyOpenRequest;
  // The panel's body is a dynamic import (#492). Opening before it lands
  // showed a short panel that then grew by a few hundred pixels, moving the
  // close button out from under a finger already on it. Wait for the content
  // first (a later toggle wins if one arrives meanwhile), then reveal once.
  if (on) {
    if (!keyCode) { try { await loadKey(); } catch { /* show what we have */ } }
    // The time chooser's words and buttons come from the directory.
    try { await readDirectory(); } catch { /* build without it */ }
    if (request !== keyOpenRequest) return;
    // Fill the panel before it is shown: it is bottom-anchored, so any content
    // added after the reveal moves the close button up under the tap that just
    // opened it.
    buildKeyPanel();
  }
  keyOpen = on;
  keyPanel.hidden = !on;
  if (!on) keyPanel.style.height = '';
  keyToggle.setAttribute('aria-expanded', String(on));
  if (on) {
    planKey();
    if (focus) keyClose?.focus({ preventScroll: true });
  } else if (focus) keyToggle.focus({ preventScroll: true });
  syncOverlays();
}
if (keyToggle && keyPanel) {
  // Like the zoom steps above (#517): Safari on an iPhone may make no click of a tap
  // within about 300 ms of the last one, so a touch (or pen) acts when the finger
  // lifts and the click it may still make is not counted again. A mouse, a key or
  // a screen reader still act on click alone.
  let keyTappedAt = -Infinity;
  const liftedOn = (el, e) => {
    if (e.pointerType === 'mouse' || !e.isPrimary) return false;
    const box = el.getBoundingClientRect();
    return !(e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom);
  };
  keyToggle.addEventListener('pointerup', (e) => {
    if (!liftedOn(keyToggle, e)) return;
    keyTappedAt = performance.now();
    setKeyOpen(!keyOpen);
  });
  keyToggle.addEventListener('click', (e) => {
    if (e.detail && performance.now() - keyTappedAt < 800) return;
    setKeyOpen(!keyOpen);
  });
  let keyCloseTappedAt = -Infinity;
  keyClose?.addEventListener('pointerup', (e) => {
    if (!liftedOn(keyClose, e)) return;
    keyCloseTappedAt = performance.now();
    setKeyOpen(false);
  });
  keyClose?.addEventListener('click', (e) => {
    if (e.detail && performance.now() - keyCloseTappedAt < 800) return;
    setKeyOpen(false);
  });
  // Escape closes the Key from anywhere on the page, not only while focus is inside
  // the panel, and setKeyOpen gives the focus back to the Key button (#976).
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && keyOpen) setKeyOpen(false); });
  map.on('moveend', () => { if (keyOpen) buildKeyPanel(); });
  map.on('idle', () => { if (keyOpen) buildKeyPanel(); });
  new MutationObserver(() => { if (!card.hidden) setKeyOpen(false, { focus: false }); })
    .observe(card, { attributes: true, attributeFilter: ['hidden', 'class'] });
  new MutationObserver(() => { if (keyOpen) buildKeyPanel(); })
    .observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  new MutationObserver(() => { if (root.classList.contains('go')) setKeyOpen(false, { focus: false }); })
    .observe(root, { attributes: true, attributeFilter: ['class'] });
}

// --- What's in view, for a keyboard or a screen reader (#135) ----------------------
// Nobody can tap a chosen spot on the map without seeing it, so a button lists what the sheet
// draws on screen: its stations and stops, each opening its card, and its lines and routes,
// each picked as on a card. It shows only when it has the keyboard's focus; a screen reader
// finds it next after the map.
const listButton = document.querySelector('#inview');
const byName = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true });
const byRoute = (a, b) => a.route.localeCompare(b.route, undefined, { numeric: true });
function inView() {
  const n = activeDrawing().id;
  const drawn = (id) => (map.getLayer(`${id}-${n}`) ? map.queryRenderedFeatures({ layers: [`${id}-${n}`] }).map((f) => f.properties) : []);
  const once = (list, key) => [...new Map(list.map((p) => [key(p), p])).values()];
  for (const p of drawn('rail')) if (p.color) colorOf.set(p.route, p.color);
  const selected = (map.getLayer('route-stops') ? map.queryRenderedFeatures({ layers: ['route-stops'] }) : []).map((feature) => {
    const p = feature.properties;
    return { name: [p.name, p.heading].filter(Boolean).join(', '), [p.mode === 'rail' ? 'station' : 'stop']: p, feature, departureRoute: picked?.route };
  });
  const stations = once([...drawn('station').map((station) => ({ name: station.name, station })), ...selected.filter((p) => p.station)], (p) => p.station.id ?? p.name).sort(byName);
  const stops = once([
    ...once(drawn('group-stop').filter((p) => p.letter), (p) => `${p.name}|${p.letter}`).map((lettered) => ({ name: `${lettered.name}, stop ${lettered.letter}`, lettered })),
    ...once(drawn('stop'), (p) => `${p.name}|${p.heading}`).map((stop) => ({ name: [stop.name, stop.heading].filter(Boolean).join(', '), stop })),
    ...selected.filter((p) => p.stop),
  ], (p) => p.stop?.id ?? p.name).sort(byName);
  const lines = rails([...new Set(drawn('rail').map((p) => p.route))]).sort(byRoute);
  const routes = [...new Set(drawn('bus').flatMap((p) => routeList(p.routes)))].map((route) => ({ mode: 'bus', route })).sort(byRoute);
  return { places: [...stations, ...stops], stations: stations.length, routes: [...lines, ...routes], lines: lines.length };
}
function showList() {
  selectedAt = null;
  found.remove();
  foundPlace = null;
  clearInterval(departuresTimer);
  redrawDepartures = null;
  liveWatch?.watch([]);
  card.classList.remove('route', 'arrival');
  const { places, stations, routes, lines } = inView();
  shown = { list: true, places, routes };
  opener = listButton;
  const part = (head, html) => (html ? `<span class="head" role="heading" aria-level="3">${head}</span>${html}` : '');
  const placeList = (from, to) => (to > from ? `<div class="places">${places.slice(from, to).map((p, i) => `<button type="button" data-place="${from + i}">${esc(p.name)}</button>`).join('')}</div>` : '');
  const routeRow = (list) => (list.length ? `<div class="routes">${list.map(chip).join('')}</div>` : '');
  const nothing = !places.length && !routes.length;
  card.innerHTML = `<b id="card-title" role="heading" aria-level="2">In view</b>`
    + (nothing ? '<span>No lines or stations here</span>' : '')
    + part('Stations', placeList(0, stations)) + part('Stops', placeList(stations, places.length))
    + part('Rail lines', routeRow(routes.slice(0, lines))) + part('Bus routes', routeRow(routes.slice(lines)))
    + '<span class="hint"></span><button type="button" class="close" aria-label="Close">\u00d7</button>';
  card.classList.add('list');
  card.hidden = false;
  syncOverlays();
  const count = (k, one, many) => (k ? `${k} ${k === 1 ? one : many}` : '');
  say(['In view:', [count(stations, 'station', 'stations'), count(places.length - stations, 'stop', 'stops'), count(lines, 'rail line', 'rail lines'), count(routes.length - lines, 'bus route', 'bus routes')].filter(Boolean).join(', ') || 'nothing'].join(' '));
  (card.querySelector('button:not(.close)') ?? card.querySelector('button.close')).focus();
}
listButton?.addEventListener('click', showList);

// --- The address is the share link (address.js) ----------------------------------
// It holds the actual zoom, the centre and the picked route, rewritten as the map comes to
// rest: no history entry per move, so Back never walks through the map's moves (what the
// rider opens gets one entry of its own, overlays.js, #1139). Opening it shows the same view.

// A plain visit keeps its plain address until the view changes: it is the opening view, and the
// loading picture is fetched early only for an address without one (index.html).
const opening = writeView({ zoom: OPENING_ZOOM, center: home });
let mode = 'network'; // the map's mode (#400): Network, Live or Go; the address carries it, never Go's rider position
updateTimeUI(); // the Key's time chooser (#11), asleep only while Live or Go is on
function remember(e) {
  if (e?.locate) return; // S3 privacy: a locate-driven move never reaches the address/share link
  const centreNow = map.getCenter().toArray();
  const own = locateView?.centredCentre ?? locateView?.lastCentre; // centredCentre, not the latest fix: the camera sits where locate centred it (S3 review)
  // Belt and braces (S3): even a rider-chosen pick/zoom while the camera still
  // sits on the blue dot must not write that centre. Pan away and the chosen
  // view is written normally again.
  if (own && Math.abs(centreNow[0] - own[0]) < 1e-4 && Math.abs(centreNow[1] - own[1]) < 1e-4) return;
  // A station card that is open is part of what the address shares (#1162), with any route
  // picked on it: the link reopens the same card instead of only its view.
  const hash = writeView({ zoom: map.getZoom(), center: centreNow, pick: picked, station: shown?.station ?? null, mode, time: chosenTime });
  if (hash === location.hash || (!location.hash && hash === opening)) return;
  history.replaceState(history.state, '', hash);
}
map.on('moveend', remember);
map.on('resize', () => {
  map.setMaxBounds(roomy());
  if (framed) showDistrict(0);
});
// An address edited in place, or a link to this page followed from itself.
// A Back that closes an overlay lands on the address from before it opened; the page
// keeps the view it is showing then (overlays.js, onPop), so that one is not followed.
let suppressHash = null;
addEventListener('hashchange', (event) => {
  if (suppressHash && event.newURL === suppressHash) { suppressHash = null; return; }
  // A resize can rewrite the address before this queued event is handled. Read the
  // address that was followed, so its view wins over that intervening map update.
  const v = readView(new URL(event.newURL).hash);
  if (!v || (v.center && !onMap(v.center))) return;
  openingZoom = false;
  selectedAt = null;
  map.jumpTo({ zoom: clampZoom(v.zoom), ...(v.center ? { center: v.center } : {}) });
  if (v.station) applyAddressStation(v.station, v.pick);
  else applyAddressPick(v.pick);
  if (v.time && v.time !== chosenTime) setChosenTime(v.time);
  if (v.mode !== mode) setMode(v.mode, { ask: false });
});
// A picked route in the address opens its card too, as a tap on it would: closing the card
// clears the pick, the same as after a tap. A rail line's chip takes its colour from the map.
let directory = null;
const readDirectory = () => (directory ??= fetch(new URL('../../data/directory.json', import.meta.url)).then((r) => (r.ok ? r.json() : { routes: [] })).catch(() => ({ routes: [] }))
  .then((d) => { timeWindows = d.windows ?? {}; return d; }));
const routeEntry = (p) => readDirectory().then((d) => d.routes.find((r) => r.route === p.route && r.mode === p.mode) ?? null);
// Positions are optional: keep Live's code off the opening map's critical path.
// The mode control (#400): Network | Live | Go. Network is the map as it always was; Live adds the vehicles
// and alerts; Go adds a list of what is heading toward the rider.
const liveButton = document.querySelector('#live-button');
const modeButtons = { network: document.querySelector('#network-button'), live: liveButton, go: document.querySelector('#go-button') };
let startingLive = null, goView = null, modeRun = 0;
const ensureLive = () => (liveView ? Promise.resolve(liveView) : (startingLive ??= (async () => {
  liveButton.setAttribute('aria-busy', 'true');
  const status = document.querySelector('#live-status');
  status.textContent = 'Loading live positions…';
  status.classList.add('shown');
  planKey();
  try {
    const { initLive } = await import('../live.js');
    liveView = initLive(map, { meta, directory: readDirectory, theme, changed: planKey, controlled: true });
    // A route card's vehicle rows follow the feed (#13), redrawn in place on each refresh.
    liveView.go.onRefresh(() => { if (shown?.kind === 'route' && !card.hidden) renderRouteVehicles(shown); });
    window.sheetsLive = liveView; // QA hooks (capture.mjs), like window.sheetsMap
    return liveView;
  } catch {
    status.textContent = globalThis.navigator?.onLine === false ? 'You’re offline.' : 'Live positions aren’t loading right now. Try Live again.';
    planKey();
    return null;
  } finally { startingLive = null; liveButton.setAttribute('aria-busy', 'false'); }
})()));
// The mode is in the share link; Go's rider position never is. Only the mode part of the address is
// rewritten here, so a camera still sitting on the rider's dot is never written either (#386, S3).
function writeMode() {
  const next = withMode(location.hash || opening, mode);
  if (next !== location.hash && !(next === opening && !location.hash)) history.replaceState(history.state, '', next === opening ? location.pathname + location.search : next);
}
async function setMode(next, { ask = true } = {}) {
  if (!['network', 'live', 'go'].includes(next)) return;
  const run = ++modeRun;
  if (next !== 'network') {
    const live = await ensureLive();
    if (!live || run !== modeRun) { if (run === modeRun && !live) next = 'network'; else return; }
  }
  mode = next;
  for (const [name, button] of Object.entries(modeButtons)) button.setAttribute('aria-pressed', String(name === next));
  if (next === 'network') { goView?.exit(); liveView?.setOn(false); }
  else {
    liveView.setOn(true);
    if (next === 'live') goView?.exit();
    else {
      if (!goView) {
        const [{ initGo }, liveCode] = await Promise.all([import('../go-view.js'), import('../panel/live.js')]);
        if (run !== modeRun) return;
        const streamUrl = new URL('../../live/stream?for=card', import.meta.url);
        streamUrl.protocol = streamUrl.protocol === 'https:' ? 'wss:' : 'ws:';
        const locate = locateView ?? await initLocateDeferred().catch(() => null);
        goView ??= initGo({ map, live: liveView, locate, liveCode, streamUrl: streamUrl.href,
          loadStops: () => fetch(new URL('../../data/stops.geojson', import.meta.url)).then((r) => { if (!r.ok) throw new Error('stops'); return r.json(); }),
          els: { root: document.documentElement, line: document.querySelector('#go-line'), strip: document.querySelector('#go-strip'), control: document.querySelector('#mode-control'), finder: document.querySelector('#finder') } });
      }
      goView.enter({ ask });
    }
  }
  writeMode();
  updateTimeUI();
  planKey();
  syncOverlays();
}
liveButton.addEventListener('click', () => setMode('live'));
modeButtons.network.addEventListener('click', () => setMode('network'));
modeButtons.go.addEventListener('click', () => setMode('go'));
// The overlays' history entry (#1139): everything the rider opens over the map, closed
// innermost first. A Back that lands on the address from before it opened is not followed
// (suppressHash); the address is rewritten from the view still on screen instead.
overlayHistory = createOverlayHistory({
  snapshot: () => ({
    mode: mode !== 'network',
    key: keyOpen,
    search: document.querySelector('#finder .pop')?.hidden === false,
    card: !card.hidden,
  }),
  order: ['mode', 'key', 'search', 'card'],
  close: (name) => ({
    mode: () => setMode('network', { ask: false }),
    key: () => setKeyOpen(false, { focus: false }),
    search: () => searchControl?.close(),
    card: () => close({ focus: false }),
  })[name]?.(),
  history,
  location,
  onPop: ({ previous, target, at }) => {
    // Only suppress the hashchange if an overlay was actually closed by this Back.
    // If no overlays were open before (previous has none), this is a normal navigation
    // (or initial load popstate) and the hashchange should be followed.
    const hadOverlays = previous && (previous.mode || previous.key || previous.search || previous.card);
    const hasOverlays = target && (target.mode || target.key || target.search || target.card);
    if (!hadOverlays || hasOverlays) return;
    suppressHash = at;
    remember();
  },
});
liveButton.disabled = false;
modeButtons.go.disabled = false;
// A shared link in Live or Go opens that mode. It never asks for the rider's location: that waits for a tap on Go's
// location button, as everywhere else (#386).
if (asked?.mode && asked.mode !== 'network') setMode(asked.mode, { ask: false });
// A picked route framed whole in the map left clear above its card.
// Route search frames it at the closest zoom that leaves room for the card.
function frame(r) {
  const [w, s, e, n] = r.bbox ?? [];
  if (![w, s, e, n].every(Number.isFinite)) return;
  const box = map.getContainer().getBoundingClientRect();
  const over = card.hidden ? box.bottom : card.getBoundingClientRect().top;
  // The labels run past the route's own ends; the fit leaves their measured room.
  const side = routeEndRoom(r);
  const pad = { top: (searchBar ? searchBar.getBoundingClientRect().bottom - box.top : 0) + 16, left: side, right: side, bottom: Math.max(16, box.bottom - over + 12) };
  const fit = map.cameraForBounds([[w, s], [e, n]], { padding: pad });
  if (!fit) return;
  const zoom = clampZoom(fit.zoom);
  const center = fit.zoom === zoom ? fit.center : [(w + e) / 2, (s + n) / 2];
  map.jumpTo({ center, zoom });
  if (fit.zoom !== zoom) map.panBy([0, (pad.bottom - pad.top) / 2], { duration: 0 });
}
function openCard(p, { framed = false, entry } = {}) {
  if (!pickCode) { loadPick().then(() => openCard(p, { framed, entry })); return; }
  if (!pickCode.pickCard(p ?? {})) return;
  let routeCard = null;
  const fill = (r, announce = false) => {
    if (picked !== p || (routeCard && shown !== routeCard)) return;
    const what = pickCode.pickCard(p, r);
    routeCard = { ...what, entry: r, routes: [...rails(what.rail ?? []), ...buses(what.bus ?? '')] };
    tell(routeCard, { pick: p, announce });
  };
  fill(entry, true);
  // RTD's name for it, its ends and how often it runs come from the directory, read once.
  routeEntry(p).then((r) => { if (!r) return; fill(r); if (framed && picked === p && shown === routeCard) frame(r); });
  if (p.mode === 'rail' && !colorOf.has(p.route)) map.once('idle', () => routeEntry(p).then(fill));
}
// A picked route the address names is set once the map has its style, if the sheets still draw
// it (sheets.json, routes). An old name for routes they draw under names of their own (a family
// now separate routes, #306) picks the one, or offers each on a card. An old link to a route RTD
// has dropped opens on the plain map.
let addresses = 0; // the addresses applied: a late directory answers only the newest
function applyAddressPick(p) {
  const asking = ++addresses;
  const open = (q) => { setPick(q); openCard(q); };
  if (p && drawsRoute(drawnRoutes, p)) return open(p);
  close();
  setPick(null); // also removes an invalid route from the address when no card was open
  if (!p) return;
  readDirectory().then((d) => {
    // The reader has since opened something else: theirs stays.
    if (asking !== addresses || picked || !card.hidden) return;
    const names = renamedRoutes(d.routes, drawnRoutes, p);
    if (names.length === 1) return open({ mode: p.mode, route: names[0] });
    if (!pickCode) { loadPick().then(() => { if (asking === addresses) applyAddressPick(p); }); return; }
    // A route the sheets do not draw and the directory knows no new name for: say
    // so on a card, naming it, instead of leaving a blank map (#1118).
    if (!names.length) { tell(pickCode.unknownCard(p)); return; }
    const what = pickCode.familyCard(p.route, names);
    selectedAt = null;
    tell({ ...what, routes: buses(what.bus) });
  });
}
// A station the address names opens its card, as a tap on it would (#1162), and the camera
// stays where the address put it. A route the address also names is picked on that card,
// not opened as a card of its own. An id this build doesn't know says so, like an unknown route.
function applyAddressStation(id, pick = null) {
  const asking = ++addresses;
  readDirectory().then((d) => {
    if (asking !== addresses) return;
    const station = (d.stations ?? []).find((s) => String(s.id) === String(id)) ?? null;
    if (!station) {
      close();
      setPick(null);
      if (!pickCode) { loadPick().then(() => { if (asking === addresses) applyAddressStation(id, pick); }); return; }
      tell(pickCode.unknownStationCard(id));
      return;
    }
    close();
    const onRoute = pick && drawsRoute(drawnRoutes, pick) ? pick : null;
    if (onRoute) setPick(onRoute);
    // The card's letter chips take their colours from the drawing, read now rather than
    // waiting for the idle pass that fills them after the opening view.
    try { readRailColours(); } catch { /* the idle pass fills them */ }
    placeCard({ station, departureRoute: onRoute?.route ?? null });
  });
}
if (asked?.station) map.once('load', () => applyAddressStation(asked.station, asked.pick));
else if (asked?.pick) map.once('load', () => applyAddressPick(asked.pick));

// --- Search (js/search/) -----------------------------------------------------------
// Search reads RTD's data and knows nothing of the sheets. This is the part that does: it moves
// the map to what was found, on a sheet that shows it, and opens the card a tap there opens. It
// is the only part of search the zoomable map replaces.
const STREET_ZOOM = 13; // a station or a Park-n-Ride is shown at least this close, where its streets read
function goTo(r, from) {
  openingZoom = false;
  opener = from;
  found.remove();
  const focus = () => (card.querySelector('button:not(.close)') ?? card.querySelector('button.close'))?.focus({ preventScroll: true });
  if (r.kind === 'route') {
    const p = { mode: r.mode, route: r.route };
    selectedAt = null;
    if (!drawsRoute(drawnRoutes, p)) {
      // A route RTD lists that the sheets don't draw: its card, with nothing to highlight.
      setPick(null);
      if (!pickCode) { loadPick().then(() => goTo(r, from)); return focus(); }
      const what = pickCode.pickCard(p, r.entry);
      tell({ ...what, entry: r.entry, routes: [] });
      return focus();
    }
    // The route is framed between the search bar and its card once the card is drawn.
    setPick(p);
    openCard(p, { framed: true, entry: r.entry });
    return focus();
  }
  if (!r.at) return;
  const want = r.kind === 'stop' ? 16.5 : STREET_ZOOM;
  if (picked) { setPick(null); say(pickSaid(null)); }
  map.easeTo({ center: r.at, zoom: Math.max(map.getZoom(), want), duration: 380 });
  selectedAt = r.at;
  found.getElement().classList.toggle('stop', r.kind === 'stop');
  found.setLngLat(r.at).addTo(map);
  // The sheet draws a stop's or a station's mark where the build placed it, beside its street,
  // which is not always RTD's own point for it. Once the sheet has drawn, the ring and the
  // card's place move onto the mark itself, so the ring sits round what it names.
  foundPlace = r.kind !== 'place' && r.id != null ? { id: r.id, kind: r.kind } : null;
  map.once('idle', () => { alignFound(); keepVisible(); });
  // A stop or a station search found shows its next departures, as one tapped does (leaves).
  tell({ title: esc(r.name), note: r.note, also: r.lead, routes: r.routes.map((x) => (x.mode === 'rail' ? { ...x, color: colorOf.get(x.route) ?? x.color ?? '#888888' } : x)),
    ...leaves({ station: r.kind === 'station' ? r : null, stop: r.kind === 'stop' ? r : null }) });
  focus();
}
// The search script and RTD's files it reads load when the box is first used, never at page load.
const finder = document.querySelector('#finder');
let searchControl = null;
finder?.addEventListener('focusin', () => import('../search/box.js').then(({ initSearch }) => {
  searchControl = initSearch({ root: finder, open: goTo, dismiss: () => goView?.dismissSearch(), onOpenChange: syncOverlays });
}), { once: true });

// --- The picture shown while the map loads (index.html, #poster) -----------------

// It goes once the map has drawn the same view. The page only shows a picture whose
// drawing fingerprint matches this build. A step the reader takes before then
// clears it at once: the map is moving away from the view it shows.
function reveal() {
  if (!poster?.isConnected || poster.classList.contains('gone')) return;
  poster.classList.add('gone');
  poster.setAttribute('aria-hidden', 'true');
  setTimeout(() => poster.remove(), 300);
}
for (const button of document.querySelectorAll('#steps button')) button.addEventListener('click', reveal);
// A pinch, drag or double tap reaches the map through the picture (index.html), and moves it.
map.on('movestart', (e) => { if (e.originalEvent) reveal(); });

// Install neighbouring layers after the opening view is drawn; their tiles
// wait for camera movement, except the district's local lettering fallback.
// The offline copy waits until first interaction or SETTLE_MS so it leaves
// the opening bandwidth to the map.
// Reveal the opening sheet as soon as it has drawn (#406): 'load' means the first render is
// done, and until the poster stayed over it until 'idle', which waited for addOtherSheets
// (every drawing's layers installed and placed), about 2 s on a phone even fully cached. The
// other drawings now install once the opening view is on screen, a frame later. "Ready" for
// the reader (and the load log) is that first drawn sheet, not idle: under 4x CPU throttling
// at phone scale the sheet was visible at ~1.1 s while idle held sheetsready to ~2.1 s (job
// 233), so ready is announced at load and only the settled-for-later work waits for idle.
map.once('load', () => {
  performance.mark('rtd:load');
  reveal();
  window.sheetsReady = true;
  window.dispatchEvent(new Event('sheetsready'));
  requestAnimationFrame(() => requestAnimationFrame(() => whenIdle(addOtherSheets)));
  // #1154: the tap-time words start with the first frame, not in idle time. While
  // the map streams its opening tiles, requestIdleCallback ran only at its 2 s
  // timeout, so a tap at 1 s still waited for pick/say to download and run
  // (measured input delay 51-114 ms). Loading them now gives a whole second of
  // margin before the first likely tap, and costs the opening two small fetches.
  loadPick().catch(() => {});
  loadSay().catch(() => {});
  // Language (installLanguage) and overlays history: start after the first sheet draws.
  loadLang().then(() => langCode.installLanguage()).catch(() => {});
  loadOverlays().then(() => {
    overlayHistory = overlaysCode.createOverlayHistory({
      snapshot: () => ({
        mode: mode !== 'network',
        key: keyOpen,
        search: document.querySelector('#finder .pop')?.hidden === false,
        card: !card.hidden,
      }),
      order: ['mode', 'key', 'search', 'card'],
      close: (name) => ({
        mode: () => setMode('network', { ask: false }),
        key: () => setKeyOpen(false, { focus: false }),
        search: () => searchControl?.close(),
        card: () => close({ focus: false }),
      })[name]?.(),
      history,
      location,
      onPop: ({ target, at }) => {
        if (target) return;
        suppressHash = at;
        remember();
      },
    });
  }).catch(() => {});
  // The rest can wait for idle: the Key panel and locate are used far less often,
  // and locate replays a tap that lands before it is ready.
  const idle = window.requestIdleCallback ? (fn) => requestIdleCallback(fn, { timeout: 2000 }) : (fn) => setTimeout(fn, 0);
  idle(() => { loadKey().catch(() => {}); loadKeySlot().catch(() => {}); loadLocate().catch(() => {}); });
});
map.once('idle', () => {
  performance.mark('rtd:idle');
  window.sheetsAll = true;
  // The old ready yardstick, kept under its own name in the load log so before/after stays
  // comparable now that sheetsready fires at the first drawn sheet (#406).
  window.sheetsIdleAt = performance.now();
  window.dispatchEvent(new Event('sheetsidle'));
  map._update();
  reveal();
  if (touched) readerHasIt();
  else setTimeout(readerHasIt, SETTLE_MS);
});

// --- Offline (sw.js) ------------------------------------------------------------------
// The worker is registered once the opening sheet is drawn and the files are saved once the map
// is idle (afterIdle), so it never slows the opening (DESIGN.md, "Quality floor"). On the first visit the files already fetched
// are handed to it to keep; from then on it sees every request itself.
//
// Every tile, the sheets' and the ground's, is fetched by the page itself (the "early" protocol,
// above), so the page's list of what it fetched holds them, and once the service worker has the
// page it sees them itself. What is kept is what was looked at: every sheet's tiles around each
// view the map visits, including the neighbouring drawings staged by the handoff.
const firstVisit = 'serviceWorker' in navigator && !navigator.serviceWorker.controller;
// The worker saved a newer build behind the scenes: offer it, never swap it under the reader.
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('message', (event) => {
    if (event.data?.type !== 'update' || document.getElementById('update')) return;
    const button = document.createElement('button');
    button.id = 'update';
    button.type = 'button';
    button.textContent = 'A newer map is ready. Reload';
    button.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:calc(env(safe-area-inset-bottom,0px) + 56px);z-index:20;padding:10px 16px;border-radius:999px;border:1px solid currentColor;background:Canvas;color:CanvasText;font:600 14px system-ui,sans-serif;box-shadow:0 2px 8px rgba(0,0,0,.25)';
    button.addEventListener('click', () => location.reload());
    document.body.append(button);
  });
}
// The worker is REGISTERED as soon as the opening sheet has drawn (#417), not once the reader has
// settled: registering fetches and saves nothing (the saving below waits for map idle), but a
// visit that ended before the 5 s settle left no worker, so its return visit was not answered
// from saved copies (job 268: worker 0, 1.4 s against 0.7 s for the first visit).
const registered = 'serviceWorker' in navigator
  ? new Promise((resolve) => {
    const go = () => {
      const start = () => resolve(navigator.serviceWorker.register(new URL('../../sw.js', import.meta.url), { scope: new URL('../../', import.meta.url).pathname }).catch(() => null));
      // After the drawing's own frames, in idle time, so it never takes the opening's.
      requestAnimationFrame(() => requestAnimationFrame(() => (window.requestIdleCallback ? requestIdleCallback(start, { timeout: 1500 }) : setTimeout(start, 200))));
    };
    if (window.sheetsReady) go(); else window.addEventListener('sheetsready', go, { once: true });
  })
  : null;
// Saving what the visit fetched starts once the map is idle (the opening's bandwidth is free),
// not after the reader settles: a visit that ended inside the settle wait saved nothing, so its
// return visit found no saved page (job 278: saved page only in the runs that stayed 8 s).
const afterIdle = (fn) => { if (window.sheetsAll) fn(); else window.addEventListener('sheetsidle', fn, { once: true }); };
if ('serviceWorker' in navigator) {
  afterIdle(async () => {
    try {
      if (!await registered) return;
      const reg = await navigator.serviceWorker.ready;
      let sent = 0;
      const hand = (more = []) => {
        const entries = performance.getEntriesByType('resource');
        const urls = [new URL('../../', import.meta.url).href, ...entries.slice(sent).map((e) => e.name), ...more];
        sent = entries.length;
        reg.active?.postMessage({ type: 'keep', urls });
      };
      // Search's scripts too, which the page fetches only when the box is used: so it works offline the first time.
      hand(firstVisit ? ['../../data/directory.json', '../search/box.js', '../search/find.js'].map((f) => new URL(f, import.meta.url).href) : []);
      // A return visit was served from saved copies; now that it has drawn, look for a newer build.
      if (navigator.serviceWorker.controller) reg.active?.postMessage({ type: 'revalidate' });
      // What came in between, until the worker sees requests itself.
      if (!navigator.serviceWorker.controller) {
        const more = () => hand();
        map.on('idle', more);
        navigator.serviceWorker.addEventListener('controllerchange', () => { map.off('idle', more); hand(); }, { once: true });
      }
    } catch { /* no offline copy: the page works as before */ }
  });
}

// --- The stop groups' letter squares on the map (style.js, GROUP) -------------------

// Drawn here, in the theme's colours, the first time the map asks for one: a letter's square on
// its street (with a rim of ground), or a lettered stop's square. At least twice the screen's
// pixels, so their edges stay crisp.
const ratio = Math.max(2, Math.ceil(window.devicePixelRatio || 1));
function groupImage(id) {
  const m = /^stopgroup-(street|stop)-(light|dark)-i(\d+)$/.exec(id);
  if (!m) return null;
  const c = PALETTES[m[2]];
  // A letter's own colour, by its row (style.js, GROUP_INK).
  const inks = GROUP_INK[m[2]];
  const ink = inks[Number(m[3]) % inks.length];
  const rim = m[1] === 'street' ? GROUP.streetRim : GROUP.stopRim;
  const w = (m[1] === 'street' ? GROUP.badge : GROUP.stopBadge) + 2 * rim;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = Math.round(w * ratio);
  // Drawn on the CPU: its pixels are read straight back, which from the GPU stalls the map's drawing.
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.scale(ratio, ratio);
  ctx.beginPath();
  ctx.roundRect(0, 0, w, w, GROUP.badgeCorner + rim);
  ctx.fillStyle = c.ground;
  ctx.fill();
  ctx.beginPath();
  ctx.roundRect(rim, rim, w - 2 * rim, w - 2 * rim, GROUP.badgeCorner);
  ctx.fillStyle = ink;
  ctx.fill();
  return { width: canvas.width, height: canvas.height, data: ctx.getImageData(0, 0, canvas.width, canvas.height).data };
}
// The marks repeated along the express and the airport buses (style.js): the express's shield, a slanted
// plate in its rose on a rim of ground, and the airport plane, seen from above with its nose along the
// line, in the airport indigo on a disc of ground.
function markImage(id) {
  const m = /^(express-shield|airport-plane)-(light|dark)$/.exec(id);
  if (!m) return null;
  const [, kind, theme] = m;
  const c = PALETTES[theme];
  const shield = EXPRESS_SHIELD;
  const [w, h] = kind === 'express-shield' ? [shield.w, shield.h] : [AIRPORT_PLANE, AIRPORT_PLANE];
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * ratio); canvas.height = Math.round(h * ratio);
  const ctx = canvas.getContext('2d', { willReadFrequently: true }); // read back at once (groupImage)
  ctx.scale(ratio, ratio);
  if (kind === 'express-shield') {
    const lozenge = (inset) => {
      ctx.beginPath(); ctx.moveTo(inset + 3, inset); ctx.lineTo(w - inset, inset); ctx.lineTo(w - inset - 3, h - inset); ctx.lineTo(inset, h - inset); ctx.closePath();
    };
    ctx.lineJoin = 'round';
    lozenge(0.5); ctx.fillStyle = c.ground; ctx.fill(); ctx.lineWidth = 1.4; ctx.strokeStyle = c.ground; ctx.stroke();
    lozenge(1.4); ctx.fillStyle = expressInk(theme, 2).c10; ctx.fill();
  } else {
    ctx.beginPath(); ctx.arc(w / 2, h / 2, w / 2, 0, 2 * Math.PI); ctx.fillStyle = c.ground; ctx.fill();
    ctx.translate(w / 2, h / 2); ctx.fillStyle = airportInk(theme, 2, colors).c10; ctx.fill(new Path2D(PLANE_PATH));
  }
  return { width: canvas.width, height: canvas.height, data: ctx.getImageData(0, 0, canvas.width, canvas.height).data };
}
// A line letter's disc on the whole district (style.js, letter-chip): a signed distance field, so
// the map inks it with the line's colour and rings it with ground as it does the circles. Its
// edge is at 192 of 255, and a pixel on screen is 32 steps of it (MapLibre's SDF_PX). The
// canvas carries a full halo's width of distance-field room around the edge (6 px of image
// at twice screen size, over 2.75 px on screen): a smaller canvas clips the halo to a
// blended one-pixel edge, so a cased chip's rim never reaches its casing colour.
function discImage(id) {
  const m = /^letter-(disc|square)-([\d.]+)$/.exec(id);
  if (!m) return null;
  const square = m[1] === 'square';
  const r = Number(m[2]) * 2;
  const side = Math.ceil(2 * r + 24);
  const data = new Uint8ClampedArray(side * side * 4);
  // Rounded square for commuter rail, circle otherwise. The square is set to the
  // circle's area (half-size r*sqrt(pi)/2) so the two shapes read as one size in a
  // row of chips; at the circle's radius its corners reached a quarter wider. The
  // antialias edge is the square's own half, not r, so the smaller square is what
  // is drawn (the rim follows the same alpha).
  const half = square ? r * Math.sqrt(Math.PI) / 2 : r;
  const edge = half;
  const corner = half * 0.38;
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
    const px = Math.abs(x + 0.5 - side / 2), py = Math.abs(y + 0.5 - side / 2);
    let d;
    if (!square) d = Math.hypot(px, py);
    else {
      const qx = px - (half - corner), qy = py - (half - corner);
      d = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) + (half - corner);
    }
    const i = (y * side + x) * 4;
    data.set([255, 255, 255, Math.max(0, Math.min(255, 192 + (edge - d) * 16))], i);
  }
  return { width: side, height: side, data };
}
// The arrow a far end's name points with (style.js, pointer): a shaft and an open head, pointing
// east, as a distance field the page inks and haloes. 12 px long, drawn at twice that.
function arrowImage(id) {
  if (id !== 'pointer-arrow') return null;
  const [len, head, half, pad] = [24, 9, 1.8, 6];
  const [w, h] = [len + 2 * pad, 2 * head + 2 * pad];
  const [x0, x1, y] = [pad, pad + len, h / 2];
  const segs = [[[x0, y], [x1, y]], [[x1, y], [x1 - head, y - head]], [[x1, y], [x1 - head, y + head]]];
  const toSeg = (px, py, [[ax, ay], [bx, by]]) => {
    const [dx, dy] = [bx - ax, by - ay];
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(ax + t * dx - px, ay + t * dy - py);
  };
  const data = new Uint8ClampedArray(w * h * 4);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const d = Math.min(...segs.map((sg) => toSeg(i + 0.5, j + 0.5, sg))) - half;
    data.set([255, 255, 255, Math.max(0, Math.min(255, 192 - d * 16))], (j * w + i) * 4);
  }
  return { width: w, height: h, data };
}
// A station bar's capsule is rasterized once, then scaled with the pitch.
function stationImage(id) {
  const match = /^(divider-)?station-bar-(\d+)-(\d+)$/.exec(id);
  if (!match) return null;
  const span = Number(match[2]);
  const radius = match[1] ? 1.2 : Number(match[3]) / 4;
  const width = Math.ceil(span + radius * 2 + 12);
  const height = Math.ceil(radius * 2 + 12);
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const dx = Math.max(0, Math.abs(x + 0.5 - width / 2) - span / 2);
    const d = Math.hypot(dx, y + 0.5 - height / 2);
    data.set([255, 255, 255, Math.max(0, Math.min(255, 192 + (radius - d) * 16))], (y * width + x) * 4);
  }
  return { width, height, data };
}

map.setMissingStyleImageResolver((id) => {
  const station = !map.hasImage(id) && stationImage(id);
  if (station) return map.addImage(id, station, { pixelRatio: 2, sdf: true });
  const arrow = !map.hasImage(id) && arrowImage(id);
  if (arrow) return map.addImage(id, arrow, { pixelRatio: 2, sdf: true });
  const disc = !map.hasImage(id) && discImage(id);
  if (disc) return map.addImage(id, disc, { pixelRatio: 2, sdf: true });
  const mark = !map.hasImage(id) && markImage(id);
  if (mark) return map.addImage(id, mark, { pixelRatio: ratio });
  const image = !map.hasImage(id) && groupImage(id);
  if (image) map.addImage(id, image, { pixelRatio: ratio });
});
window.sheetsMap = map;
window.sheetsZooms = { zooms: DRAWINGS.map((d) => d.zoom), ids: DRAWINGS.map((d) => d.id) };
