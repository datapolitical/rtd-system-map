// Go (#400): "help me catch my bus". The controller that sits between Live's data, the opt-in
// location and the page. Chris's picks of 2026-12-11: one short list at the bottom (what is coming,
// which way, when and how far), compact markers on a quiet map for the same vehicles, and nothing
// else: no chips, no stop cards, the search folded to a button until it is tapped.
//
// Privacy (#386, PR #403): the rider's position lives in this module's memory and nowhere else.
// It is not written to the address, history or storage, and no request carries it: the stops the
// relay is asked about come from the map's centre rounded to ~1 km (go.js watchedStops), the
// same thing the map's tile requests already show.
import { bubbles, otherVehicles, sizeMarkers, SECONDARY_MIN_ZOOM, bubbleData, markerOrder, nearestStops, watchedStops, alertsNear, goList, goLine } from './go.js';

const EVERY_MS = 5000;
const ZOOM = 14.5;
const MIN_ZOOM = 13; // the furthest out Go zooms on its own to bring the vehicles into view

export function initGo({ map, live, locate, loadStops, liveCode, streamUrl, els }) {
  const { line, strip, root, control = null, finder = null } = els;
  let run = 0, on = false, timer = null, features = null, watch = null, asked = false;
  let startedLocate = false; // Go itself turned location on (it was off when Go was entered): leaving Go turns it off again
  let picked = null;   // the route the rider tapped in the list: the bus they are catching
  let drawn = '';      // what the list shows now, so an unchanged refresh leaves the page (and a reader's place in it) alone
  let moved = false;   // the rider moved the map themselves: Go no longer reframes it
  let fitted = false;  // the view was framed once around what is coming
  let queued = null;
  let aim = null;      // the zoom Go is easing to: a re-centre made while that ease runs must carry it, or it stops the ease part way (opened at ~z10, #419)
  const schedule = () => { clearTimeout(queued); queued = setTimeout(update, 250); };
  const move = (e) => { if (e?.originalEvent) moved = true; if (on) schedule(); }; // markers are placed in screen space, so a zoom or pan places them again

  const origin = () => (locate.active && locate.lastCentre ? { at: locate.lastCentre, from: 'rider' } : { at: map.getCenter().toArray(), from: 'map' });

  function predictions(now) {
    const state = watch?.state() ?? null;
    return state && liveCode.fresh(state, now) ? state : null;
  }

  // The rider's dot is a map layer drawn over everything; under Go it sits beneath the markers so a heading pointer is never hidden by it.
  const DOT = ['my-location-halo', 'my-location-dot'];
  function dotUnderPills() {
    try {
      const ids = map.getStyle?.()?.layers?.map((l) => l.id) ?? [];
      const first = ids.findIndex((id) => id.startsWith('live-go-'));
      if (first < 0) return;
      for (const id of DOT) if (ids.indexOf(id) > first) map.moveLayer(id, ids[first]);
    } catch { /* a style change in flight: the next update tries again */ }
  }

  function update() {
    if (!on || !features) return;
    dotUnderPills();
    live.go.quiet(true); // again on every refresh: a new drawing or style has its own layers
    const o = origin();
    const now = Date.now();
    const near = nearestStops(features, o.at);
    watch?.watch(watchedStops(features, map.getCenter().toArray()));
    const state = predictions(now);
    const list = bubbles({ vehicles: live.go.vehicles(), origin: o.at, nearIds: near.map((s) => s.id), predictions: state?.stops ?? null, nowS: now / 1000 });
    if (picked != null && !list.some((b) => b.route === picked)) picked = null; // the picked bus has gone by
    const order = markerOrder(list, picked);
    const alerts = alertsNear(live.go.alerts(), o.at).length;
    const why = o.from === 'map' ? (locate.denied ? 'Location denied, so this is from the map centre' : 'Location is off, so this is from the map centre') : '';
    drawList(goList({ order, from: o.from, alerts, why, stop: near[0] ?? null }), goLine({ from: o.from, heading: list.length, alerts }));
    pad();
    if (!fitted && !moved && padded && order.length && !map.isMoving?.()) { // framed once the opening ease has landed, not against its half-way zoom
       fitted = true; if (fit(order, o)) return; } // the move it starts places the markers
    // Every other vehicle in view gets a smaller, fainter marker after the main ones (never a place a main marker wants).
    const view = map.getBounds?.();
    const others = (map.getZoom?.() ?? Infinity) < SECONDARY_MIN_ZOOM ? [] : otherVehicles({ vehicles: live.go.vehicles(), origin: o.at, taken: new Set(list.map((b) => b.id)), inView: (at) => !view || view.contains(at) });
    const pills = sizeMarkers([...order, ...others]);
    live.go.draw(bubbleData(pills));
  }

  // The list: a heading, a row a route (its marker's badge, which way it is going, when, how far) and a foot line.
  // A row is a button: tapping it says "this is the one I'm catching", which puts it first and draws its marker larger.
  function drawList(view, words) {
    const key = JSON.stringify([view, picked, view.rows.map((r) => live.go.fill(r.route))]);
    line.textContent = words; // the same news in one sentence, for a screen reader (the list itself is not announced every refresh)
    if (key === drawn) return;
    drawn = key;
    const held = strip.contains(document.activeElement) ? document.activeElement.dataset?.route : null;
    const panel = document.createElement('div'); panel.className = 'go-panel';
    const title = document.createElement('h2'); title.textContent = view.title;
    panel.append(title);
    if (view.rows.length) {
      const ul = document.createElement('ul'); ul.className = 'go-rows';
      for (const row of view.rows) {
        const li = document.createElement('li');
        const b = document.createElement('button'); b.type = 'button'; b.dataset.route = row.route;
        const mine = row.route === picked;
        b.setAttribute('aria-pressed', String(mine));
        if (mine) li.className = 'mine';
        const badge = document.createElement('span'); badge.className = 'go-badge'; badge.textContent = row.route;
        const fill = live.go.fill(row.route); if (fill) badge.style.background = fill;
        const way = document.createElement('span'); way.className = 'way'; way.textContent = row.way;
        const when = document.createElement('span'); when.className = 'when'; when.textContent = row.when;
        if (row.est) { const s = document.createElement('small'); s.textContent = ' est.'; when.append(s); }
        const far = document.createElement('span'); far.className = 'far'; far.textContent = row.far;
        b.append(badge, way, when, far);
        b.addEventListener('click', () => { picked = mine ? null : row.route; update(); });
        li.append(b); ul.append(li);
      }
      panel.append(ul);
    }
    if (view.foot) { const foot = document.createElement('p'); foot.className = 'go-foot'; foot.textContent = view.foot; panel.append(foot); }
    strip.replaceChildren(panel);
    strip.hidden = false;
    line.classList.add('sr'); // the list says it now; the line stays for screen readers
    if (held != null) [...strip.querySelectorAll('button')].find((x) => x.dataset.route === held)?.focus();
    if (strip.offsetHeight) root.style.setProperty('--go-lift', `${strip.offsetHeight + 10}px`); // the locate button rides above the list
  }

  // The mode switch at the top and the list at the bottom hide part of the map. Once the list is drawn the map is
  // padded by them, so the rider (and what is heading their way) sits in the clear middle. Set once per entry.
  // Measured again on every refresh: the list is short until the first vehicles arrive, and the switch drops a row
  // while the search is open. Markers always keep to the band as it is now; the map itself is padded (and the rider
  // centred again, unless they have moved it) only when the list's height changes.
  let padded = false, band = null, padFor = null; // band: [top, bottom] screen rows clear of the mode switch and the list
  function pad() {
    if (!on || strip.hidden) return;
    const box = map.getContainer().getBoundingClientRect();
    const top = Math.round(Math.max(0, (control?.getBoundingClientRect().bottom ?? box.top) - box.top + 8));
    const bottom = Math.round(Math.max(0, box.bottom - strip.getBoundingClientRect().top + 8));
    if (!(top + bottom > 0) || top + bottom > box.height * 0.8) return;
    band = [top + 2, box.height - bottom - 2];
    if (padFor === bottom) return;
    if (padFor != null && root.classList.contains('go-search')) return; // the keyboard is up: the map is not moved under it
    padFor = bottom; padded = true;
    map.setPadding({ top, bottom, left: 0, right: 0 });
    // Centre on the rider again inside the padded view, through locate so the address guard (S3) knows this centre.
    if (locate.active && locate.lastCentre && !moved) locate.start(aim == null ? {} : { zoom: aim });
  }

  // Framed once, when the first vehicles arrive: zoomed out just far enough that each route's marker is in the clear
  // band around the rider (never further than MIN_ZOOM). The centre is the rider's, or stays the map's. True if it moved the map.
  function fit(order, o) {
    const box = map.getContainer().getBoundingClientRect();
    const here = map.project(o.at);
    const up = Math.max(40, (band[1] - band[0]) / 2 - 16), side = Math.max(40, box.width / 2 - 40);
    let scale = 1;
    for (const b of order.slice(0, 4)) {
      const q = map.project(b.at), dx = Math.abs(q.x - here.x), dy = Math.abs(q.y - here.y);
      if (dy > up) scale = Math.min(scale, up / dy);
      if (dx > side) scale = Math.min(scale, side / dx);
    }
    if (!(scale < 1)) return false;
    const zoom = Math.max(MIN_ZOOM, map.getZoom() + Math.log2(Math.max(scale, 0.05)));
    if (!(zoom < map.getZoom() - 0.05)) return false;
    aim = zoom;
    if (o.from === 'rider') locate.start({ zoom }); else map.easeTo({ zoom }, { locate: true });
    return true;
  }

  // The search is one round button in Go; it opens to the full field while it has the focus.
  // The switch moves down a row while it is open, so the markers are placed again each time.
  const searchIn = () => { root.classList.add('go-search'); schedule(); };
  const searchOut = () => setTimeout(() => { if (!finder?.contains(document.activeElement)) { root.classList.remove('go-search'); if (on) schedule(); } }, 0);

  async function enter({ ask = true } = {}) {
    if (on) return;
    on = true;
    const mine = ++run;
    root.classList.add('go');
    finder?.addEventListener('focusin', searchIn); finder?.addEventListener('focusout', searchOut);
    line.classList.remove('sr');
    line.hidden = false;
    line.textContent = 'Go: finding what is heading your way…';
    // Entering Go is the rider's own action: location starts (the browser asks once) only if it is
    // not on already and Go has not asked before; denied or off, Go works from the map centre.
    // A link that opens in Go (ask false) keeps its own view and asks nothing.
    moved = !ask; fitted = false; aim = null;
    if (ask) {
      if (locate.active || !asked) { asked = true; startedLocate = !locate.active; aim = Math.max(map.getZoom(), ZOOM); locate.start({ zoom: aim }); }
      if (!locate.active && map.getZoom() < ZOOM) { aim = ZOOM; map.easeTo({ zoom: ZOOM }, { locate: true }); }
    }
    try {
      features ??= (await loadStops()).features;
    } catch {
      // Back to a clean off state, so tapping Go again retries.
      if (mine === run && on) { exit(); line.hidden = false; line.textContent = 'Go can’t read the stop list right now. Tap Go to try again.'; }
      return;
    }
    if (!on || mine !== run) return; // left Go while the stop list loaded
    live.go.fade(true);
    watch ??= liveCode.watcher(streamUrl, { changed: () => { if (on) update(); } });
    timer = setInterval(update, EVERY_MS);
    map.on('movestart', move); map.on('moveend', move);
    try {
      update();
    } catch {
      // Never left half on: back to a clean off state, so tapping Go again retries.
      if (mine === run && on) { exit(); line.hidden = false; line.textContent = 'Go couldn’t start. Tap Go to try again.'; }
    }
  }

  function exit() {
    if (!on) return;
    on = false;
    run++;
    clearInterval(timer); clearTimeout(queued);
    map.off('movestart', move); map.off('moveend', move);
    finder?.removeEventListener('focusin', searchIn); finder?.removeEventListener('focusout', searchOut);
    watch?.watch([]);
    live.go.clear(); // also puts the quiet map back
    // Location that Go turned on goes off with it: Network and Live are left as they were. Location the rider had on
    // already stays on. Unless the browser refused, the next tap on Go may ask again.
    if (startedLocate && locate.active) locate.off();
    startedLocate = false;
    if (!locate.active && !locate.denied) asked = false;
    root.classList.remove('go', 'go-search');
    try { for (const id of DOT) if (map.getLayer?.(id)) map.moveLayer(id); } catch { /* style changing */ }
    if (padded) map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 });
    padded = false; band = null; padFor = null;
    line.hidden = true; line.textContent = ''; line.classList.remove('sr');
    strip.hidden = true; strip.replaceChildren();
    root.style.removeProperty('--go-lift');
    picked = null; drawn = '';
  }

  return { enter, exit, update, get on() { return on; } };
}
