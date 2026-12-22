// The drawing handoff's warming (#304, item 4). Before it, a no-op warm() passed every test;
// these fail if the neighbouring drawings are not staged ahead of the camera.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DRAWINGS, LETTER_FADE, SHEETS, drawingAt, sheetStyle, PALETTES } from '../public/js/sheets/style.js';
import { drawingHandoff, installDrawingLayers, installDrawingLayersSoon, SETTLE_MS } from '../public/js/sheets/drawing-handoff.js';
import { withLandmarks } from '../public/js/sheets/zoomin.js';

const [first, second, third, fourth] = DRAWINGS;
const last = DRAWINGS.length - 1;

// Model only MapLibre's ordered layer registry; use the actual production style specs.
function layerRegistry(initial) {
  const layers = [...initial.layers], moves = [];
  const insert = (layer, before) => {
    const at = before === undefined ? layers.length : layers.findIndex((l) => l.id === before);
    assert.ok(at >= 0, `anchor ${before} exists`);
    layers.splice(at, 0, layer);
  };
  const map = {
    getLayer: (id) => layers.find((l) => l.id === id),
    getSource: (id) => initial.sources[id],
    getLayersOrder: () => layers.map((l) => l.id),
    style: {
      addLayer: (spec, before) => insert(spec, before),
      moveLayer(id, before) {
        const at = layers.findIndex((l) => l.id === id);
        assert.ok(at >= 0);
        const [layer] = layers.splice(at, 1);
        insert(layer, before);
        moves.push(id);
      },
    },
  };
  return { map, layers, moves };
}

test('late drawings keep the full paint order from every opening, in both themes (#466)', () => {
  for (const theme of ['light', 'dark']) {
    const style = (only = null) => withLandmarks(sheetStyle(theme, [], [], { continuous: true, only }), PALETTES[theme], theme, SHEETS.at(-1).zoom);
    const full = style();
    for (const drawing of DRAWINGS) {
      const initial = style([drawing.id]);
      const { map, moves } = layerRegistry(initial);
      installDrawingLayers(map, full.layers);
      assert.deepEqual(map.getLayersOrder(), full.layers.map((l) => l.id), `${theme}, opening drawing ${drawing.id}`);
      for (const layer of initial.layers) assert.equal(map.getLayer(layer.id), layer, 'existing layer objects and paint are retained');
      const moved = moves.length;
      installDrawingLayers(map, full.layers);
      assert.equal(moves.length, moved, 'a correct order needs no further moves');
    }
  }
});

test('station names and line letters sit above every line layer and are placed before the keep-off marks (#550)', () => {
  // Decision 2026-11-06: nothing covers a name, and no name covers a line. A bus street or
  // rail line drawn over a station name's glyphs (Union Stn, Denver Airport, RidgeGate
  // Parkway, Eastlake / 124th Ave at z8.9-9.7) or over a line letter's disc (B, R, W) is
  // the nightly label-covered finding. MapLibre paints in layer order and places symbols
  // last layer first, so each drawing's name/letter layers must come after all of that
  // drawing's line layers and after the unseen keep-off marks that hold other lettering
  // off the lines. Moving the keep-off block back below the names (pre-#550) fails this.
  for (const theme of ['light', 'dark']) {
    const style = withLandmarks(sheetStyle(theme, [], [], { continuous: true }), PALETTES[theme], theme, SHEETS.at(-1).zoom);
    const ids = style.layers.map((l) => l.id);
    const at = (id) => ids.indexOf(id);
    for (const { id: n } of DRAWINGS) {
      const names = [`name-${n}`, `letter-${n}`, `letter-chip-${n}`].filter((id) => at(id) >= 0);
      assert.ok(names.length, `${theme} drawing ${n} has its name/letter layers`);
      const lines = style.layers.filter((l) => /-\d$/.test(l.id) && l.id.endsWith(`-${n}`) && l.type === 'line')
        .map((l) => l.id).filter((id) => id !== `station-divider-${n}`);
      for (const id of lines) {
        for (const name of names) {
          assert.ok(at(name) > at(id), `${theme} ${name} paints above ${id}: nothing covers a name`);
        }
      }
      // Placement: the keep-off marks, a hall's own words and a stop group's square give
      // way to station names and letters, so they stand earlier in the list (placed later).
      for (const held of [`keep-off-${n}`, `hall-name-${n}`, `group-stop-${n}`, `keep-off-stop-${n}`]) {
        if (at(held) < 0) continue;
        for (const name of names) {
          assert.ok(at(name) > at(held), `${theme} ${name} is placed before ${held}`);
        }
      }
    }
  }
});

test('late drawings skip missing sources without using absent anchors or moving an outside overlay', () => {
  const base = { id: 'base', type: 'background' };
  const top = { id: 'top', type: 'symbol' };
  const overlay = { id: 'outside-overlay', type: 'symbol' };
  const { map } = layerRegistry({ layers: [base, top, overlay], sources: {} });
  installDrawingLayers(map, [
    base,
    { id: 'available', type: 'background' },
    { id: 'pending', type: 'symbol', source: 'not-installed' },
    top,
  ]);
  assert.deepEqual(map.getLayersOrder(), ['base', 'available', 'top', 'outside-overlay']);
  assert.equal(map.getLayer('pending'), undefined);
});

test('repairing an inverted pair moves the old anchor below an interleaved outside overlay', () => {
  const base = { id: 'base', type: 'background' };
  const first = { id: 'first', type: 'symbol' };
  const last = { id: 'last', type: 'symbol' };
  const overlay = { id: 'outside-overlay', type: 'symbol' };
  const { map, moves } = layerRegistry({ layers: [base, last, overlay, first], sources: {} });
  installDrawingLayers(map, [base, first, last]);
  assert.deepEqual(map.getLayersOrder(), ['base', 'first', 'last', 'outside-overlay']);
  assert.deepEqual(moves, ['first'], 'only the inverted anchor moves, down below its successor');
  assert.equal(map.getLayer(overlay.id), overlay);
});

test('the other drawings install in short slices, not one long task (#970)', async () => {
  // A tap queued during the install waits for the whole task, so adding hundreds of layers
  // at once made a tap just after load answer late. A clock that advances with each layer
  // shows the slice budget is kept; the one-shot install would spend all 100 in one turn.
  let clock = 0;
  const { map } = layerRegistry({ layers: [], sources: {} });
  const add = map.style.addLayer;
  map.style.addLayer = (spec, before) => { clock += 1; add(spec, before); };
  const specs = Array.from({ length: 100 }, (_, i) => ({ id: `layer-${i}`, type: 'background' }));
  const queue = [];
  let attached = 0;
  const done = installDrawingLayersSoon(map, specs, {
    budget: 5, now: () => clock, schedule: (fn) => queue.push(fn), afterSlice: () => attached++,
  });
  const slices = [];
  while (queue.length) {
    const start = clock;
    queue.shift()();
    slices.push(clock - start);
  }
  await done;
  assert.ok(slices.length > 15, `the install yields between slices (${slices.length})`);
  assert.ok(Math.max(...slices) <= 6, `each slice stays within the budget: ${slices.join(',')}`);
  assert.equal(attached, slices.length, 'what each slice added is attached before the next');
  assert.deepEqual(map.getLayersOrder(), specs.map((s) => s.id), 'and every layer ends up in order');
});

// A MapLibre stand-in with just what drawingHandoff reaches into.
function fakeMap(zoom, initial, { moving = true, covered = null, from = null, now = null, incomplete = null } = {}) {
  const sets = ['ground', 'sheet', 'routes'];
  const isCovered = (id) => covered === null || covered.includes(id);
  const managers = Object.fromEntries(DRAWINGS.flatMap(({ id }) => sets.map((set) => [`${set}-${id}`, {
    used: false, getIds: () => isCovered(id) ? [{}] : [], getTileByID: () => ({ holdingForSymbolFade: () => false, hasData: () => true }), update() {},
  }])));
  const fadeGate = ({ id, zoom }, i) => ({
    minzoom: i ? zoom - LETTER_FADE : 0,
    maxzoom: DRAWINGS[i + 1] ? DRAWINGS[i + 1].zoom + LETTER_FADE : 24,
  });
  const fadeExpr = ({ zoom }) => ['interpolate', ['linear'], ['zoom'], zoom - LETTER_FADE, 0, zoom + LETTER_FADE, 1];
  const layers = DRAWINGS.flatMap((d, i) => [
    { id: `rail-${d.id}`, minzoom: 0, serialize: () => ({}), spec: { id: `rail-${d.id}`, metadata: { 'rtd:drawing': d.id, ...(from && d.id === initial.id ? { 'rtd:from': from } : {}) } } },
    { id: `name-${d.id}`, ...fadeGate(d, i), paint: { 'text-opacity': fadeExpr(d), 'icon-opacity': fadeExpr(d) }, transitions: {}, serialize: () => ({}),
      spec: { id: `name-${d.id}`, ...fadeGate(d, i), metadata: { 'rtd:drawing': d.id, ...(from && d.id === initial.id ? { 'rtd:from': from } : {}) } } },
  ]);
  const handlers = {};
  const queried = { layers: null };
  const paintWrites = [];
  const state = { moving };
  const style = { tileManagers: managers, _updateSources() {}, queryRenderedFeatures: (geometry, options) => { queried.layers = options?.layers ?? null; return []; } };
  const map = {
    style, on: (type, fn) => { handlers[type] = fn; },
    getLayer: (id) => layers.find((l) => l.id === id), getLayersOrder: () => layers.map((l) => l.id),
    getPaintProperty: (id, prop) => {
      const layer = layers.find((l) => l.id === id);
      return prop.endsWith('-transition') ? layer.transitions[prop.slice(0, -11)] : layer.paint?.[prop];
    },
    setPaintProperty: (id, prop, value) => {
      const layer = layers.find((l) => l.id === id);
      if (prop.endsWith('-transition')) layer.transitions[prop.slice(0, -11)] = value;
      else { layer.paint[prop] = value; paintWrites.push([id, prop, value]); }
    },
    getStyle: () => ({ layers: layers.map((l) => l.spec) }), isMoving: () => state.moving,
    easeTo: (options) => { state.eased = options; },
  };
  const handoff = drawingHandoff(map, initial, { canWarm: () => true, routesVisible: () => false, ...(now ? { now } : {}), ...(incomplete !== null ? { isComplete: ({ id }) => id !== incomplete } : {}) });
  handlers['style.load']();
  return { map, managers, style, handoff, queried, layers, paintWrites, setMoving: (v) => { state.moving = v; }, fire: (type) => { handlers[type]?.(); return type === 'render' ? Promise.resolve() : undefined; },
    update: (z) => style._updateSources({ zoom: z }, []) };
}

const sheetUsed = (managers) => DRAWINGS.filter(({ id }) => managers[`sheet-${id}`].used);

test('an untouched local opening requests only its drawing, even after the other layers attach', () => {
  for (const drawing of DRAWINGS.filter((drawing) => !drawing.whole)) {
    const { managers, update } = fakeMap(drawing.zoom + 0.5, drawing, { moving: false });
    update(drawing.zoom + 0.5); // mid-band: outside every fade window, so no neighbour tiles are requested
    assert.deepEqual(sheetUsed(managers), [drawing]);
  }
});

test('a district opening prepares its local lettering fallback before a cold fast zoom', () => {
  const { managers, update } = fakeMap(first.zoom, first, { moving: false });
  update(first.zoom);
  assert.deepEqual(sheetUsed(managers), [first, second]);
});

test('on a fast zoom the band and the next drawing are requested before the boundary', () => {
  const zoom = third.zoom - 0.25; // just below the third drawing's boundary
  const { managers, update } = fakeMap(zoom, drawingAt(zoom));
  update(zoom);
  const used = sheetUsed(managers);
  assert.ok(used.includes(drawingAt(zoom)), 'the visible drawing');
  assert.ok(used.includes(third), 'the incoming drawing, ahead of its boundary');
  // Nothing two steps ahead is downloaded: the handoff keeps the outgoing drawing
  // drawn until the incoming one is ready, and a reversal makes the old drawing
  // the next one again, so one step of look-ahead covers both directions.
  assert.ok(!used.includes(fourth), 'no speculative drawing further ahead');
});

test('a slow band makes a programmatic zoom fetch the landing, not every band it passes (#1067)', () => {
  // On a phone network each band's archives compete with the landing drawing's.
  // easeTo announces its end zoom; when the band under the camera has not
  // arrived after a moment, the handoff requests the landing instead and
  // leaves the bands between alone. The overview stays as cover.
  const end = DRAWINGS.at(-1);
  let clock = 0;
  const { managers, update, map } = fakeMap(second.zoom, second, { moving: true, covered: [second.id], now: () => clock });
  map.easeTo({ zoom: end.zoom });
  update(11.2); // the 11 drawing is now wanted, and only the overview can draw
  assert.ok(!sheetUsed(managers).includes(end), 'nothing is committed on the first frame');
  clock = 700;
  update(11.3);
  const used = sheetUsed(managers);
  assert.ok(used.includes(second), 'the drawing on screen stays requested as cover');
  assert.ok(used.includes(end), 'the announced landing is requested once the band is late');
  assert.ok(!used.includes(DRAWINGS[3]), 'the band passed through is not downloaded');
});

test('#1079: the drawing still on screen keeps its tiles requested when the camera leaves its band', () => {
  // The whole-district control eases from 15.7 down while drawing 3.5 stays the
  // active, drawn drawing until a covered one can replace it. canCover is false
  // that far below its own zoom, but a manager marked unused skips tile.upload
  // while the drawing's layers still paint: a bucket then draws before it is
  // uploaded ("Cannot read properties of undefined (reading 'length')").
  const drawn = DRAWINGS.find((d) => d.id === 3.5);
  const { managers, handoff, update } = fakeMap(11.7, drawn, { moving: true, covered: [3.5] });
  update(11.7);
  assert.equal(handoff.debug().active, 3.5, 'nothing has replaced the drawing on screen yet');
  assert.equal(managers['sheet-3.5'].used, true, 'the drawn drawing is prepared');
  assert.equal(managers['sheet-4'].used, false, 'a drawing above the camera is still not downloaded');
});

test('a fast band keeps the band-by-band handoff (#1067)', () => {
  // With every band covered at once (a fast link) the landing is never fetched
  // instead of the band: nothing changes for a fast network.
  const end = DRAWINGS.at(-1);
  let clock = 0;
  const { managers, update, map } = fakeMap(second.zoom, second, { moving: true, now: () => clock });
  map.easeTo({ zoom: end.zoom });
  update(11.2);
  clock = 700;
  update(11.3);
  assert.ok(!sheetUsed(managers).includes(end), 'no landing-only switch when the band arrives');
});

test('a zoom that reverses stops fetching its old landing (#1067)', () => {
  const end = DRAWINGS.at(-1);
  const { managers, update, map } = fakeMap(first.zoom, first, { moving: true });
  map.easeTo({ zoom: end.zoom });
  update(12.5);
  update(11.5); // more than 0.75 back from the furthest point
  assert.ok(!sheetUsed(managers).includes(end), 'the abandoned landing is dropped');
});

test('the landing is forgotten at moveend, so a short zoom loads its own band (#1067)', () => {
  const end = DRAWINGS.at(-1);
  const { managers, update, map, setMoving, fire } = fakeMap(first.zoom, first, { moving: true });
  map.easeTo({ zoom: end.zoom });
  update(11.4);
  assert.ok(sheetUsed(managers).includes(end), 'fetching the announced landing mid-move');
  setMoving(false);
  fire('moveend');
  update(11.4);
  const used = sheetUsed(managers);
  assert.ok(!used.includes(end), 'the landing is not kept once the camera stopped short');
  assert.ok(used.includes(DRAWINGS.find((d) => d.zoom === 11)), 'the band under the camera is requested');
});

test('during a move the whole-district drawing keeps its first local drawing', () => {
  const zoom = DRAWINGS[last].zoom - 0.1;
  const { managers, update } = fakeMap(zoom, first, { moving: true });
  update(zoom);
  const used = sheetUsed(managers);
  assert.ok(used.includes(first), 'the whole-district drawing');
  assert.ok(used.includes(second), 'its first local lettering fallback');
  assert.ok(!used.includes(DRAWINGS[2]), 'no further speculative drawing');
});

test('a one-band pinch keeps the whole-district drawing as fallback cover', () => {
  // A cold pinch can land on a drawing whose tiles are still loading; the
  // already-loaded wide drawing must stay requested so no frame is left with
  // no drawing at all (the dark cold-pinch blanks). It used to be kept only
  // for a jump of two or more bands.
  const zoom = third.zoom + 0.25;
  const { managers, update } = fakeMap(zoom, drawingAt(zoom), { moving: true });
  update(zoom);
  const used = sheetUsed(managers);
  assert.ok(used.includes(first), 'the whole-district drawing stays as cover');
  assert.ok(used.includes(drawingAt(zoom)), 'and the band itself is still requested');
});

test('an uncovered active drawing falls back to the whole-district cover', () => {
  // The active drawing can lose its tiles (a manager dropped them on a fast
  // move); the fallback is already loaded, so the map must switch to it
  // rather than paint nothing.
  const zoom = DRAWINGS.find((d) => d.id === 3).zoom + 0.25;
  const active = DRAWINGS.find((d) => d.id === 2.5);
  const { handoff, update } = fakeMap(zoom, active, { covered: [first.id] });
  update(zoom);
  assert.equal(handoff.debug().activeAfter, first.id, 'the loaded cover takes over');
});

test('#893: the wide cover stays requested from moveend until idle', () => {
  // The pinch's last frames are after touchend: the landing drawing's tiles are
  // still arriving and the camera has stopped, so warm() no longer runs. The
  // cover must stay requested until MapLibre is idle, or those frames paint
  // nothing.
  const zoom = DRAWINGS.find((d) => d.id === 3).zoom + 0.25;
  const { managers, update, setMoving, fire } = fakeMap(zoom, DRAWINGS.find((d) => d.id === 2.5), { moving: true });
  update(zoom);
  setMoving(false);
  fire('moveend');
  update(zoom);
  assert.ok(sheetUsed(managers).includes(first), 'cover stays while the landing drawing loads');
  fire('idle');
  update(zoom);
  assert.ok(!sheetUsed(managers).includes(first), 'and is released at idle');
});

test('#893: an uncovered active drawing keeps the cover even without a move', () => {
  // A tile that errors never finishes loading, so MapLibre can be idle with the
  // active drawing still unable to paint. The fallback is kept while it is.
  const zoom = DRAWINGS.find((d) => d.id === 3).zoom + 0.25;
  const { handoff, update } = fakeMap(zoom, DRAWINGS.find((d) => d.id === 2.5), { moving: false, covered: [first.id] });
  update(zoom); // nothing covered in the needed set: the active drawing cannot draw
  update(zoom); // the wide cover is now kept and can take over
  assert.equal(handoff.debug().activeAfter, first.id, 'the loaded cover takes over');
});

test('a camera that skips ahead still requests the next step above the visible drawing', () => {
  const zoom = DRAWINGS[last - 1].zoom + 0.5;
  const { managers, update } = fakeMap(zoom, third);
  update(zoom);
  const used = sheetUsed(managers);
  assert.ok(used.includes(DRAWINGS[last - 1]), 'the band');
  assert.ok(used.includes(DRAWINGS[last]), 'the step above the drawing still on screen');
  assert.ok(!used.includes(fourth), 'and no further');
});

test('a query naming a layer not in the style (rail-0 race) reaches MapLibre without it', () => {
  const { style, queried } = fakeMap(first.zoom, first, { moving: false });
  style.queryRenderedFeatures(null, { layers: [`rail-${first.id}`, 'rail-0-missing', 'gone'] });
  assert.deepEqual(queried.layers, [`rail-${first.id}`]);
});

test('a layer that joins its drawing later keeps its own first zoom inside the band (#578)', async () => {
  // The handoff shows one drawing at a time by rewriting minzoom (0 for the active drawing's
  // layers, 24 for the rest). A layer whose metadata says it starts at 13 within the zoom-12
  // drawing's band (a bus hall's name) must not be shown from 12.5 just because its drawing is.
  const zoom12 = DRAWINGS.find((d) => d.id === 2);
  const zoom13 = DRAWINGS.find((d) => d.id === 2.5);
  const { map, update, fire } = fakeMap(12.75, zoom12, { moving: false, from: 13 });
  assert.equal(map.getLayer(`rail-${zoom12.id}`).minzoom, 13, 'the hall name waits for 13');
  assert.equal(map.getLayer(`rail-${zoom13.id}`).minzoom, 24, 'another drawing stays hidden');
  // 12.75 is inside the edge crossfade window (#331), so the neighbour's hall-label layer would
  // normally fade in from 12.5; its first zoom holds it back to 13 (#578).
  update(12.75);
  await fire('render');
  assert.equal(map.getLayer(`name-${zoom13.id}`).minzoom, 13, 'the fading neighbour is held to 13 too');
  // At 13 the zoom-13 drawing is the active one; the drawing below leaves.
  const at13 = fakeMap(13, zoom13, { moving: false });
  assert.equal(at13.map.getLayer(`rail-${zoom12.id}`).minzoom, 24, 'the drawing below leaves');
  assert.equal(at13.map.getLayer(`rail-${zoom13.id}`).minzoom, 0, 'and the next drawing shows');
});

test('#331: inside the fade window the neighbouring drawing\'s fading layers show, others stay gated', async () => {
  // fakeMap managers report no tiles, so covered() is false and show() runs through the
  // best-drawing path; the gates it leaves are what MapLibre then renders by.
  const zoom = third.zoom - LETTER_FADE / 2;
  const { layers, update, fire } = fakeMap(zoom, drawingAt(zoom));
  update(zoom);
  await fire('render');
  const byId = Object.fromEntries(layers.map((l) => [l.id, l]));
  const incoming = byId[`name-${third.id}`];
  assert.equal(incoming.minzoom, third.zoom - LETTER_FADE, 'incoming station names keep their fade-in gate');
  assert.equal(incoming.maxzoom, third.zoom + LETTER_FADE);
  assert.equal(byId[`name-${drawingAt(zoom).id}`].minzoom, 0, 'the active drawing stays fully shown');
  assert.equal(byId[`rail-${third.id}`].minzoom, 24, 'non-fading layers of the neighbour stay hidden');
  assert.equal(byId[`name-${fourth.id}`].minzoom, 24, 'a drawing two steps away stays hidden');
  // Below the window the incoming names are gated off again.
  const far = drawingAt(zoom).zoom + 0.1;
  update(far);
  await fire('render');
  assert.equal(byId[`name-${third.id}`].minzoom, 24, 'outside the window the fade layers hide');
  // Past the edge, starting from the drawing below: the next drawing is active and the
  // outgoing names keep their fade-out gate.
  const past = fakeMap(third.zoom + LETTER_FADE / 2, DRAWINGS.find((d) => d.id === 1), { moving: false });
  past.update(third.zoom + LETTER_FADE / 2);
  await past.fire('render');
  const pastById = Object.fromEntries(past.layers.map((l) => [l.id, l]));
  assert.equal(pastById[`name-${third.id}`].minzoom, 0, 'the next drawing is active past its edge');
  assert.equal(pastById['name-1'].minzoom, third.zoom - LETTER_FADE, 'outgoing names keep their fade-out gate');
});

test('#1064: a drawing whose layers are still installing is not shown, even with its tiles loaded', () => {
  // The other drawings install in slices, and the install pauses while the camera
  // moves. Activating one before its lines exist leaves the map blank for the whole
  // pinch; the complete drawing must stay until the incoming one is whole.
  const zoom = 14.25;
  const active = DRAWINGS.find((d) => d.id === 2.5);
  const target = DRAWINGS.find((d) => d.id === 3);
  const { handoff, update } = fakeMap(zoom, active, { moving: true, covered: [active.id, target.id], incomplete: target.id });
  update(zoom);
  assert.equal(handoff.debug().activeAfter, active.id, 'the complete drawing stays on screen');
});

test('#891: an uncovered incoming drawing never replaces the one on screen', () => {
  // A throttled cold pinch: nothing at the target zoom is in yet. The handoff must
  // keep drawing the outgoing drawing rather than hide it for the band's empty one.
  const zoom = third.zoom + LETTER_FADE / 2;
  const { handoff, update } = fakeMap(zoom, DRAWINGS[1], { covered: [], moving: false });
  update(zoom);
  assert.equal(handoff.debug().activeAfter, DRAWINGS[1].id, 'the outgoing drawing stays active');
});

test('#891: the incoming drawing takes over once its tiles are in', () => {
  const zoom = third.zoom + LETTER_FADE / 2;
  const zoom12 = DRAWINGS.find((d) => d.id === 2);
  const { handoff, update } = fakeMap(zoom, zoom12, { covered: [third.id], moving: false });
  update(zoom);
  assert.equal(handoff.debug().activeAfter, third.id, 'the covered band drawing becomes active');
});

test('#331: inside the fade window the needed neighbour resolves as best when the target is not covered', async () => {
  // z10.75: active and target are drawing 1, the shared edge with 1.5 is at z11.
  // Drawing 1's tiles are missing while 1.5's are ready: best must consider the
  // needed set, not only the target, or nothing is shown (job 1583: best null).
  const zoom = second.zoom + 0.75;
  const { managers, layers, handoff, update, fire } = fakeMap(zoom, second, { covered: [third.id], moving: false });
  update(zoom);
  await fire('render');
  const debug = handoff.debug();
  assert.equal(debug.atEdge, true);
  assert.deepEqual(debug.needed, [second.id, third.id]);
  assert.equal(debug.best, third.id, 'the covered neighbour is the best drawing');
  assert.equal(managers[`sheet-${third.id}`].used, true, 'its sheet tiles are requested');
  const byId = Object.fromEntries(layers.map((l) => [l.id, l]));
  assert.equal(byId[`name-${third.id}`].minzoom, 0, 'the neighbour shows');
  assert.equal(byId[`name-${second.id}`].minzoom, third.zoom - LETTER_FADE, 'the outgoing names keep their fade-out gate');
});

test('show() writes a layer gate only when it changes, so a move does not keep the style dirty', async () => {
  // _updateSources runs show() every frame of a move. Assigning an unchanged
  // minzoom/maxzoom still marks the style changed, keeps isStyleLoaded() false and
  // forces symbol re-placement; the gates are constant inside a fade window, so a
  // repeated show() must write nothing.
  const zoom = third.zoom - LETTER_FADE / 2;
  const { layers, update, fire } = fakeMap(zoom, drawingAt(zoom));
  let writes = 0;
  for (const layer of layers) {
    for (const key of ['minzoom', 'maxzoom']) {
      let value = layer[key];
      Object.defineProperty(layer, key, { configurable: true, get: () => value, set: (next) => { writes++; value = next; } });
    }
  }
  update(zoom);
  await fire('render');
  const first = writes;
  assert.ok(first > 0, 'the first update establishes the gates');
  update(zoom);
  await fire('render');
  update(zoom);
  await fire('render');
  assert.equal(writes, first, 'showing the same drawing at the same zoom writes no gate again');
});

test('#992: a layer gate change waits for the frame boundary, never applied mid-frame', async () => {
  // A symbol layer that becomes visible inside style._updateSources is drawn
  // after MapLibre has already placed and uploaded the frame, with a bucket
  // that was empty at upload (the updateData crash). show() must only record
  // the gate; it is written once the frame has been drawn.
  const zoom = third.zoom - LETTER_FADE / 2; // inside the edge window: the neighbour's names turn on
  const { layers, update, fire } = fakeMap(zoom, DRAWINGS[1], { moving: false });
  const incoming = layers.find((l) => l.id === `name-${third.id}`);
  assert.equal(incoming.minzoom, 24, 'the neighbour starts hidden');
  update(zoom);
  assert.equal(incoming.minzoom, 24, 'no gate is written while the frame is being drawn');
  assert.equal(incoming.maxzoom, 24);
  await fire('render');
  assert.equal(incoming.minzoom, third.zoom - LETTER_FADE, 'the gate is written between frames');
  assert.equal(incoming.maxzoom, third.zoom + LETTER_FADE);
});

test('#922/#923: at rest inside a fade band the labels settle on the active drawing with a short transition', async () => {
  const zoom = third.zoom; // a drawing boundary: both drawings' copies are at half opacity in the crossfade
  const { layers, update, fire, handoff } = fakeMap(zoom, third, { moving: false });
  update(zoom);
  await fire('render');
  const byId = Object.fromEntries(layers.map((l) => [l.id, l]));
  const activeName = byId[`name-${third.id}`];
  const neighbourName = byId[`name-${DRAWINGS[1].id}`];
  assert.equal(activeName.paint['text-opacity'], 1, 'the active drawing rests at full opacity');
  assert.equal(activeName.paint['icon-opacity'], 1);
  assert.equal(neighbourName.paint['text-opacity'], 0, 'the other drawing is faded out, not half-shown');
  assert.deepEqual(activeName.transitions['text-opacity'], { duration: SETTLE_MS, delay: 0 }, 'the settle uses a fade, not a pop');
  assert.equal(neighbourName.minzoom, third.zoom - LETTER_FADE, 'the outgoing labels stay gated in for the fade');
  assert.equal(handoff.debug().settling, third.id);
  await new Promise((resolve) => setTimeout(resolve, SETTLE_MS + 150));
  assert.equal(neighbourName.minzoom, 24, 'once transparent the outgoing labels are hidden');
  assert.equal(neighbourName.maxzoom, 24);
  assert.equal(handoff.debug().rest, third.id);
  assert.equal(activeName.minzoom, 0, 'the active drawing stays visible');
});

test('#1185: a moving frame that changes nothing in the fade walk reads no layer gates again', () => {
  // show() is O(layers) and runs on every moving frame. Its gates depend only on
  // the drawing, the settle state and which fade windows the zoom is in; a pinch
  // changes those a handful of times, not every frame. Counting gate reads shows
  // the second identical frame does no walk.
  const { layers, update } = fakeMap(third.zoom + 0.1, third, { moving: true });
  let reads = 0;
  for (const layer of layers) {
    for (const prop of ['minzoom', 'maxzoom']) {
      let value = layer[prop];
      Object.defineProperty(layer, prop, {
        configurable: true,
        get() { reads++; return value; },
        set(next) { value = next; },
      });
    }
  }
  update(third.zoom + 0.6); // outside the fade window, so this frame walks every layer
  const firstFrame = reads;
  assert.ok(firstFrame > 0, 'the frame that changes the window walks the layers');
  update(third.zoom + 0.62); // same drawing, same window, same settle state
  assert.equal(reads, firstFrame, 'the next frame in the same window and drawing walks none');
});

test('#922/#923: the crossfade returns only while the camera zooms, and a pan keeps the rest state', async () => {
  const { layers, update, setMoving, fire } = fakeMap(third.zoom, third, { moving: true });
  update(third.zoom);
  assert.ok(Array.isArray(layers.find((l) => l.id === `name-${third.id}`).paint['text-opacity']), 'crossfade expression while moving');
  setMoving(false);
  fire('moveend');
  const activeName = layers.find((l) => l.id === `name-${third.id}`);
  assert.equal(activeName.paint['text-opacity'], 1, 'settled on moveend');
  await new Promise((resolve) => setTimeout(resolve, SETTLE_MS + 150));
  // A pan at the same zoom is still a move, but it does not change drawings: keep the settle.
  setMoving(true);
  update(third.zoom);
  assert.equal(activeName.paint['text-opacity'], 1, 'a pan does not bring the ghosted crossfade back');
  // A zoom move brings the crossfade expressions back until the next moveend.
  update(third.zoom + 0.1);
  assert.ok(Array.isArray(activeName.paint['text-opacity']), 'the crossfade runs while zooming');
  setMoving(false);
  fire('moveend');
  assert.equal(activeName.paint['text-opacity'], 1, 'and settles again on idle');
});

test('#922/#923: a drawing that becomes ready at rest crossfades to the new active drawing, no instant hide', async () => {
  const ready = DRAWINGS[1]; // the drawing below the boundary, active while the incoming one is not covered
  const { layers, update, fire } = fakeMap(third.zoom, ready, { moving: false, covered: [ready.id, third.id] });
  update(third.zoom);
  await fire('render');
  const byId = Object.fromEntries(layers.map((l) => [l.id, l]));
  assert.equal(byId[`name-${third.id}`].paint['text-opacity'], 1, 'the newly covered drawing becomes the rest drawing');
  assert.equal(byId[`name-${ready.id}`].paint['text-opacity'], 0, 'the old drawing fades out');
  assert.equal(byId[`name-${ready.id}`].minzoom, third.zoom - LETTER_FADE, 'the old active stays shown for the fade');
});
