// Self-reported faults (issue #305, DESIGN.md "Fault reports"): the page
// notices a transit gap, a failed or slow tile, a JS error or a stall, and
// posts one small report per kind per page load to /faults. Nothing here
// draws, moves or hides anything; with ?faults=off (or faults=off in the
// address) it is never installed and the map is exactly as it was.

export const MAX_PER_LOAD = 3;
export const SLOW_TILE_MS = 3000;
export const STALL_MS = 5000;

export const browserFamily = (ua = '') =>
  /Edg\//.test(ua) ? 'edge' : /OPR\/|Opera/.test(ua) ? 'opera' :
  /SamsungBrowser/.test(ua) ? 'samsung' : /CriOS|Chrome\//.test(ua) ? 'chrome' :
  /FxiOS|Firefox\//.test(ua) ? 'firefox' : /Safari\//.test(ua) ? 'safari' : 'other';

/** The pre-load switch scripted checks set (`qa/lib/faults.mjs`). A flag, not
 * the address: a check's query string also selects what it is measuring. */
export const OFF_FLAG = '__rtdFaultsOff';

export const faultsOff = (
  search = typeof location !== 'undefined' ? location.search : '',
  flagged = typeof window !== 'undefined' ? window[OFF_FLAG] === true : false,
) => flagged || new URLSearchParams(search).get('faults') === 'off';

/** Issue #304's rule, verbatim: the base map is drawn but no transit is.
 * Callers pass this frame's counts (base = ground/streets/labels drawn). */
export const isTransitGap = ({ base, rail, bus }) => base > 0 && rail + bus === 0;

/** A reporter: dedupes by kind, caps reports per page load, and builds the
 * payload from `context()` plus the fields in DESIGN.md. `send` is injected
 * so tests can prove a report without a network. */
export function createReporter({ send, context, max = MAX_PER_LOAD }) {
  const sent = new Set();
  return {
    sent,
    report(kind, extra = {}) {
      if (sent.has(kind) || sent.size >= max) return null;
      sent.add(kind);
      const c = context();
      const payload = {
        kind,
        zoom: Math.round(c.zoom * 100) / 100,
        centre: [Math.round(c.centre[0] * 1000) / 1000, Math.round(c.centre[1] * 1000) / 1000],
        drawing: String(c.drawing ?? 'unknown'),
        tiles: { loaded: c.tilesLoaded | 0, pending: c.tilesPending | 0 },
        theme: c.theme,
        viewport: [c.viewport[0] | 0, c.viewport[1] | 0],
        browser: browserFamily(c.ua),
        commit: c.commit ?? null,
        detail: extra.detail ?? null,
        ms: extra.ms != null ? Math.round(extra.ms) : null,
      };
      try { Promise.resolve(send(payload)).catch(() => {}); } catch { /* reporting never breaks the page */ }
      return payload;
    },
  };
}

/** What a fetch is for, from its address: a map tile, one of the map's data
 * files, or something else. The fault kind follows it, so an alert names the
 * file that failed instead of calling every failure a tile. */
export const requestKind = (url) => {
  let path = String(url);
  try { path = new URL(path, 'https://map.invalid/').pathname; } catch { /* keep the text */ }
  if (/\.pmtiles$/i.test(path) || /(^|\/)tiles\//i.test(path)) return 'tile';
  if (/(^|\/)data\//i.test(path) || /(^|\/)deploy-manifest\.json$/i.test(path)) return 'data';
  return 'other';
};

/** The last parts of a fetch's path, without query or hash: what a report names. */
const fileOf = (url) => {
  try { return new URL(String(url), 'https://map.invalid/').pathname.split('/').filter(Boolean).slice(-3).join('/'); }
  catch { return String(url).split('/').slice(-3).join('/'); }
};

/** Watch fetch for tile and data requests: a failure or >SLOW_TILE_MS is a
 * report. Observes only; the original promise is returned untouched. */
export function watchTiles(reporter, { fetchImpl, now = () => performance.now(), slowMs = SLOW_TILE_MS } = {}) {
  const base = fetchImpl ?? globalThis.fetch.bind(globalThis);
  const wrapped = (input, options) => {
    const url = String(input instanceof Request ? input.url : input);
    const start = now();
    const done = (failed, status) => {
      const ms = now() - start;
      if (failed) reporter.report(requestKind(url) === 'data' ? 'data-failed' : 'tile-failed', { detail: fileOf(url), ms });
      else if (ms > slowMs) reporter.report('tile-slow', { detail: fileOf(url), ms });
    };
    let p;
    try { p = base(input, options); } catch (e) { done(true); throw e; }
    Promise.resolve(p).then(
      (res) => done(!res || res.ok === false),
      (e) => { if (e?.name !== 'AbortError') done(true); }, // a tile MapLibre cancels mid-zoom is not a failure
    );
    return p;
  };
  return wrapped;
}

/** JS errors and unhandled rejections, reported by kind only (message text
 * can carry addresses; only the error name is sent). */
export function watchErrors(reporter, target = globalThis) {
  const onError = (e) => reporter.report('js-error', { detail: String(e?.error?.name ?? e?.name ?? 'error').slice(0, 60) });
  const onRejection = (e) => reporter.report('js-error', { detail: String(e?.reason?.name ?? 'rejection').slice(0, 60) });
  target.addEventListener?.('error', onError);
  target.addEventListener?.('unhandledrejection', onRejection);
  return () => { target.removeEventListener?.('error', onError); target.removeEventListener?.('unhandledrejection', onRejection); };
}

const tileCounts = (map) => {
  let loaded = 0, pending = 0;
  for (const m of Object.values(map.style?.tileManagers ?? {})) {
    loaded += m.getIds?.().length ?? 0;
    pending += m._inProgressIds?.length ?? m.getTileIds?.().length ?? 0;
  }
  return { loaded, pending };
};

const isFalseFilter = (filter) =>
  Array.isArray(filter) && filter.length === 2 && filter[0] === 'boolean' && filter[1] === false;

/** Wire the reporter to a MapLibre map: a transit gap sustained over 3
 * moving render frames (#304 samples renders during a gesture), and a stall
 * when the camera moved but no frame arrived for STALL_MS. The counts are
 * the same layer families the #304 test counts. */
export function watchMap(map, reporter, { now = () => performance.now(), stallMs = STALL_MS, setIntervalImpl = setInterval, clearIntervalImpl = clearInterval } = {}) {
  let cached = null;
  const invalidate = () => { cached = null; };
  map.on?.('style.load', invalidate);

  // MapLibre keeps the live layer gates/filters and per-tile buckets on the
  // style. Reading those instead of serializing the whole style and building
  // every rendered feature keeps a moving render frame cheap (#977). Layer
  // lists change only when the style or its layer set changes; the live layer
  // objects and buckets are read on every frame. styledata fires during a move
  // (for paint/filter updates), but layer list changes are caught by the cache
  // key below, so they do not rebuild the lists on moving frames.
  const layerCache = () => {
    const style = map.style;
    if (style?._layers && style.tileManagers) {
      const order = style._order?.length ?? Object.keys(style._layers).length;
      if (cached?.style === style && cached.layers === style._layers && cached.order === order) return cached;
      const families = { base: [], rail: [], bus: [] };
      for (const id in style._layers) {
        const layer = style._layers[id];
        if (!layer) continue;
        if (layer.type === 'line' && id.startsWith('rail-')) families.rail.push(layer);
        else if (layer.type === 'line' && id.startsWith('bus-')) families.bus.push(layer);
        else if ((layer.source === 'ground' && !/-[\d.]+$/.test(id)) ||
          (layer.type === 'line' && id.startsWith('roads-')) ||
          (layer.type === 'symbol' && layer._unevaluatedLayout?.hasValue?.('text-field') && !id.startsWith('keep-'))) families.base.push(layer);
      }
      cached = { style, layers: style._layers, order, families };
      return cached;
    }
    if (cached?.public) return cached;
    const layers = map.getStyle?.().layers ?? [];
    const ids = (pred) => layers.filter(pred).map(({ id }) => id).filter((id) => map.getLayer?.(id));
    // Every drawing's ground is its own source (`ground-<id>`; main.js copies
    // the base source per drawing), so match the family, not the bare name.
    const families = {
      rail: ids(({ id, type }) => type === 'line' && id.startsWith('rail-')),
      bus: ids(({ id, type }) => type === 'line' && id.startsWith('bus-')),
      base: ids(({ id, source, type, layout }) =>
        (typeof source === 'string' && source.startsWith('ground')) ||
        (type === 'line' && id.startsWith('roads-')) ||
        (type === 'symbol' && layout?.['text-field'] && !id.startsWith('keep-'))),
    };
    cached = { public: true, families };
    return cached;
  };

  const counts = () => {
    const cache = layerCache();
    if (!cache.style) {
      const q = (list) => { try { return list.length ? map.queryRenderedFeatures({ layers: list }).length : 0; } catch { return 0; } };
      return { base: q(cache.families.base), rail: q(cache.families.rail), bus: q(cache.families.bus) };
    }
    const style = cache.style;
    const z = map.getZoom?.() ?? style.z ?? 0;
    const out = { base: 0, rail: 0, bus: 0 };
    const tilesBySource = Object.create(null);
    const tilesFor = (source) => {
      if (source in tilesBySource) return tilesBySource[source];
      const manager = style.tileManagers[source];
      if (!manager) return (tilesBySource[source] = []);
      const ids = manager.getRenderableIds?.(false) ?? manager.getIds?.() ?? [];
      const tiles = [];
      for (const id of ids) {
        const tile = manager.getTileByID?.(id);
        if (tile) tiles.push(tile);
      }
      return (tilesBySource[source] = tiles);
    };
    for (const family of ['base', 'rail', 'bus']) {
      for (const layer of cache.families[family]) {
        if (!((layer.minzoom ?? 0) <= z && z < (layer.maxzoom ?? 24))) continue;
        if (layer.visibility === 'none' || isFalseFilter(layer.filter)) continue;
        let drawn = false;
        for (const tile of tilesFor(layer.source)) {
          const bucket = tile.buckets?.[layer.id];
          if (bucket && !(bucket.isEmpty && bucket.isEmpty())) { drawn = true; break; }
        }
        if (drawn) { out[family] = 1; break; }
      }
    }
    return out;
  };
  // Warm the layer lists and JIT at rest so the first moving frame only reads
  // live gates, filters and buckets.
  map.on?.('idle', () => { if (!(map.isMoving ? map.isMoving() : map.moving?.())) counts(); });
  let lastFrame = now();
  let movedAt = 0;
  let gapFrames = 0;
  map.on('render', () => {
    lastFrame = now();
    if (!(map.isMoving ? map.isMoving() : map.moving?.())) { gapFrames = 0; return; }
    // One empty frame can be a tile landing mid-pinch; the #304 fault is
    // transit staying gone across frames while the camera moves.
    gapFrames = isTransitGap(counts()) ? gapFrames + 1 : 0;
    if (gapFrames >= 3) reporter.report('transit-gap');
  });
  map.on('movestart', () => { movedAt = now(); lastFrame = now(); });
  const timer = setIntervalImpl(() => {
    if (movedAt && now() - movedAt < 30_000 && now() - lastFrame > stallMs) {
      reporter.report('stall', { ms: now() - lastFrame });
      movedAt = 0;
    }
  }, 1000);
  timer?.unref?.();
  return () => clearIntervalImpl(timer);
}

export const tileCountsOf = tileCounts;