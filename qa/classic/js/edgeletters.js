// A rail line's letter where it enters the screen (DESIGN.md, "Rail bullets",
// "Edge letters"). The build places letters along each line about once a
// screen (scripts/lib/sharedtrack.mjs), but it can't know where the screen
// is: a line that only clips a corner, or whose nearest letter is a hundred
// pixels off one edge, crosses the screen as a color and nothing else. So
// when the map comes to rest, any rail line on screen with no letter drawn
// gets one, a little in from where it enters.
//
// Which lines there are, and where they run, is read from what the map has
// drawn: nothing here knows RTD's network. Work is done on rail lines only,
// after a short debounce from `moveend`, when the routes source reports its
// data, and on later frames or a short timer until the tiles and symbols have
// settled. The map is not required to go idle: a slow renderer can draw a
// frame without ever reporting idle, and a pass that ran before a tile arrived
// saw nothing to letter (#31). A pass took 1 to 2 ms at zoom 11 to 12 over
// downtown on the phone profile (Playwright's iPhone 14, software GL, measured
// with performance.now around placeEdgeLetters), most of it
// queryRenderedFeatures. "On screen" means the part of the map no control
// covers (see uncovered): a letter under the search or Key cards can't be
// read, so it doesn't count, and none is put there.

const LAYER = 'rail-edge-letters';
const LETTERS = 'rail-bullets';
// From the edge to the middle of the letter: the circle's radius, and 8 px.
const INSET = 18;
// Two letters this near on screen can touch.
const APART = 28;
const STEP = 4;
// A letter's circle: the room it needs from a control and the screen's edge.
const RADIUS = 10;
// A name's box and a letter's halo need a little more room.
const LABEL_PAD = 13;
// What sits over the map: found in the page by its position, not by name.
const COVERS = ['#finder', '#legend', '#live-button', '.maplibregl-ctrl-top-left', '.maplibregl-ctrl-top-right', '.maplibregl-ctrl-bottom-left', '.maplibregl-ctrl-bottom-right', '#panel:not([hidden])'];
// Layers that are not names: the letters themselves, the signs, and the
// invisible keep-out boxes the basemap uses to hold names back.
const NOT_NAMES = new Set([LAYER, LETTERS, 'line-signs']);

// The part of the map no control covers, as a rectangle in map pixels: the
// whole width, less a band across the top for whatever sits in the upper half
// and a band across the bottom for the lower half.
export function uncovered(map) {
  const box = map.getContainer().getBoundingClientRect();
  let top = 0;
  let bottom = box.height;
  for (const el of document.querySelectorAll(COVERS.join(','))) {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height || r.bottom <= box.top || r.top >= box.bottom) continue;
    if ((r.top + r.bottom) / 2 - box.top < box.height / 2) top = Math.max(top, r.bottom - box.top);
    else bottom = Math.min(bottom, r.top - box.top);
  }
  return { x0: 0, y0: top, x1: box.width, y1: Math.max(top, bottom) };
}

// The controls as rectangles in map pixels, so a letter can keep its circle
// clear of each one rather than only of the full-width bands above.
function controlBoxes(map) {
  const box = map.getContainer().getBoundingClientRect();
  const out = [];
  for (const el of document.querySelectorAll(COVERS.join(','))) {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height || r.bottom <= box.top || r.top >= box.bottom) continue;
    out.push({ x0: r.left - box.left, y0: r.top - box.top, x1: r.right - box.left, y1: r.bottom - box.top });
  }
  return out;
}

// The letter layers that draw text or a mark on the map: stay clear of every
// one so a name and a letter can both be read (DESIGN.md, "no name covers a
// line"). The rail letters and signs are read separately.
function nameLayers(map) {
  return map.style._order.filter((id) => {
    if (NOT_NAMES.has(id) || id.startsWith('keep-out')) return false;
    const layer = map.getLayer(id);
    return layer && layer.type === 'symbol' && (map.getLayoutProperty(id, 'visibility') ?? 'visible') !== 'none';
  });
}

// Is a letter centred here clear of the screen's edge, of every control and
// of every name already drawn? A box query returns a placed name whose box
// the letter would touch.
function clearAt(map, [x, y], controls, names) {
  const box = map.getContainer();
  if (x < RADIUS || x > box.clientWidth - RADIUS || y < RADIUS || y > box.clientHeight - RADIUS) return false;
  for (const b of controls) {
    if (x > b.x0 - RADIUS && x < b.x1 + RADIUS && y > b.y0 - RADIUS && y < b.y1 + RADIUS) return false;
  }
  if (!names.length) return true;
  try {
    return map.queryRenderedFeatures([[x - LABEL_PAD, y - LABEL_PAD], [x + LABEL_PAD, y + LABEL_PAD]], { layers: names }).length === 0;
  } catch {
    return true;
  }
}

// The layer: a copy of the one that draws the letters along the lines (same
// image, text, size and offset by zoom, same fade when a route is open), drawn
// whether or not it touches another symbol. It does not ignore placement, so
// the names placed after it keep clear of it.
export function edgeLetterLayer(letters) {
  return {
    ...letters,
    id: LAYER,
    source: LAYER,
    filter: ['==', ['get', 'kind'], 'letter'],
    layout: { ...letters.layout, 'icon-allow-overlap': true, 'text-allow-overlap': true },
  };
}

export function initEdgeLetters(map) {
  let timer = null;
  let running = false;
  let again = false;
  let waiting = false;
  let moving = false;
  let settling = false;
  let settleUntil = 0;
  let lastPass = 0;
  let follow = null;
  let frameMark = -1;
  let frames = 0;
  let repaints = 0;
  let last = '';

  const write = () => {
    const source = map.getSource(LAYER);
    if (!source) return;
    running = true;
    const features = placeEdgeLetters(map);
    running = false;
    // Both events can ask for the same pass. Writing only when the letters
    // changed keeps the ones already drawn from flickering.
    const next = JSON.stringify(features);
    if (next !== last) {
      last = next;
      source.setData({ type: 'FeatureCollection', features });
      // New data needs a frame. A slow renderer can hold the source without
      // drawing it, so a few short, bounded passes ask for frames until every
      // letter it should show is drawn (#31).
      repaints = features.length ? 8 : 0;
    }
    if (repaints > 0 && features.length) {
      const shown = new Set(map.queryRenderedFeatures({ layers: [LAYER] }).map((f) => f.properties.route));
      if (features.some((f) => !shown.has(f.properties.route))) {
        repaints--;
        map.triggerRepaint();
        schedule(160);
      } else {
        repaints = 0;
      }
    }
    if (again) {
      again = false;
      schedule();
    }
  };

  const run = () => {
    timer = null;
    lastPass = performance.now();
    if (running) {
      again = true;
      return;
    }
    // A move or new source data changes what the map will draw, and the pass
    // reads what it has drawn: wait for a frame drawn after that change
    // rather than read the view we left. Render fires on every frame, unlike
    // idle, so a slow renderer still gets a pass.
    if (frameMark >= 0 && frames === frameMark) {
      if (!waiting) {
        waiting = true;
        map.once('render', () => {
          waiting = false;
          schedule();
        });
      }
      return;
    }
    frameMark = -1;
    write();
  };

  // `fresh` waits for the next frame; an idle is already after one.
  const schedule = (delay = 0, fresh = false) => {
    frameMark = fresh ? frames : -1;
    if (timer !== null) return;
    timer = setTimeout(run, delay);
  };

  // Symbols can settle several frames after the data that holds them, so a
  // move or a source report keeps passing while the map draws. The timer is
  // the fallback for a renderer that draws no later frame at all: with only
  // the render loop, a pass that ran before a tile arrived never ran again.
  const settlingFrom = () => {
    settling = true;
    settleUntil = performance.now() + 6000;
    clearTimeout(follow);
    const tick = () => {
      follow = null;
      if (!settling) return;
      schedule(0, true);
      if (performance.now() < settleUntil) follow = setTimeout(tick, 250);
    };
    follow = setTimeout(tick, 120);
  };

  map.on('render', () => {
    frames++;
    // Symbols can settle several frames after a move or new data, with no
    // source event to say so. While the map is at rest but still drawing,
    // keep passing (a pass that changes nothing writes nothing, so this
    // stops itself once the drawing settles).
    if (!moving && settling && performance.now() < settleUntil && performance.now() - lastPass > 150) schedule();
  });
  map.on('movestart', () => {
    moving = true;
    settling = false;
    clearTimeout(follow);
    follow = null;
  });
  map.on('moveend', () => {
    moving = false;
    settlingFrom();
    schedule(120, true);
  });
  map.on('idle', () => {
    // Still watch the next frame or two: a forced frame can move a letter
    // just past the edge of what a control leaves clear.
    settling = true;
    settleUntil = Math.max(settleUntil, performance.now() + 1000);
    schedule();
  });
  map.once('load', () => schedule());
  // The rail lines arrive with the routes source; a pass once it reports
  // loaded picks up lines the frame before did not have yet.
  map.on('sourcedata', (e) => {
    if (e.sourceId !== 'routes' || !e.isSourceLoaded) return;
    settlingFrom();
    schedule(80, true);
  });
  // A theme change re-colors the letters along the lines in place; this
  // layer follows.
  map.on('styledata', () => {
    if (!map.getLayer(LAYER) || !map.getLayer(LETTERS)) return;
    for (const name of ['text-color', 'icon-opacity', 'text-opacity']) {
      const now = map.getPaintProperty(LETTERS, name);
      if (JSON.stringify(now) !== JSON.stringify(map.getPaintProperty(LAYER, name))) map.setPaintProperty(LAYER, name, now);
    }
  });
}

// The letters to add: a feature for each rail line on screen with no letter
// drawn on it.
export function placeEdgeLetters(map) {
  const layer = map.getLayer(LETTERS);
  if (!layer || map.getZoom() < layer.minzoom) return [];
  const area = uncovered(map);
  const controls = controlBoxes(map);
  // Read the letters along the lines and the edge letters already placed: a
  // line named by an edge letter must not be proposed again, or the pass can
  // never settle (qa.pending would always have one to place).
  const drawn = map.queryRenderedFeatures({ layers: [LETTERS, LAYER].filter((id) => map.getLayer(id)) });
  const taken = drawn.map((f) => {
    const p = map.project(f.geometry.coordinates);
    return [p.x, p.y];
  });
  // A line is named if one of its letters is on the map and not under a
  // control. The open bands above leave out the gap between the Key and the
  // Live button, where a letter is still readable, so a letter there counts.
  const named = new Set(
    drawn
      .filter((f, i) => {
        const [x, y] = taken[i];
        if (x < 0 || y < 0 || x > map.getContainer().clientWidth || y > map.getContainer().clientHeight) return false;
        return !controls.some((b) => x > b.x0 - RADIUS && x < b.x1 + RADIUS && y > b.y0 - RADIUS && y < b.y1 + RADIUS);
      })
      .map((f) => f.properties.route),
  );
  // Where each unnamed line is on screen, as runs of points inside it.
  const runs = new Map();
  for (const f of map.queryRenderedFeatures({ layers: ['rail'] })) {
    const { route, slot, tier } = f.properties;
    if (named.has(route)) continue;
    const parts = f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates;
    for (const part of parts) {
      for (const run of inside(part.map((c) => map.project(c)).map((p) => [p.x, p.y]), area)) {
        if (!runs.has(route)) runs.set(route, []);
        runs.get(route).push({ ...run, slot: slot ?? 0, tier });
      }
    }
  }
  // One letter per line, on its longest run, in a fixed order so lines
  // entering together on shared track stack the same way each time. A run
  // that has no spot clear of the controls and names gives way to another
  // run of the same line, so the line keeps a letter while it crosses.
  const names = nameLayers(map);
  const out = [];
  for (const route of [...runs.keys()].sort()) {
    const ordered = [...runs.get(route)].sort((a, b) => b.length - a.length);
    let best = null;
    for (const run of ordered) {
      const at = spot(run, taken, (p) => clearAt(map, p, controls, names));
      if (!at) continue;
      if (!best || at.clear || (!best.at.clear && at.gap > best.at.gap)) best = { at, run };
      if (at.clear) break;
    }
    if (!best) continue;
    const { at, run } = best;
    taken.push(at.point);
    const [lng, lat] = map.unproject(at.point).toArray();
    // How far right and down the screen the line is drawn from its track's
    // middle, in line widths (as the build gives for the letters along it).
    const [dx, dy] = at.direction;
    out.push({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [lng, lat] },
      // `rank` 0: the layer shares `rail-bullets`' sort key, and null there is a warning.
      properties: { kind: 'letter', route, tier: run.tier, rank: 0, sx: Math.round(-run.slot * dy * 100) / 100, sy: Math.round(run.slot * dx * 100) / 100 },
    });
  }
  return out;
}

// The stretches of a polyline (screen points) inside the screen, each with
// its length and whether it begins and ends at the screen's edge.
function within([x, y], a) {
  return x >= a.x0 && x <= a.x1 && y >= a.y0 && y <= a.y1;
}

function inside(points, area) {
  const runs = [];
  let run = null;
  const close = (endsAtEdge) => {
    if (run && run.points.length > 1) {
      run.endsAtEdge = endsAtEdge;
      run.length = run.points.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - run.points[i][0], p[1] - run.points[i][1]), 0);
      // A run of no length is a line only touching the area at a point: it has
      // no spot a letter could be read at, so it gets none.
      if (run.length > 0) runs.push(run);
    }
    run = null;
  };
  for (let i = 1; i < points.length; i++) {
    const clip = clipSegment(points[i - 1], points[i], area);
    if (!clip) {
      close(false);
      continue;
    }
    const [a, b, aCut, bCut] = clip;
    if (!run || aCut) {
      close(false);
      run = { points: [a], startsAtEdge: aCut };
    }
    run.points.push(b);
    if (bCut) close(true);
  }
  close(false);
  return runs;
}

// Liang-Barsky: the part of segment a-b inside the rectangle, and whether each
// end was moved to its edge.
function clipSegment(a, b, { x0, y0, x1, y1 }) {
  let t0 = 0;
  let t1 = 1;
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  for (const [p, q] of [[-dx, a[0] - x0], [dx, x1 - a[0]], [-dy, a[1] - y0], [dy, y1 - a[1]]]) {
    if (p === 0) {
      if (q < 0) return null;
    } else {
      const t = q / p;
      if (p < 0) t0 = Math.max(t0, t);
      else t1 = Math.min(t1, t);
    }
  }
  if (t0 > t1) return null;
  return [[a[0] + dx * t0, a[1] + dy * t0], [a[0] + dx * t1, a[1] + dy * t1], t0 > 0, t1 < 1];
}

// Where on a run the letter goes: INSET px in from the edge the run enters
// at, pushed further along while it is within APART px of another letter, a
// control or a name. A run that is short, or touches no edge, gets it in the
// middle. `clear` asks whether a spot is clear of controls and names; the
// best-gap spot is kept as a fallback so a crowded line still gets a letter.
function spot(run, taken, clear) {
  const from = run.startsAtEdge ? 0 : run.endsAtEdge ? run.length : run.length / 2;
  const sign = run.startsAtEdge || !run.endsAtEdge ? 1 : -1;
  const first = run.startsAtEdge || run.endsAtEdge ? INSET : 0;
  const room = Math.max(0, (run.startsAtEdge || run.endsAtEdge ? run.length : run.length / 2) - 4);
  let best = null;
  for (let s = Math.min(first, room / 2); s <= Math.max(room, first); s += STEP) {
    const here = along(run.points, from + sign * s);
    const gap = Math.min(Infinity, ...taken.map((p) => Math.hypot(p[0] - here.point[0], p[1] - here.point[1])));
    if (!best || gap > best.gap) best = { ...here, gap };
    if (gap >= APART && clear(here.point)) return { ...here, clear: true };
  }
  return best && { ...best, clear: false };
}

// The point `s` px along a polyline from its start, and the way it is going
// there (a unit vector), clamped to its ends.
function along(points, s) {
  let left = Math.min(Math.max(s, 0), points.reduce((sum, p, i) => (i ? sum + Math.hypot(p[0] - points[i - 1][0], p[1] - points[i - 1][1]) : 0), 0));
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (left <= d || i === points.length - 1) {
      const t = d ? Math.min(left / d, 1) : 0;
      return { point: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], direction: d ? [(b[0] - a[0]) / d, (b[1] - a[1]) / d] : [1, 0] };
    }
    left -= d;
  }
}
