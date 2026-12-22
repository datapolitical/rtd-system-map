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
// moveend and the idle after it share the answer).
const namesOf = (drawing) => sourceFeatures(`sheet-${drawing.id}`, { sourceLayer: TILE_LAYER,
  filter: ['all', ['==', ['get', 'kind'], 'station'], ['==', ['get', 'shape'], 'name']] });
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
  const read = nameRead.get(n);
  holdNamesFor(drawing, read && read.view === settleView && read.epoch === settleEpoch ? read.names : namesOf(drawing), rects, box);
}
/** Judge one drawing's station names against the controls and gather the state changes. */
function holdNamesFor(drawing, names, rects, box) {
  const n = drawing.id;
  // `bx` is in the drawing's own pixels at its font size; on screen the box grows only as
  // far as the lettering grows across the band (keepout.js, letteringScale), never by the
  // ground's spread (#445, corrected screen-checks 2026-12-14). Minor names keep one size
  // (10 px at every drawing), so this ratio, theirs included, overstates them by at most
  // the regular size's growth across a band.
  const nextDrawing = DRAWINGS[DRAWINGS.indexOf(drawing) + 1];
  const scale = letteringScale(map.getZoom(), drawing.zoom, nextDrawing?.zoom, sample(NAME_SIZE, drawing.id), sample(NAME_SIZE, nextDrawing?.id ?? drawing.id));
  const at = (c) => map.project(c);
  const wanted = nameChromeHeld(names, rects, { width: box.width, height: box.height }, at, scale);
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
let settleView = 0;
let settleEpoch = 0;
// One step a frame at most: an idle callback in the gap after a frame, but never two
// in one frame's worth of time, or the long-animation-frame entry adds them together
// and a settling of 10 ms steps reads as one long task of ours (#1084).
const settleIdle = (fn) => requestAnimationFrame(() => (typeof requestIdleCallback === 'function' ? requestIdleCallback(fn, { timeout: 1000 }) : setTimeout(fn, 0)));
const settleQueue = createSettleQueue({ schedule: settleIdle, view: () => settleView });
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
