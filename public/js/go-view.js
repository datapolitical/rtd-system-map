// Go (#400): "help me catch my bus". The controller that sits between Live's data, the opt-in
// location and the page: a top line, chips for the vehicles heading toward the rider, bubbles on
// the map (drawn by live.js's layers) and a strip of the nearest stops with their next departures.
//
// Privacy (#386, PR #403): the rider's position lives in this module's memory and nowhere else.
// It is not written to the address, history or storage, and no request carries it: the stops the
// relay is asked about come from the map's centre rounded to ~1 km (go.js watchedStops), the
// same thing the map's tile requests already show.
import { bubbles, declutter, bubbleData, bubbleText, nearestStops, watchedStops, alertsNear, goLine, distanceText, arrival } from './go.js';

const EVERY_MS = 5000;
const STRIP_EVERY_MS = 15000;
const ZOOM = 14.5;

export function initGo({ map, live, locate, loadStops, loadDepartures, liveCode, streamUrl, els, look = {} }) {
  const { line, chips, strip, root } = els;
  // PROTOTYPE (go-refine): `look.layout` is 'now' (today's banner, chips and cards), 'list' (one panel of what is
  // coming), 'bare' (one line) or 'stop' (the nearest stop's card); `look.quiet` steps the network back; `look.marks`
  // 'small' draws every vehicle heading this way, compact, the soonest at full size; `look.search` false hides search.
  const layout = look.layout ?? 'now', calm = layout !== 'now', small = look.marks === 'small';
  const classes = ['go', ...(calm ? ['go-calm', `go-${layout}`] : []), ...(look.search === false ? ['go-nosearch'] : [])];
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const badge = (route) => { const b = el('span', 'go-badge', route); const fill = live.go.fill?.(route); if (fill) b.style.background = fill; return b; };
  // A card drawn before Live had its colours keeps its badges in step once they are known.
  const tint = () => { for (const b of strip.querySelectorAll?.('.go-badge') ?? []) { const fill = live.go.fill?.(b.textContent); if (fill) b.style.background = fill; } };
  let lastPills = [], run = 0, on = false, timer = null, stripTimer = null, features = null, watch = null, asked = false, near = [], nearKey = '', drawing = 0;
  const move = () => { if (on) schedule(); }; // pills are decluttered in screen space, so a zoom or pan redraws them
  let queued = null;
  const schedule = () => { clearTimeout(queued); queued = setTimeout(update, 250); };

  const origin = () => (locate.active && locate.lastCentre ? { at: locate.lastCentre, from: 'rider' } : { at: map.getCenter().toArray(), from: 'map' });

  function predictions(now) {
    const state = watch?.state() ?? null;
    return state && liveCode.fresh(state, now) ? state : null;
  }

  // The rider's dot is a map layer drawn over everything; under Go it sits beneath the pills so a pill's heading tip is never hidden by it.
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
    if (look.quiet) live.go.quiet?.(true); // again on each refresh: a swapped drawing has its own layers
    const o = origin();
    const now = Date.now();
    near = nearestStops(features, o.at);
    watch?.watch(watchedStops(features, map.getCenter().toArray()));
    const state = predictions(now);
    let list = bubbles({ vehicles: live.go.vehicles(), origin: o.at, nearIds: near.map((s) => s.id), predictions: state?.stops ?? null, nowS: now / 1000 });
    if (layout === 'stop' && near[0]) { // the nearest stop's own routes only
      const serves = new Set(String(near[0].routes).split(/[,\s]+/).filter(Boolean));
      if (serves.size) list = list.filter((b) => serves.has(String(b.route)));
    }
    if (small) list = [...soonestEach(list), ...list.filter((b) => !soonestEach(list).includes(b))]; // every route gets its marker before any route gets a second
    const rider = map.project(o.at);
    lastPills = declutter(list, (at) => { const q = map.project(at); return [q.x, q.y]; }, { avoid: [rider.x, rider.y], band, ...(small ? { most: 6, oneEach: false, small: 0.8 } : {}) },
      (at, dx, dy) => { const q = map.project(at), u = map.unproject([q.x + dx, q.y + dy]); return [u.lng, u.lat]; });
    live.go.draw(bubbleData(lastPills));
    const alerts = alertsNear(live.go.alerts(), o.at).length;
    const why = o.from === 'map' ? (locate.denied ? ' · location denied, so this is from the map centre' : ' · location is off, so this is from the map centre') : '';
    line.textContent = goLine({ from: o.from, heading: list.length, alerts }) + why;
    line.hidden = false;
    chips.replaceChildren(...list.slice(0, 3).map((b, i) => { const li = document.createElement('li'); li.textContent = bubbleText(b); if (i === 0) li.className = 'first'; return li; }),
      ...(list.length > 3 ? [Object.assign(document.createElement('li'), { textContent: `+${list.length - 3} more` })] : []));
    chips.hidden = calm || list.length === 0;
    if (layout === 'list') drawList(list); else if (layout === 'bare') drawBar(list); else if (calm) tint();
    const key = near.map((s) => s.id).join(',');
    if (key !== nearKey) { nearKey = key; void drawStrip(); }
  }

  // One panel: what is coming toward the rider, soonest first, each with the badge its marker wears on the map.
  // The first row is the soonest: the bus the rider is most likely catching, and the larger marker on the map.
  function drawList(list) {
    const panel = el('div', 'go-panel');
    panel.append(el('h2', null, list.length ? 'Coming toward you' : 'Nothing is heading this way right now'));
    const rows = el('ul', 'go-rows'), each = soonestEach(list);
    for (const [i, b] of each.slice(0, 4).entries()) {
      const a = arrival(b), li = el('li', i === 0 ? 'mine' : null), when = el('span', 'when', a.when);
      if (a.est) when.append(el('small', null, ' est.'));
      li.append(badge(a.route), el('span', 'to', a.way), when, el('span', 'far', a.far));
      rows.append(li);
    }
    if (list.length) panel.append(rows);
    const more = list.length - Math.min(4, each.length);
    if (more > 0) panel.append(el('p', 'go-foot', `+${more} more on the map`));
    else if (near[0]) panel.append(el('p', 'go-foot', `Nearest stop: ${near[0].name} · ${distanceText(near[0].dist)}`));
    settle(panel);
  }
  // A route's soonest vehicle only: its later ones are on the map.
  const soonestEach = (list) => { const seen = new Set(); return list.filter((b) => (seen.has(b.route) ? false : seen.add(b.route))); };
  // One line: the next few, as badges and minutes, as many as fit; the map has the rest.
  function drawBar(list) {
    const each = soonestEach(list);
    for (let n = Math.min(3, each.length); n >= 0; n--) {
      const bar = el('div', 'go-bar');
      if (!list.length) bar.append(el('span', 'none', 'Nothing is heading this way right now'));
      for (const b of each.slice(0, n)) { const a = arrival(b), item = el('span', 'item'); item.append(badge(a.route), el('span', null, a.when), ...(a.est ? [el('small', null, 'est.')] : [])); bar.append(item); }
      if (list.length > n && list.length) bar.append(el('span', 'more', `+${list.length - n}`));
      settle(bar);
      if (n <= 1 || bar.scrollWidth <= bar.clientWidth) break;
    }
  }
  function settle(node) {
    strip.replaceChildren(node);
    strip.hidden = false;
    pad();
    if (strip.offsetHeight) root.style.setProperty('--go-lift', `${strip.offsetHeight + 10}px`);
  }

  // Zoom needed so every pill drawn, and room for their words, fit the clear band around the rider; none if they already do.
  function fitZoom(box, top, bottom, from) {
    const rider = map.project(from);
    const up = (box.height - top - bottom) / 2 - 34, side = Math.max(60, box.width / 2 - 190); // a pill's words run ~170 px beside it
    let scale = 1;
    for (const b of lastPills) {
      const q = map.project(b.at), dx = Math.abs(q.x - rider.x), dy = q.y - rider.y;
      if (dy < 0 && -dy > up) scale = Math.min(scale, up / -dy);
      if (dy > 0 && dy > up) scale = Math.min(scale, up / dy);
      if (dx > side) scale = Math.min(scale, side / dx);
    }
    return scale < 1 ? { zoom: Math.max(13, map.getZoom() + Math.log2(Math.max(scale, 0.05))) } : {};
  }

  // The strip along the bottom and the top line over the map hide the part of the screen the rider would sit in.
  // Once both are drawn the map is padded by them, so the rider (and what is heading their way) sits in the clear
  // middle. Set once per entry: a later pan is never fought.
  let padded = false, band = null; // [top, bottom] screen rows clear of the chips and the strip, once padded
  function pad() {
    if (padded || !on || strip.hidden || line.hidden) return;
    const box = map.getContainer().getBoundingClientRect();
    const stack = (calm ? [els.control].filter(Boolean) : [line, chips].filter((e) => !e.hidden)).map((e) => e.getBoundingClientRect().bottom);
    if (!stack.length) return;
    const top = Math.max(0, Math.max(...stack) - box.top + 8);
    const bottom = Math.max(0, box.bottom - strip.getBoundingClientRect().top + 8);
    if (!(top + bottom > 0) || top + bottom > box.height * 0.8) return;
    padded = true;
    band = [top + 14, box.height - bottom - 14];
    map.setPadding({ top, bottom, left: 0, right: 0 });
    // Centre on the rider again inside the padded view, through locate so the address guard (S3) knows this centre,
    // zoomed out once if the nearest pills (and the words beside them) would not fit the clear band.
    if (locate.active && locate.lastCentre) locate.start(fitZoom(box, top, bottom, locate.lastCentre));
    else { // From here: the map centre is the origin; only the zoom changes, never the centre
      const z = fitZoom(box, top, bottom, map.getCenter().toArray()).zoom;
      if (z) map.easeTo({ zoom: z }, { locate: true });
    }
    schedule(); // redraw the pills inside the clear band
  }

  async function drawStrip() {
    if (layout === 'list' || layout === 'bare') return; // their panel is drawn with the vehicles, in update()
    const mine = ++drawing;
    const { code, source } = await loadDepartures();
    if (!on) return;
    const now = Date.now();
    const state = predictions(now);
    const cards = await Promise.all(near.slice(0, layout === 'stop' ? 3 : near.length).map(async (s) => {
      let next = null;
      try {
        const { index, records, ids } = await source.stops({ stops: [s.id] });
        const trips = state && ids.length ? await source.trips(ids).catch(() => null) : null;
        if (records.length) next = code.upcoming(records, index, code.clockIn(new Date(now), index.tz), { each: 1, within: 120, live: state && trips ? liveCode.liveFor(state, ids, trips, index, now) : null });
      } catch { next = null; }
      return { s, next };
    }));
    if (!on || mine !== drawing) return;
    strip.replaceChildren(...cards.map(({ s, next }) => {
      const card = document.createElement('div'); card.className = 'go-card';
      const name = document.createElement('b'); name.textContent = s.name;
      const where = document.createElement('span'); where.className = 'where';
      where.textContent = [distanceText(s.dist), s.heading].filter(Boolean).join(' · ');
      const ul = document.createElement('ul');
      for (const row of (next?.rows ?? []).slice(0, 3)) {
        const li = document.createElement('li');
        const r = document.createElement('span');
        if (calm) r.append(badge(row.name), el('span', 'to', row.headsign ?? '')); else r.textContent = `${row.name}${row.headsign ? ` ${row.headsign}` : ''}`;
        const t = document.createElement('span'); t.textContent = code.timeText(row.times[0]); if (!row.times[0].live) t.className = 'est';
        li.append(r, t); ul.append(li);
      }
      if (!ul.children.length) { const li = document.createElement('li'); li.textContent = next ? 'No more departures in two hours' : 'Departures aren’t loading'; ul.append(li); }
      const foot = document.createElement('span'); foot.className = 'where'; foot.textContent = next?.live ? 'Minutes live · clock times scheduled' : 'Scheduled times';
      card.append(name, where, ul, foot);
      return card;
    }));
    strip.hidden = cards.length === 0;
    if (cards.length === 0) strip.replaceChildren();
    pad();
    // The locate stack is lifted clear of the strip by --go-lift (index.html), but a card's
    // height varies (a wrapped headsign, three rows): a fixed lift left the locate button and
    // its pill sitting on the first card's title. Lift by the strip's own height instead.
    if (cards.length && strip.offsetHeight) root.style.setProperty('--go-lift', `${strip.offsetHeight + (calm ? 10 : 16)}px`);
    else root.style.removeProperty('--go-lift');
  }

  async function enter({ ask = true } = {}) {
    if (on) return;
    on = true;
    const mine = ++run;
    root.classList.add(...classes);
    line.hidden = false;
    line.textContent = 'Go: finding what is heading your way…';
    // Entering Go is the rider's own action: location starts (the browser asks once) only if it is
    // not on already and Go has not asked before; denied or off, Go works from the map centre.
    // A link that opens in Go (ask false) keeps its own view and asks nothing.
    if (ask) {
      if (locate.active || !asked) { asked = true; locate.start({ zoom: Math.max(map.getZoom(), ZOOM) }); }
      if (!locate.active && map.getZoom() < ZOOM) map.easeTo({ zoom: ZOOM }, { locate: true });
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
    if (look.quiet) live.go.quiet?.(true);
    watch ??= liveCode.watcher(streamUrl, { changed: () => { if (on) update(); } });
    update();
    timer = setInterval(update, EVERY_MS);
    stripTimer = setInterval(() => { if (on) void drawStrip(); }, STRIP_EVERY_MS);
    map.on('moveend', move);
  }

  function exit() {
    if (!on) return;
    on = false;
    run++;
    clearInterval(timer); clearInterval(stripTimer); clearTimeout(queued);
    map.off('moveend', move);
    watch?.watch([]);
    live.go.quiet?.(false);
    live.go.clear();
    root.classList.remove(...classes);
    try { for (const id of DOT) if (map.getLayer?.(id)) map.moveLayer(id); } catch { /* style changing */ }
    if (padded) { padded = false; band = null; map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 }); }
    line.hidden = true; line.textContent = '';
    chips.hidden = true; chips.replaceChildren();
    strip.hidden = true; strip.replaceChildren();
    root.style.removeProperty('--go-lift');
    nearKey = '';
  }

  return { enter, exit, update, get on() { return on; } };
}
