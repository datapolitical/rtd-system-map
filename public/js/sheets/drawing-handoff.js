// Stage the incoming drawing in MapLibre's own tile managers. The worker can
// prepare its lines and labels early. The renderer and symbol placement use
// one drawing at a time, even when the camera has crossed its nominal band.
import { DRAWINGS, LETTER_FADE, drawingAt, fadesAtEdge } from './style.js';

export const drawingId = ({ metadata }) => metadata?.['rtd:drawing'];
// A layer's id without its drawing suffix: `hall-label-2.5` is the hall-label of drawing 2.5.
const baseId = (id) => id.slice(0, id.lastIndexOf('-'));

// Shared layers can sit at a different anchor in the opening-only style (landmarks go
// before its first symbol). Restore the full style's relative order as drawings arrive:
// an old anchor left in place can otherwise put a drawing's lines over its own names.
// One layer of the install: add it before `before`, or move an existing one below it.
// Returns the anchor the next layer installs before (unchanged when this layer is skipped).
function installOne(map, spec, before) {
  if (!map.getLayer(spec.id)) {
    // A part's owner may not have installed its source yet (#416). A missing layer
    // must never anchor the next insertion: MapLibre would drop that layer too.
    if (spec.source && !map.getSource(spec.source)) return before;
    map.style.addLayer(spec, before, { validate: false });
  } else if (before) {
    const order = map.getLayersOrder();
    if (order.indexOf(spec.id) > order.indexOf(before)) map.style.moveLayer(spec.id, before);
  }
  return map.getLayer(spec.id) ? spec.id : before;
}

export function installDrawingLayers(map, specs) {
  let before;
  for (let i = specs.length - 1; i >= 0; i--) before = installOne(map, specs[i], before);
}

// One layer of the sliced install, in style order (bottom to top): add it below the
// nearest layer after it that is already installed, or move an existing one there.
function installBelow(map, specs, i) {
  const spec = specs[i];
  let before;
  for (let j = i + 1; j < specs.length; j++) if (map.getLayer(specs[j].id)) { before = specs[j].id; break; }
  if (!map.getLayer(spec.id)) {
    // A part's owner may not have installed its source yet (#416). A missing layer
    // must never anchor the next insertion: MapLibre would drop that layer too.
    if (spec.source && !map.getSource(spec.source)) return;
    map.style.addLayer(spec, before, { validate: false });
  } else if (before) {
    const order = map.getLayersOrder();
    if (order.indexOf(spec.id) > order.indexOf(before)) map.style.moveLayer(spec.id, before);
  }
}

/**
 * The same install, in slices, so adding the other drawings is never one long task that
 * holds the reader's taps (#970: a tap just after load answered 1.2-3 s late on a phone,
 * behind a single ~500 ms task at 4x CPU). Each slice runs for about `budget` ms and then
 * yields; `afterSlice` runs after each one (the caller attaches the layers that exist, so
 * a new layer is gated before the next slice). Resolves when every layer is installed.
 * It installs in style order, bottom to top, not backwards: the wide whole-district
 * drawing sits at the bottom, so it is in from the first slices and a pinch in the
 * middle of the install always has the fallback cover #996 keeps on screen (installing
 * backwards put it in last, and a pinch then had no drawing to fall back on).
 * `now`/`schedule` are for the test: the page uses the clock and setTimeout, which still
 * runs in a hidden tab, unlike requestAnimationFrame.
 */
export function installDrawingLayersSoon(map, specs, { budget = 10, afterSlice = null, now = () => performance.now(), schedule = (fn) => setTimeout(fn, 0) } = {}) {
  return new Promise((resolve) => {
    let i = 0;
    const slice = () => {
      // Never add layers while the camera moves: MapLibre is placing symbols in
      // those frames, and a style changed under a render can throw inside its
      // symbol draw (seen as `updateData`/`length` TypeErrors in the pinch check).
      // The cover drawing is in first (style order), so a pinch has something to
      // draw while the rest waits for moveend.
      if (map.isMoving?.()) { map.once('moveend', () => schedule(slice)); return; }
      const start = now();
      while (i < specs.length) {
        installBelow(map, specs, i);
        i++;
        if (now() - start >= budget) break;
      }
      afterSlice?.();
      if (i < specs.length) schedule(slice);
      else resolve();
    };
    schedule(slice);
  });
}

function warm(needed, target, active, moving, targetReady) {
  const index = DRAWINGS.indexOf(target);
  // Only the band and the one above it: a drawing warmed at its own zoom from a
  // wide camera covers a huge area, and those requests clog the queue for the
  // drawing the camera is about to reach. The handoff keeps the outgoing drawing
  // drawn until the incoming one is ready, so a reversal re-warms as it arrives.
  needed.add(target);
  // The step above is only staged once the band itself is on screen (or is
  // the drawing shown): before that it competes with it, and on a phone
  // network the archive it starts can hold the link past the whole zoom
  // (#1067: ground-mid, 6.1 MB, began just before the switch and ignored the
  // later abort). A fast link covers the band at once and stages it as before.
  const next = DRAWINGS[index + 1];
  if (next && (targetReady || target === active)) needed.add(next);
  const previous = DRAWINGS[index - 1];
  if (!moving && previous) needed.add(previous);
  // Keep coarse cover through every move, not only a jump of more than one band:
  // the drawing the camera lands on can take a while over a slow link, and if the
  // active drawing loses its tiles meanwhile no frame may be left without transit.
  // The whole-district drawing is already in memory from the opening and costs a
  // handful of overview tiles, so it is the guaranteed fallback. A multi-band jump
  // (a pinch) also keeps the first local drawing, which letters the local names.
  const activeIndex = DRAWINGS.indexOf(active);
  if (Math.abs(index - activeIndex) >= 2) needed.add(DRAWINGS[1]);
}

// Start before the boundary, while limiting how much closer detail a wide view requests.
const canCover = (drawing, zoom) => drawing.whole || zoom >= drawing.zoom - 1.75;

function coversViewport(manager, requireUsed = true) {
  if (!manager || (requireUsed && !manager.used)) return false;
  // MapLibre can hold tiles for symbol fade after they leave the viewport.
  const tiles = manager.getIds().map((id) => manager.getTileByID(id)).filter((tile) => !tile.holdingForSymbolFade());
  return tiles.length > 0 && tiles.every((tile) => tile.hasData());
}

// The crossfade at a drawing edge runs only while the camera zooms. When it stops
// (moveend) the map settles on the active drawing's labels over this short fade:
// both drawings' copies were held at partial opacity inside the band, and their
// baked places differ slightly, so left mixed they read as ghosted text (#922,
// #923). A native paint transition fades them to one drawing without a pop and
// without re-placing symbols every frame.
export const SETTLE_MS = 180;
// The neighbour's opacity reaches 0 at SETTLE_MS; hide its layers a couple of
// frames later, once they are already transparent and the gate change cannot pop.
const SETTLE_HIDE_MS = SETTLE_MS + 50;
const FADE_PAINT = ['text-opacity', 'icon-opacity'];

export function drawingHandoff(map, initial, { canWarm, routesVisible, isComplete = () => true, now = () => performance.now() }) {
  let active = initial;
  let layers = new Map();
  let hidden = new Set();
  // A layer's own first zoom inside its band (`rtd:from` in its metadata, style.js), by layer
  // base so a neighbour's crossfade of the same label is held back too: the band's drawing is
  // shown from its zoom, but a layer may join it later, as a bus hall's name does at 13 on the
  // zoom-12 drawing (#578).
  const from = new Map();
  // The last camera zoom _updateSources saw. attachLayers re-gates with show(active) and no
  // zoom; without this it would hide a neighbour's fading layers again after the window had
  // unhidden them, and a map left idle inside the window (a deep link at z10.75) never
  // gets another _updateSources to undo it (dump2: name-1.5 back at minzoom 24, idle).
  let lastZoom = null;
  let debugState = {};
  // Gate changes wait for the frame boundary (#992). Changing a symbol layer's
  // minzoom/maxzoom inside style._updateSources makes it visible after
  // MapLibre has already decided placement and upload for the frame: a bucket
  // that was empty at upload() then draws with no dynamic layout buffer
  // ("Cannot read properties of undefined (reading 'updateData')"). show()
  // records the wanted gate here; flushGates() writes it between frames.
  let pendingGates = new Map();
  let inFrame = false;
  // The crossfade expressions each fading layer was built with, so the rest state
  // can replace them with a plain opacity and movement can put them back.
  let fadePaint = new Map();
  // At rest only one drawing's labels are visible: `restFor` is that drawing's id
  // (while settling and once settled), or null when the camera is zooming.
  let restFor = null;
  let restSettled = false;
  let settleTimer = null;
  // True from a move's end until the map is idle again. The drawing the pinch
  // landed on can still be loading (its tiles were only requested at the end),
  // so the fallback cover stays requested through this window too, not only
  // while the camera moves.
  let resting = false;
  // Whether the active drawing could draw on the last update. If it could not
  // (its tiles were dropped, or an errored tile never arrives) the wide
  // fallback is kept requested even at rest, so the map cannot stay empty.
  let activeCovered = true;
  // Where a programmatic zoom (easeTo/flyTo) will land, while it runs (#1067).
  // Fetching that drawing from the start, instead of every band the camera
  // passes through, spends a phone network's bytes on the view the rider ends
  // on. Null for a gesture (a pinch has no announced end); then bands are
  // warmed as before. Cleared at moveend and when the rider reverses.
  let landingZoom = null;
  let landingMax = null;
  // How long the band under the camera has been waiting without arriving. A
  // fast link covers it in a frame or two and keeps the band-by-band handoff;
  // when it does not, the link is the limit and the landing gets the bytes.
  let targetSince = null;
  let seenTarget = null;
  const SLOW_BAND_MS = 600;

  function cancelSettle() {
    if (settleTimer !== null) { clearTimeout(settleTimer); settleTimer = null; }
  }

  // Put the zoom crossfade back when the camera starts zooming.
  function fadeAgain() {
    cancelSettle();
    restFor = null;
    restSettled = false;
    debugState = { ...debugState, rest: null, settling: null };
    for (const [layer, values] of fadePaint) {
      for (const [prop, original] of Object.entries(values)) {
        if (JSON.stringify(map.getPaintProperty?.(layer.id, prop)) === JSON.stringify(original)) continue;
        map.setPaintProperty(layer.id, prop, original);
      }
    }
  }

  // Settle the labels of every fading layer on one drawing: the active drawing's
  // at full opacity, the others at zero. With the per-layer opacity transitions
  // (below) MapLibre fades between the mixed crossfade and this state; no label
  // disappears in a single frame. The neighbour stays in its fade-window gate
  // until the fade has finished, then show() hides it.
  function settleOn(drawing) {
    if (restFor === drawing.id && (restSettled || settleTimer !== null)) return;
    cancelSettle();
    for (const [id, group] of layers) {
      for (const layer of group) {
        const values = fadePaint.get(layer);
        if (!values) continue;
        const value = id === drawing.id ? 1 : 0;
        for (const prop of Object.keys(values)) {
          if (map.getPaintProperty?.(layer.id, prop) === value) continue;
          map.setPaintProperty(layer.id, prop, value);
        }
      }
    }
    restFor = drawing.id;
    restSettled = false;
    debugState = { ...debugState, rest: null, settling: drawing.id };
    settleTimer = setTimeout(() => {
      settleTimer = null;
      if (restFor !== drawing.id) return;
      restSettled = true;
      debugState = { ...debugState, rest: drawing.id, settling: null };
      show(drawing, lastZoom);
    }, SETTLE_HIDE_MS);
    settleTimer?.unref?.();
  }

  // Write the gates show() asked for, between frames. Placement is asked to run
  // again so a newly shown layer's bucket is built and uploaded before it is
  // drawn: layer gates are not part of placement's own change detection.
  function flushGates() {
    if (!pendingGates.size) return;
    const batch = pendingGates;
    pendingGates = new Map();
    for (const [layer, { minzoom, maxzoom }] of batch) {
      if (layer.minzoom !== minzoom) layer.minzoom = minzoom;
      if (layer.maxzoom !== maxzoom) layer.maxzoom = maxzoom;
    }
    map.style?.triggerSymbolPlacement?.();
    map.triggerRepaint?.();
  }

  // A neighbouring drawing's fading layers (#331) show only inside the ±LETTER_FADE window
  // around the edge the two drawings share, gated to that window so MapLibre hides them
  // outside it without another show(). (The live layers' own gates are all 0/24 — mapStyle
  // widens them so the worker prepares buckets either side of this gate — so the window is
  // computed from the drawings, not captured from the layers.)
  // The gates show() computes depend only on the drawing, whether the labels
  // have settled, and which of its two edges the zoom is inside the fade
  // window of. During a pinch it runs on every moving frame, but that state
  // changes a handful of times in the whole gesture: skip the O(layers) walk
  // when nothing it reads has changed.
  let shownKey = null;
  let attached = 0;
  function show(drawing, zoom = lastZoom) {
    const index = DRAWINGS.indexOf(drawing);
    const windows = DRAWINGS.map((d, i) => Math.abs(i - index) === 1 && zoom !== null && zoom >= d.zoom - LETTER_FADE && zoom < d.zoom + LETTER_FADE ? 1 : 0);
    const key = `${drawing.id}|${restFor}|${restSettled}|${attached}|${windows.join('')}`;
    if (key === shownKey) { if (!inFrame) flushGates(); return; }
    shownKey = key;
    active = drawing;
    hidden = new Set();
    for (const [id, group] of layers) {
      const other = DRAWINGS.findIndex((d) => d.id === id);
      const visible = id === active.id;
      const boundary = Math.abs(other - index) === 1 ? DRAWINGS[Math.max(other, index)].zoom : null;
      for (const layer of group) {
        const fading = !visible && !restSettled && boundary !== null && zoom !== null && fadesAtEdge(layer.id)
          && zoom >= boundary - LETTER_FADE && zoom < boundary + LETTER_FADE;
        // A layer's own first zoom also holds back a neighbour's crossfade of it (#578): the
        // hall name must not fade in from 12.5 just because the drawing above is fading.
        const first = from.get(baseId(layer.id)) ?? 0;
        // show() runs from _updateSources on every frame of a move, but the gates it
        // computes change only when the drawing does (the fade window is a fixed span
        // around an edge). It records the change instead of writing it mid-frame (#992);
        // flushGates() writes it after the frame, and only what differs, so an
        // idempotent show() leaves the style settled.
        const gate = (minzoom, maxzoom) => {
          if (layer.minzoom === minzoom && layer.maxzoom === maxzoom) { pendingGates.delete(layer); return; }
          const waiting = pendingGates.get(layer);
          if (waiting && waiting.minzoom === minzoom && waiting.maxzoom === maxzoom) return;
          pendingGates.set(layer, { minzoom, maxzoom });
        };
        if (visible) gate(first, 24);
        else if (fading && Math.max(boundary - LETTER_FADE, first) < boundary + LETTER_FADE) {
          gate(Math.max(boundary - LETTER_FADE, first), boundary + LETTER_FADE);
        }
        else { gate(24, 24); hidden.add(layer.id); }
      }
    }
    // Called outside a frame (style load, a settle timer), writing now is safe.
    if (!inFrame) flushGates();
  }

  function attachLayers(specs) {
    attached++;
    for (const spec of specs) {
      const drawing = drawingId(spec);
      if (drawing === undefined) continue;
      const layer = map.getLayer(spec.id);
      if (!layer) continue;
      const first = Number(spec.metadata?.['rtd:from']);
      if (Number.isFinite(first) && first > 0) from.set(baseId(spec.id), first);
      if (!layers.has(drawing)) layers.set(drawing, []);
      const group = layers.get(drawing);
      if (group.includes(layer)) continue;
      // Only the live layer's gate changes. Keep the worker's wide range
      // when MapLibre serializes layers again (for example, on a route pick).
      const serialize = layer.serialize.bind(layer);
      layer.serialize = () => ({ ...serialize(), minzoom: 0 });
      if (fadesAtEdge(layer.id)) {
        const values = {};
        for (const prop of FADE_PAINT) {
          const original = map.getPaintProperty?.(layer.id, prop);
          if (original === undefined) continue;
          values[prop] = original;
          map.setPaintProperty(layer.id, `${prop}-transition`, { duration: SETTLE_MS, delay: 0 });
        }
        fadePaint.set(layer, values);
      }
      group.push(layer);
    }
    show(active);
  }

  map.on('moveend', () => {
    resting = true;
    landingZoom = null;
    targetSince = null;
    if (!map.isMoving()) settleOn(active);
  });
  // A programmatic zoom announces its end zoom when it starts. Recording it is
  // all this needs from the camera; the drawing is chosen in updateFrame.
  for (const method of ['easeTo', 'flyTo']) {
    const original = map[method]?.bind(map);
    if (!original) continue;
    map[method] = (options, ...rest) => {
      if (options && typeof options.zoom === 'number') { landingZoom = options.zoom; landingMax = lastZoom; }
      return original(options, ...rest);
    };
  }
  map.on('idle', () => { resting = false; });
  // The gates show() recorded during a frame are written once it has been drawn,
  // so the next frame places and uploads the newly shown layers first (#992).
  // A microtask, not the render event itself: every render listener (the zoom
  // sweep measures ink there) must see the frame that was actually drawn.
  map.on('render', () => { queueMicrotask(flushGates); });

  map.on('style.load', () => {
    const style = map.style;
    cancelSettle();
    restFor = null;
    restSettled = false;
    fadePaint = new Map();
    pendingGates = new Map();
    const updateSources = style._updateSources.bind(style);
    const managers = style.tileManagers;
    // The camera a drawing will be shown with: the live view at the drawing's own
    // zoom. Staging with the live (wider) camera asks for every tile the wide view
    // could reach at that zoom; the set then shrinks every frame, cancelling and
    // restarting requests, so the drawing is still loading when its band arrives.
    const staged = new Map();
    const cameraFor = (drawing) => {
      const view = map._camera?._viewAsDrawn?.();
      if (!view) return null;
      // The staged camera's zoom is the drawing's, so the live zoom is not part of the key.
      const key = [view.center.lng, view.center.lat, view.bearingInRadians, view.pitchInRadians, view.rollInRadians, view.width, view.height].join(',');
      const hit = staged.get(drawing.id);
      if (hit?.key === key) return hit.camera;
      const camera = map._camera._projectState({ ...view, zoom: Math.floor(drawing.zoom) });
      staged.set(drawing.id, { key, camera });
      return camera;
    };
    for (const drawing of DRAWINGS) {
      for (const set of ['ground', 'sheet', 'routes']) {
        const manager = managers[`${set}-${drawing.id}`];
        const update = manager.update.bind(manager);
        manager.update = (camera, ...args) => {
          if (!manager.used) return update(camera, ...args);
          // Select tiles from the view this drawing will be shown at: the same
          // center, bearing and pitch at the drawing's own zoom. The live camera
          // is kept for coverage and rendering.
          update(cameraFor(drawing) ?? camera, ...args);
          manager.projectedCamera = camera;
        };
      }
    }
    layers = new Map();
    attachLayers(map.getStyle().layers);
    // Buckets for staged layers coexist in the feature index. Apply the same
    // gate for hit testing that the renderer applies when drawing them.
    const query = style.queryRenderedFeatures.bind(style);
    style.queryRenderedFeatures = (geometry, options, ...args) => {
      const requested = options?.layers ?? map.getLayersOrder();
      // A caller can name a staged layer before it attaches, or a layer a sheet
      // swap has just removed; MapLibre throws on either. Drop missing layers
      // here, at query time, alongside the hidden staged ones above.
      const visible = [...requested].filter((id) => !hidden.has(id) && (!map.getLayer || map.getLayer(id)));
      return query(geometry, { ...options, layers: visible }, ...args);
    };
    // MapLibre sets manager.used from visible layers before this call. Add
    // the staged sources before tile selection, then choose the drawing
    // before the same frame's symbol placement and paint.
    const updateFrame = (camera, coordinates) => {
      const previousZoom = lastZoom;
      lastZoom = camera.zoom;
      // Only a zoom move turns the crossfade back on. A pan keeps the settled
      // drawing's labels; the fade window is where names and chips change between
      // drawings, and those two drawings' copies overlap at different places.
      const zoomed = previousZoom === null || camera.zoom !== previousZoom;
      if (zoomed && map.isMoving() && (restFor !== null || restSettled)) fadeAgain();
      const target = drawingAt(camera.zoom);
      const routes = routesVisible();
      // A drawing can paint only when every one of its layers is installed: the
      // other drawings install in slices, and turning one on before its lines
      // exist leaves the map empty for the whole move (#1064: at z11.5 the
      // active drawing had its tiles but only two of its layers, and the pinch
      // stayed blank to z16). `isComplete` says whether a drawing's last layer
      // is in the style; the opening drawings are complete from the start.
      const covered = ({ id }) => layers.has(id) && isComplete({ id }) && coversViewport(managers[`ground-${id}`]) &&
        coversViewport(managers[`sheet-${id}`]) && (!routes || coversViewport(managers[`routes-${id}`]));
      // Whether a drawing's tiles are all in, without asking whether it is used
      // this frame: warm() runs before this frame's `used` flags are set.
      const hasTiles = ({ id }) => layers.has(id) && coversViewport(managers[`ground-${id}`], false) &&
        coversViewport(managers[`sheet-${id}`], false) && (!routes || coversViewport(managers[`routes-${id}`], false));
      const clock = now();
      if (target !== seenTarget) { seenTarget = target; targetSince = clock; }
      if (landingZoom !== null && camera.zoom < landingZoom) {
        landingMax = Math.max(landingMax ?? camera.zoom, camera.zoom);
        // Zooming back out is a change of mind: stop fetching the old landing.
        if (landingMax - camera.zoom > 0.75) landingZoom = null;
      }
      const landing = landingZoom !== null && camera.zoom < landingZoom - 0.05 ? drawingAt(landingZoom) : null;
      // The landing is ahead and the band under the camera has not arrived
      // (it has been waiting, or the camera is already more than a band past
      // the drawing on screen): the bands between are only passed through, so
      // do not spend the link on them. A fast link covers each band at once
      // and never gets here.
      const waiting = targetSince === null ? 0 : clock - targetSince;
      const deep = landing !== null && landing.zoom > target.zoom && !covered(target)
        && (waiting >= SLOW_BAND_MS || camera.zoom - active.zoom >= 1.5);
      const needed = new Set(deep ? [active, landing] : [active, target]);
      // The wide fallback stays requested while the camera moves, until the
      // map is idle after it, and whenever the active drawing cannot draw:
      // the landing drawing's tiles can still be arriving.
      if (map.isMoving() || resting || !activeCovered) needed.add(DRAWINGS[0]);
      // Inside a drawing edge's fade window (#331) the neighbouring drawing's fading layers
      // show beside the active drawing's, so its tiles must load too, on both sides of the edge.
      // Only the edge the active drawing shares with its neighbour fades: its
      // layers are the ones on screen. A boundary elsewhere on the camera's way
      // (a band being passed through) must not pull in more archives (#1067).
      const activeIndex = DRAWINGS.indexOf(active);
      const edgeDrawings = [];
      for (const i of [activeIndex - 1, activeIndex + 1]) {
        const d = DRAWINGS[i];
        if (d && Math.abs(camera.zoom - DRAWINGS[Math.max(i, activeIndex)].zoom) < LETTER_FADE) edgeDrawings.push(d);
      }
      const atEdge = !deep && edgeDrawings.length > 0;
      if (atEdge) {
        for (const d of edgeDrawings) {
          needed.add(d);
          const prev = DRAWINGS[DRAWINGS.indexOf(d) - 1];
          if (prev) needed.add(prev);
        }
      }
      // The district's names can leave the viewport on a fast cold zoom.
      // Its first local drawing is required fallback coverage, not speculation.
      if (active.whole) needed.add(DRAWINGS[1]);
      // Installing hidden layers after load must not download future views.
      // Keep pre-boundary preparation and fallback coverage during a move/handoff.
      const moving = map.isMoving() || active !== target;
      if (!deep && canWarm() && moving) warm(needed, target, active, moving, hasTiles(target));
      for (const drawing of DRAWINGS) {
        const { id } = drawing;
        // The drawing on screen is painted whatever the camera's zoom (a handoff
        // can leave it far above its band until a covered drawing replaces it),
        // so its tiles must stay prepared: an unused manager skips tile.upload
        // while its layers still draw, and a new bucket then draws unuploaded
        // ("Cannot read properties of undefined (reading 'length')", #1079).
        const used = needed.has(drawing) && layers.has(id) && (drawing === active || canCover(drawing, camera.zoom) || drawing === landing);
        managers[`ground-${id}`].used = used;
        managers[`sheet-${id}`].used = used;
        managers[`routes-${id}`].used = used && routes;
      }
      // Unhide the neighbour's fading layers before MapLibre updates its tile managers:
      // it marks a manager used only when a layer of its drawing is visible at this zoom,
      // so unhiding afterwards (the dump at z10.75: sheet-1.5 unused, nothing rendered)
      // leaves the incoming drawing's tiles unloaded for the whole window. The active
      // drawing does not change here: the window is where the neighbour's labels fade,
      // not where its lines take over. Switching to it before its tiles are in leaves the
      // map with nothing to draw when the outgoing drawing is not covered either (the
      // throttled cold pinch: every transit layer hidden for a frame).
      if (atEdge) show(active, camera.zoom);
      updateSources(camera, coordinates);
      debugState = { atEdge, active: active.id, target: target.id, landing: landing?.id ?? null, zoom: camera.zoom, needed: [...needed].map((d) => d.id),
        rest: restSettled ? restFor : null, settling: restFor !== null && !restSettled ? restFor : null };

      if (target === active && covered(active)) {
        // No switch to make, but entering the fade window must unhide the neighbour's
        // fading layers (and leaving it must hide them again); their own gates then
        // track the exact zoom. Outside the window this is a no-op re-gate.
        if (atEdge) show(active, camera.zoom);
        activeCovered = covered(active);
        if (!map.isMoving()) settleOn(active);
        return;
      }
      // The target's band is the default ceiling so a warmed drawing far ahead can never
      // become active. Inside a fade window the neighbour is legitimately on screen too:
      // when the target's own tiles are missing, the neighbour (already requested and
      // gated in by show()) is the best thing to paint, so let the adjacent drawing
      // through the ceiling there (dump at z10.75: needed [1, 1.5], best null, nothing
      // shown although 1.5 was ready).
      const targetIndex = DRAWINGS.indexOf(target);
      const eligible = [...needed].filter((drawing) => drawing.zoom <= target.zoom
        || (drawing === landing && camera.zoom >= landing.zoom - 1)
        || (atEdge && Math.abs(DRAWINGS.indexOf(drawing) - targetIndex) === 1));
      // The band's drawing wins as soon as it can draw. Only while it cannot is the
      // adjacent drawing (on screen anyway inside the fade window) allowed above it.
      const best = covered(target) ? target : eligible.sort((a, b) => b.zoom - a.zoom).find(covered);
      debugState.best = best?.id ?? null;
      if (best && (best === target || best.zoom > active.zoom || !covered(active))) {
        // The drawing changes at rest (the incoming tiles have just arrived): keep
        // the outgoing drawing's fading labels visible in the window so settleOn
        // can fade them out instead of show() hiding them in one frame.
        if (!map.isMoving() && best !== active) {
          cancelSettle();
          restFor = null;
          restSettled = false;
        }
        show(best, camera.zoom);
      }
      debugState.activeAfter = active.id;
      activeCovered = covered(active);
      if (!map.isMoving()) settleOn(active);
    };
    style._updateSources = (camera, coordinates) => {
      inFrame = true;
      try { updateFrame(camera, coordinates); } finally { inFrame = false; }
    };
    if (!map.isMoving()) settleOn(active);
  });

  return { active: () => active, needed: () => debugState?.needed ?? [active.id], attachLayers, debug: () => debugState };
}
