// Go (#400): "help me catch my bus". The controller that sits between Live's data, the opt-in
// location and the page. Chris's picks of 2026-12-11: one short list at the bottom (what is coming,
// which way, when and how far), compact markers on a quiet map for the same vehicles, and nothing
// else: no chips, no stop cards, the search folded to a button until it is tapped.
//
// Privacy (#386, PR #403): the rider's position lives in this module's memory and nowhere else.
// It is not written to the address, history or storage, and no request carries it: the stops the
// relay is asked about come from the map's centre rounded to ~1 km (go.js watchedStops), the
// same thing the map's tile requests already show.
import { bubbles, restVehicles, sizeMarkers, bubbleData, markerOrder, stopGrid, nearestStopsIn, watchedStops, alertsNear, distanceM, goList, goLine, riderStop } from './go.js';
import { positionsState } from './live-state.js';

// Build a Directions link to Google Maps (or Apple Maps on Apple devices) for a place.
function directionsLink(lat, lon, name) {
  const isApple = /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent);
  const encodedName = encodeURIComponent(name);
  if (isApple) {
    return `https://maps.apple.com/?daddr=${lat},${lon}&dirflg=r&t=m`;
  }
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}&travelmode=transit`;
}

const ZOOM = 14.5;
const MIN_ZOOM = 13; // the furthest out Go zooms on its own to bring the vehicles into view
const MOVE_M = 25;   // the rider (or the map centre) has to move this far before the nearest stops and the main markers are worked out again
const ENTRY_WAIT_MS = 3000; // the one camera move on entry waits this long, at most, for the rider's position and the first vehicles
/** The "Coming toward you" list at the bottom (#468). Hidden for now: it repeats what the markers show, and what it should become is
 * not decided. The code that builds it stays; turn this on (or pass `showList`) to bring it back, with its padding and lifted locate button. */
export const SHOW_LIST = false;

// Smooth in use (DESIGN.md, #469): nothing here runs on a pan or a zoom. Go draws every vehicle of the feed in one source with one
// setData per feed update, off screen too; which get the main marker depends on the rider and the feed, so it is worked out when
// either changes, from Live's own refresh (one timer). What changes with zoom is the layers' zoom ranges (live.js GO_FROM).
export function initGo({ map, live, locate, loadStops, liveCode, streamUrl, els, showList = SHOW_LIST, isOnline = () => globalThis.navigator?.onLine !== false }) {
  const { line, strip, root, control = null, finder = null } = els;
  let run = 0, on = false, features = null, grid = null, watch = null, asked = false;
  let startedLocate = false; // Go itself turned location on (it was off when Go was entered): leaving Go turns it off again
  let picked = null;   // the route the rider tapped in the list: the bus they are catching
  let drawn = '';      // what the list shows now, so an unchanged refresh leaves the page (and a reader's place in it) alone
  let moved = false;   // the rider moved the map themselves: Go no longer reframes it
  let entry = null;    // while Go waits to make its one camera move: { since, rider: it asked for the rider's position }
  let entryPoll = null, unhook = null;
  let seen = -1;       // Live's feed update this one was worked out from
  let dirty = true;    // something the markers depend on changed (predictions, a tapped route)
  let near = [], nearAt = null, nearFrom = null; // the stops near the rider, and where they were worked out
  let lastAt = null;   // where the rider (or the map centre) was when the markers were last worked out
  let centre = null;   // the map's centre as it was when the map last stopped (the origin when location is off)
  let watchKey = '';
  let openedAt = 0;    // when Go was entered: the wait before an empty feed is called unavailable is counted from here
  let shownKey = '';   // the positions state last drawn, so the line ages from current to stale with no feed update

  const origin = () => (locate.active && locate.lastCentre ? { at: locate.lastCentre, from: 'rider' } : { at: centre ?? map.getCenter().toArray(), from: 'map' });

  function predictions(now) {
    const state = watch?.state() ?? null;
    return state && liveCode.fresh(state, now) ? state : null;
  }
  // The stops the relay is asked about come from the map's centre rounded to ~1 km: asked again only when that rounded place changes.
  function watchAround() {
    if (!features || !watch) return;
    const c = map.getCenter().toArray(), key = `${Math.round(c[0] * 100)},${Math.round(c[1] * 100)}`;
    if (key === watchKey) return;
    watchKey = key;
    watch.watch(watchedStops(features, c));
  }

  // What the markers are made from: the vehicles of the feed, the rider (or the map centre) and RTD's predictions. No camera.
  function compute() {
    const o = origin(), now = Date.now();
    if (nearAt == null || nearFrom !== o.from || distanceM(nearAt, o.at) > MOVE_M) { near = nearestStopsIn(grid, o.at); nearAt = o.at; nearFrom = o.from; }
    const state = predictions(now);
    const vehicles = live.go.vehicles();
    const list = bubbles({ vehicles, origin: o.at, nearIds: near.map((s) => s.id), predictions: state?.stops ?? null, nowS: now / 1000 });
    if (picked != null && !list.some((b) => b.route === picked)) picked = null; // the picked bus has gone by
    // The feed's own timestamp says whether these last positions may still be read as live (#1019),
    // and the feed's own trouble (a dropped connection, a failing vehicle feed) says it at once (#1142).
    return { o, now, list, vehicles, order: markerOrder(list, picked), positions: positionsState(live.go.feedAt(), now, now - openedAt, !isOnline(), live.go.trouble()) };
  }

  function update() {
    if (!on || !features) return;
    const { o, list, vehicles, order, positions } = compute();
    const current = positions.state === 'current';
    seen = live.go.version(); dirty = false; lastAt = o.at; shownKey = positionsKey(positions);
    const alerts = current ? alertsNear(live.go.alerts(), o.at).length : 0;
    if (showList) {
      const why = o.from === 'map' ? (locate.denied ? 'Location denied, so this is from the map centre' : 'Location is off, so this is from the map centre') : '';
      drawList(goList({ order, from: o.from, alerts, why, stop: near[0] ?? null, live: positions }), goLine({ from: o.from, heading: list.length, alerts, live: positions }));
      pad();
    } else {
      line.textContent = goLine({ from: o.from, heading: list.length, alerts, live: positions }); // one sentence, for a screen reader while it is current
      line.classList.toggle('sr', current); // a feed that isn't current is said on the screen too, not only announced
    }
    // Every vehicle of the feed gets a marker, the ones heading the rider's way the main one; one setData, off screen too.
    live.go.draw(bubbleData(sizeMarkers([...order, ...restVehicles({ vehicles, taken: new Set(order.map((b) => b.id)) })], riderStop(near)), { stale: !current })); // gold ring only at one clear stop (#535)
  }

  const positionsKey = (p) => `${p.state}:${p.state === 'stale' ? Math.floor(p.age / 60) : p.state === 'offline' && p.age != null ? 'last' : ''}`;

  // Called at the end of every Live refresh (every 5 s, and on each feed message): only what really changed is worked out again.
  function tick() {
    if (!on || !features) return;
    const now = Date.now(), positions = positionsState(live.go.feedAt(), now, now - openedAt, !isOnline(), live.go.trouble());
    if (dirty || live.go.version() !== seen || lastAt == null || distanceM(origin().at, lastAt) > MOVE_M || positionsKey(positions) !== shownKey) update();
    entryStep();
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
    // Directions link for "From here" (map centre) panel (DESIGN.md: place, stop, and "From here" panels have a Directions link)
    if (view.from === 'map') {
      const centre = map.getCenter().toArray();
      const directions = document.createElement('a');
      directions.className = 'link';
      directions.href = directionsLink(centre[1], centre[0], 'Map centre');
      directions.target = '_blank';
      directions.rel = 'noopener';
      directions.innerHTML = 'Directions<svg viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M8 4.5H4.5v11h11V12M11 4.5h4.5V9M15.5 4.5 9 11"/></svg><span class="sr"> (opens in a new tab)</span>';
      panel.append(directions);
    }
    strip.replaceChildren(panel);
    strip.hidden = false;
    line.classList.add('sr'); // the list says it now; the line stays for screen readers
    if (held != null) [...strip.querySelectorAll('button')].find((x) => x.dataset.route === held)?.focus();
    if (strip.offsetHeight) root.style.setProperty('--go-lift', `${strip.offsetHeight + 10}px`); // the locate button rides above the list
  }

  // The mode switch at the top (and the list at the bottom, when it is shown) hide part of the map: the map is padded by them, so the
  // rider (and what is heading their way) sits in the clear middle. Entry pads it in its one camera move (below); with the list
  // shown, its height can change later, and the map is padded again then.
  let padded = false, band = null, padFor = null; // band: [top, bottom] screen rows clear of the mode switch and the list
  const clear = () => {
    const box = map.getContainer().getBoundingClientRect();
    const top = Math.round(Math.max(0, (control?.getBoundingClientRect().bottom ?? box.top) - box.top + 8));
    const bottom = showList && !strip.hidden ? Math.round(Math.max(0, box.bottom - strip.getBoundingClientRect().top + 8)) : 0;
    return { box, top, bottom, ok: top + bottom > 0 && top + bottom <= box.height * 0.8 };
  };
  function pad() { // the list's height changed: pad again, and centre on the rider again inside it
    if (!on || strip.hidden || !padded) return;
    const { box, top, bottom, ok } = clear();
    if (!ok) return;
    band = [top + 2, box.height - bottom - 2];
    if (padFor === bottom) return;
    if (padFor != null && root.classList.contains('go-search')) return; // the keyboard is up: the map is not moved under it
    padFor = bottom;
    map.setPadding({ top, bottom, left: 0, right: 0 });
    if (locate.active && locate.lastCentre && !moved) locate.start({});
  }

  // The zoom that puts each of the nearest routes' markers in the clear band around the rider (never further out than MIN_ZOOM), measured at
  // the zoom Go is heading for: offsets scale with 2^zoom, so the camera need not be there yet.
  function fitZoom(order, o, aim) {
    const { box } = clear();
    const here = map.project(o.at), k = 2 ** (aim - map.getZoom());
    const up = Math.max(40, (band[1] - band[0]) / 2 - 16), side = Math.max(40, box.width / 2 - 40);
    let scale = 1;
    for (const b of order.slice(0, 4)) {
      const q = map.project(b.at), dx = Math.abs(q.x - here.x) * k, dy = Math.abs(q.y - here.y) * k;
      if (dy > up) scale = Math.min(scale, up / dy);
      if (dx > side) scale = Math.min(scale, side / dx);
    }
    const zoom = Math.max(MIN_ZOOM, aim + Math.log2(Math.max(scale, 0.05)));
    return scale < 1 && zoom < aim - 0.05 ? zoom : aim;
  }

  // Entering Go makes ONE camera move: centre, zoom and padding together, with everything known before it starts. It waits (at most
  // ENTRY_WAIT_MS) for the rider's position and the first vehicles, so the opening frame fits the nearest ones.
  function entryStep() {
    if (!entry || !on || !features) return;
    const waiting = entry.rider && !locate.lastCentre && !locate.denied;
    if ((live.go.version() > 0 && !waiting) || Date.now() - entry.since > ENTRY_WAIT_MS) commit();
  }
  function commit() {
    const { ask, rider } = entry;
    entry = null; clearTimeout(entryPoll);
    const { top, bottom, box, ok } = clear();
    const padding = ok ? { top, bottom, left: 0, right: 0 } : undefined;
    if (ok) { band = [top + 2, box.height - bottom - 2]; padded = true; padFor = bottom; }
    let zoom = null;
    if (ask && !moved) {
      const c = compute();
      const aim = Math.max(map.getZoom(), ZOOM);
      zoom = ok && c.order.length ? fitZoom(c.order, c.o, aim) : aim;
    }
    const extra = { ...(zoom != null ? { zoom } : {}), ...(padding ? { padding } : {}) };
    if (!Object.keys(extra).length) return;
    // #522: the rider's first fix may arrive after this entry move (the permission
    // prompt is answered, then GPS resolves — routinely slower than ENTRY_WAIT_MS
    // on iOS Safari). Going through locate.start even with no fix yet clears its
    // hold and arms this zoom, so the late fix itself centres and zooms on the
    // rider. Denied/unavailable keeps the plain move to the map centre instead.
    if (zoom != null && rider && !locate.denied) locate.start(extra);
    else map.easeTo(extra, { locate: true });
  }

  // The search is one round button in Go; it opens to the full field while it has the focus.
  const searchIn = () => { root.classList.add('go-search'); };
  const searchOut = () => setTimeout(() => { if (!finder?.contains(document.activeElement)) root.classList.remove('go-search'); }, 0);
  // Escape with nothing left in the box folds it back to the round button, as Tab away does.
  function dismissSearch() {
    if (!on) return;
    root.classList.remove('go-search');
    finder?.querySelector('input')?.blur();
  }
  const flag = (e) => { if (e?.originalEvent) moved = true; };
  const settle = () => { if (!on) return; centre = map.getCenter().toArray(); watchAround(); if (!entry) tick(); };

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
    moved = !ask; seen = -1; dirty = true; lastAt = null; nearAt = null; watchKey = ''; shownKey = ''; centre = map.getCenter().toArray(); openedAt = Date.now();
    entry = { since: Date.now(), ask, rider: false };
    if (ask && (locate.active || !asked)) { asked = true; startedLocate = !locate.active; entry.rider = true; locate.start({ hold: true }); } // asks; Go itself moves the camera, once
    try {
      if (!features) { features = (await loadStops()).features; grid = stopGrid(features); }
    } catch {
      // Back to a clean off state, so tapping Go again retries.
      if (mine === run && on) { exit(); line.hidden = false; line.textContent = 'Go can’t read the stop list right now. Tap Go to try again.'; }
      return;
    }
    if (!on || mine !== run) return; // left Go while the stop list loaded
    live.go.fade(true);
    live.go.quiet(true); // once: install() steps back any drawing or style added later
    watch ??= liveCode.watcher(streamUrl, { changed: () => { if (on) { dirty = true; update(); } } });
    unhook = live.go.onRefresh(tick);
    map.on('movestart', flag); map.on('moveend', settle);
    try {
      watchAround();
      update();
      const poll = () => { entryPoll = setTimeout(() => { if (entry) { entryStep(); if (entry) poll(); } }, 200); };
      entryStep();
      if (entry) poll();
    } catch {
      // Never left half on: back to a clean off state, so tapping Go again retries.
      if (mine === run && on) { exit(); line.hidden = false; line.textContent = 'Go couldn’t start. Tap Go to try again.'; }
    }
  }

  function exit() {
    if (!on) return;
    on = false;
    run++;
    clearTimeout(entryPoll); entry = null;
    unhook?.(); unhook = null;
    map.off('movestart', flag); map.off('moveend', settle);
    finder?.removeEventListener('focusin', searchIn); finder?.removeEventListener('focusout', searchOut);
    watch?.watch([]); watchKey = '';
    live.go.clear(); // also puts the quiet map back
    // Location that Go turned on goes off with it: Network and Live are left as they were. Location the rider had on
    // already stays on. Unless the browser refused, the next tap on Go may ask again.
    if (startedLocate && locate.active) locate.off();
    startedLocate = false;
    if (!locate.active && !locate.denied) asked = false;
    root.classList.remove('go', 'go-search');
    if (padded) map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 });
    padded = false; band = null; padFor = null;
    line.hidden = true; line.textContent = ''; line.classList.remove('sr');
    strip.hidden = true; strip.replaceChildren();
    root.style.removeProperty('--go-lift');
    picked = null; drawn = ''; shownKey = '';
  }

  return { enter, exit, update, dismissSearch, get on() { return on; } };
}
