// Which corner the stop-group key stands in (#431): free of the group's stops first
// (main.js keeps that rule), then covering the least of what a rider came to see.
// Ranking, in order (Principles 1 and 2 over 5): a place or station name, a Live
// alert mark or a rail line's letter under the key is a fact hidden, a route-number
// list under it is the number a rider acts on, and only then do the network lines a
// corner covers count. So a corner covering none of the names, marks or letters
// beats any covering some, a corner covering no route list beats one covering some
// when names, marks and letters tie, and if every clear corner covers some the
// least-covering is taken. Only the key moves: names, route lists, letters, marks
// and vehicles never do.
//
// Scoring must use what is actually drawn, and must not depend on where the key now
// stands. Names: a name under the key is dropped by the #435 filter or held off by
// the #366 keepout marks, so a name is scored by the union of what is rendered and
// its source box (a station name's measured `bx`, a place, hall or landmark name's
// estimated box). Route lists: the `bus-number`/`bus-stack` symbols are placed with
// collision on (their layout sets no allow-overlap), so the key's own keepout marks
// suppress a list slid under the key — a rendered query alone scores that corner 0
// and would keep the key there. They are therefore scored by the union of what is
// rendered and a tight box for the glyphs themselves (routeEntries: the label's own
// centre, turned by its street, lifted beside it as style.js sets it, at its letter
// size), with no padding grown round the street's run: gate 484 showed an 18px pad
// round the run scoring a corner clear in pixels as covering two lists, over the
// corner really cutting one. Rail letters need no source box: the letter layers set
// allow-overlap (and the held chips ignore placement), loose discs carry no `nid`
// for the #435 filter to drop, and a held chip dropped with its station name is
// already counted in that name's `bx` box; they are scored as rendered.
// Settling cannot oscillate: source boxes do not move when the key does, and moving
// the key can only shrink a corner's rendered part (its keepout suppresses what is
// under it), never grow it, so a corner chosen over another stays chosen. main.js
// scores once per settling (moveend/idle), never while the map moves.

/** Layers whose words the key must not cover: place names, station names, a bus hall's
 * name and landmark names, each drawing's own copy. Street lettering is not a place
 * name and does not steer the key as a name (#431 scope); route lists steer it at the
 * next rank (isKeyRouteLayer). */
export const isKeyNameLayer = (l) => l.type === 'symbol' && l.layout?.visibility !== 'none'
  && (/^place-/.test(l.id) || /^name-/.test(l.id) || /^hall-label-/.test(l.id) || /^landmark-\d+(-\d+)?$/.test(l.id));

/** Live's alert marks as drawn: a closed stop's X, an elevator badge and a route's
 * warning badge, including the badge's per-drawing copies. Vehicle markers are not
 * alert marks and never steer the key; they are never moved either. */
export const isKeyAlertLayer = (l) => l.type === 'symbol' && l.layout?.visibility !== 'none'
  && l.id.startsWith('live-alert-');

/** Route-number lists as drawn: a bus street's numbers and stacks, and the picked
 * route's copies of them. A rider acts on these numbers (Principle 1), so they
 * steer the key below names, marks and letters and above the network lines. */
export const isKeyRouteLayer = (l) => l.type === 'symbol' && l.layout?.visibility !== 'none'
  && (/^(bus-number|bus-stack|picked-number|picked-stack)-/.test(l.id));

/** Rail line letters as drawn: a line's letter on its disc along the line, and the
 * small held letters beside a station name. The letter a rider reads a line by,
 * so they steer the key with the names and marks above it. */
export const isKeyLetterLayer = (l) => l.type === 'symbol' && l.layout?.visibility !== 'none'
  && /^letter(-chip)?-/.test(l.id);

/** Express shields as drawn (#502): the slanted shield naming an express route
 * along its street (style.js `express-shield`). A fact a rider acts on — this bus
 * is the express — so it steers the key just below route lists: at Union the only
 * shield-free corner cut a route list instead (gate after #501, #502), and the
 * list usually names the same route, while a shield avoided at no such cost is
 * still avoided. The
 * shield layer sets no allow-overlap but is placed before what follows it and
 * takes no part in the chrome filter (main.js namesOffChrome touches name and
 * letter layers only), so a shield under the key is still drawn under it and a
 * rendered query sees it there; no source box is needed, and scoring on what is
 * drawn cannot oscillate when the key moves. */
export const isKeyShieldLayer = (l) => l.type === 'symbol' && l.layout?.visibility !== 'none'
  && /^express-shield-/.test(l.id);

/** The letter markers the stop-group key explains (#521): a lettered stop's square on
 * its street (`group-stop`, from the drawing that first draws the squares) and, once
 * stops themselves are drawn, the letter in a stop's square (`stop-letter`). The key
 * may show only while such a layer is live at the map's zoom — the markers' own band
 * (minzoom/maxzoom in style.js), never a zoom number repeated here — or it would name
 * letters (X, Y, Z) the rider cannot see (Principles 4 and 5). */
export const isGroupMarkerLayer = (l) => l.type === 'symbol' && l.layout?.visibility !== 'none'
  && /^(group-stop|stop-letter)-/.test(l.id);
export const groupMarkerLayerIds = (layers) => (layers ?? []).filter(isGroupMarkerLayer).map((l) => l.id);
/** A marker layer is live at `zoom` when the zoom sits in its own band. */
export const markerLayersLive = (layers, zoom) => (layers ?? []).filter(isGroupMarkerLayer)
  .some((l) => (l.minzoom ?? -Infinity) <= zoom && zoom < (l.maxzoom ?? Infinity));
/** The zoom the first marker layer opens at, from the built style's own bands.
 * main.js reads this from sheetStyle() before mapStyle widens every band to
 * 0–24 for the worker, so the threshold stays the markers', never a repeat here. */
export const markerLiveFromZoom = (layers) => {
  const opens = (layers ?? []).filter(isGroupMarkerLayer).map((l) => l.minzoom ?? 0);
  return opens.length ? Math.min(...opens) : null;
};

export const keyNameLayerIds = (layers) => (layers ?? []).filter(isKeyNameLayer).map((l) => l.id);
export const keyAlertLayerIds = (layers) => (layers ?? []).filter(isKeyAlertLayer).map((l) => l.id);
export const keyRouteLayerIds = (layers) => (layers ?? []).filter(isKeyRouteLayer).map((l) => l.id);
export const keyLetterLayerIds = (layers) => (layers ?? []).filter(isKeyLetterLayer).map((l) => l.id);
export const keyShieldLayerIds = (layers) => (layers ?? []).filter(isKeyShieldLayer).map((l) => l.id);

/** Distinct features in a query result: the same drawn name or mark can come back once
 * per tile it touches, and it is still one name the key would hide. */
export function distinctCount(features) {
  const seen = new Set();
  for (const f of features ?? []) {
    const p = f.properties ?? {};
    seen.add([f.layer?.id ?? '', p.nid ?? p.id ?? '', p.name ?? p.text ?? p.label ?? '', p.kind ?? '', JSON.stringify(f.geometry?.coordinates ?? '')].join('|'));
  }
  return seen.size;
}

const coordsKey = (geometry) => JSON.stringify(geometry?.coordinates ?? '');

/** One identity for a drawn name, the same from a rendered feature or its source
 * feature: a station name by its build `nid`, the rest by their words and point. */
export function nameIdentity(f) {
  const id = f.layer?.id ?? '', p = f.properties ?? {}, c = coordsKey(f.geometry);
  if (/^name-/.test(id)) return `station|${p.nid ?? c}`;
  if (/^place-/.test(id)) return `place|${String(p.name ?? '').toUpperCase()}|${c}`;
  if (/^hall-label-/.test(id)) return `hall|${p.text ?? p.name ?? ''}|${c}`;
  if (/^landmark-\d+(-\d+)?$/.test(id)) return `landmark|${p.name ?? ''}|${c}`;
  return `${id}|${p.nid ?? p.name ?? p.text ?? ''}|${c}`;
}

/** One identity for a route list: its numbers, however many runs carry them. */
export const routeIdentity = (f) => `route|${String(f.properties?.label ?? '').replace(/\s+/g, ' ').trim()}`;

/** One identity for a rail letter as drawn: its line, its held offset (held chips
 * share their station's point) and its place, so the same disc from two tiles is
 * one letter and two discs of one line are two. */
export const letterIdentity = (f) => `letter|${f.properties?.route ?? ''}|${f.properties?.px ?? ''}|${coordsKey(f.geometry)}`;

/** Distinct rail letters in a query result. */
export function countLetters(features) {
  const seen = new Set();
  for (const f of features ?? []) seen.add(letterIdentity(f));
  return seen.size;
}

/** One identity for an express shield as drawn: its route name and the street it
 * rides, so the same shield from two tiles is one shield. Repeated shields along
 * one street share a geometry and count once — what steers the key is that a
 * corner covers a shield at all. */
export const shieldIdentity = (f) => `shield|${f.properties?.shield ?? ''}|${coordsKey(f.geometry)}`;

/** Distinct express shields in a query result. */
export function countShields(features) {
  const seen = new Set();
  for (const f of features ?? []) seen.add(shieldIdentity(f));
  return seen.size;
}

/** Rectangles in screen px: do they meet? Touching counts — a glyph the key's edge
 * just reaches is half under it. */
export const boxesIntersect = (a, b) => !!a && !!b && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
export const centeredBox = (point, width, height) => ({
  left: point.x - width / 2, top: point.y - height / 2,
  right: point.x + width / 2, bottom: point.y + height / 2,
});

/** Whether the station-name place the build chose (`shape: 'name'`) is the one the
 * name layer draws now. The layer's filter is `namePlace` plus `fixedName`
 * (style.js): a primary place gives way to a picked bus or rail route named in its
 * `under`/`railUnder`, an alternate (`alt`/`railAlt`) shows only for the pick it
 * names, and an `edge` alternate never shows. `state` is the map's global state
 * (`bus`/`rail` picks). Scoring an alternate the layer would not draw would count
 * names in every direction around one station. */
export function stationNameShown(p, { bus = '', rail = '' } = {}) {
  const tagged = (k) => String(p?.[k] ?? '');
  if (tagged('edge') !== '') return false;
  const picks = (k, v) => !!v && tagged(k).includes(`|${v}|`);
  const busPart = tagged('alt') !== '' ? picks('alt', bus) : !picks('under', bus);
  const railPart = tagged('railAlt') !== '' ? picks('railAlt', rail) : !picks('railUnder', rail);
  return busPart && railPart;
}

/** A station name's box: its measured `bx` (px from its point, covering the name
 * and its held letters, as #435 measures it) with the same 3px of air. */
export function stationNameBox(f, point) {
  const bx = String(f.properties?.bx ?? '').split(',').map(Number);
  if (bx.length !== 4 || bx.some((v) => !Number.isFinite(v))) return null;
  return { left: point.x + bx[0] - 3, top: point.y + bx[1] - 3, right: point.x + bx[2] + 3, bottom: point.y + bx[3] + 3 };
}

/** Width and height of lettering set from `text`: words wrap at `maxEm`, an explicit
 * newline breaks, and a word longer than the wrap width overflows on its own line
 * (as a single long place name does). `factor` is the average letter width in ems
 * including spacing, the estimate main.js's whole-district town check uses. */
export function wrappedTextSize(text, size, factor, maxEm, lineHeight = 1.2) {
  const maxWidth = maxEm * size;
  const charW = size * factor;
  let width = 0, lines = 0;
  for (const part of String(text ?? '').split('\n')) {
    let lineWidth = 0, used = 0;
    for (const word of part.split(/\s+/).filter(Boolean)) {
      const wordWidth = word.length * charW;
      if (lineWidth > 0 && lineWidth + charW + wordWidth > maxWidth) { used++; lineWidth = 0; }
      lineWidth = lineWidth ? lineWidth + charW + wordWidth : wordWidth;
      width = Math.max(width, lineWidth);
    }
    lines += used + 1;
  }
  return { width, height: lines * size * lineHeight };
}

/** A place name's box, centred on its point as the place layer sets it: the size
 * and spacing main.js works out from the drawing and the place's class and rank.
 * A city or town in capitals; an area (#242) in sentence case across a wider wrap. */
export function placeNameBox(p, point, { size, spacing = 0.22, upper = true, maxEm = 8 }) {
  const text = upper ? String(p?.name ?? '').toUpperCase() : String(p?.name ?? '');
  const { width, height } = wrappedTextSize(text, size, 0.68 + spacing, maxEm);
  return centeredBox(point, width + 4, height);
}

/** A hall name's box: set beside its hall on whichever side has room, up to its
 * reach `r` (px in the build) plus half a letter from the point, in any of eight
 * directions — so the box is centred on the point and reaches that far each way. */
export function hallLabelBox(p, point, size) {
  const { width, height } = wrappedTextSize(p?.text ?? '', size, 0.62, 9, 1.12);
  const reach = Number(p?.r ?? 0) + size / 2 + 3;
  return centeredBox(point, width + 2 * reach, height + 2 * reach);
}

/** A landmark name's box: set at its point or up to 2.4 ems off it (zoomin.js),
 * so centred with that air each way. */
export function landmarkBox(p, point, size = 11.5) {
  const { width, height } = wrappedTextSize(p?.name ?? '', size, 0.6, 7);
  const reach = 2.4 * size + 2;
  return centeredBox(point, width + 2 * reach, height + 2 * reach);
}

/** Does a turned box (a route list's own glyphs: `centre`, unit axes `u` along the
 * lettering and `v` across it, half sizes `halfW`/`halfH` in px) meet `rect`?
 * Separating-axis test on the rect's axes and the box's own. Touching counts. */
export function obbIntersectsRect(box, rect) {
  if (!box || !rect) return false;
  const corners = [
    { x: rect.left, y: rect.top }, { x: rect.right, y: rect.top },
    { x: rect.left, y: rect.bottom }, { x: rect.right, y: rect.bottom },
  ];
  for (const a of [{ x: 1, y: 0 }, { x: 0, y: 1 }, box.u, box.v ?? { x: -box.u.y, y: box.u.x }]) {
    const dots = corners.map((c) => c.x * a.x + c.y * a.y);
    const rLo = Math.min(...dots), rHi = Math.max(...dots);
    const cDot = box.centre.x * a.x + box.centre.y * a.y;
    const radius = box.halfW * Math.abs(box.u.x * a.x + box.u.y * a.y) + box.halfH * Math.abs((box.v ?? { x: -box.u.y, y: box.u.x }).x * a.x + (box.v ?? { x: -box.u.y, y: box.u.x }).y * a.y);
    if (cDot + radius < rLo || rHi < cDot - radius) return false;
  }
  return true;
}

/** Screen-px width of route lettering at `size`: figures at about 0.52 em a
 * character (the build plans 0.5em, plus the layer's 0.02em letter spacing), and
 * a leading street name — mixed case, wider — with its em-space separator. */
function routeTextWidth(p, size) {
  const lineWidth = (text, em) => String(text ?? '').length * size * em;
  const rows = String(p?.label ?? '').split('\n');
  const widest = Math.max(0, ...rows.map((row) => lineWidth(row, 0.52)));
  // A list that leaves routes out ends in `+N` (style.js omittedTail), figures like the rest.
  const tail = p?.omitted ? lineWidth(` +${p.omitted}`, 0.52) : 0;
  return widest + tail + (p?.street ? lineWidth(p.street, 0.55) + size : 0);
}

const pointOf = (f, project) => (f.geometry?.type === 'Point' ? project(f.geometry.coordinates) : null);

/** Source entries for the names a corner would hide, whether or not they are
 * rendered now. Each entry is `{id, box}` (station/place/hall/landmark) with the
 * identity nameIdentity gives its rendered copy, counted once however many tiles
 * carry it. `project` is map.project; features are source features. */
export function stationEntries(features, project, state) {
  const seen = new Map();
  for (const f of features ?? []) {
    if (!stationNameShown(f.properties ?? {}, state)) continue;
    const point = pointOf(f, project);
    const box = point && stationNameBox(f, point);
    if (!box || f.properties?.nid == null) continue;
    const id = `station|${f.properties.nid}`;
    if (!seen.has(id)) seen.set(id, { id, box });
  }
  return [...seen.values()];
}

export function placeEntries(features, project, { sizeFor, named = new Set() } = {}) {
  const seen = new Map();
  for (const f of features ?? []) {
    const name = f.properties?.name;
    if (!name || named.has(String(name).toUpperCase()) || String(name).toLowerCase().includes('historic district')) continue;
    const point = pointOf(f, project);
    if (!point) continue;
    const id = `place|${String(name).toUpperCase()}|${coordsKey(f.geometry)}`;
    if (!seen.has(id)) seen.set(id, { id, box: placeNameBox(f.properties, point, sizeFor(f.properties)) });
  }
  return [...seen.values()];
}

export function hallEntries(features, project, size) {
  const out = [];
  for (const f of features ?? []) {
    const point = pointOf(f, project);
    if (!point || !f.properties?.text) continue;
    out.push({ id: `hall|${f.properties.text}|${coordsKey(f.geometry)}`, box: hallLabelBox(f.properties, point, size) });
  }
  return out;
}

export function landmarkEntries(features, project, size = 11.5) {
  const out = [];
  for (const f of features ?? []) {
    const point = pointOf(f, project);
    if (!point || !f.properties?.name) continue;
    out.push({ id: `landmark|${f.properties.name}|${coordsKey(f.geometry)}`, box: landmarkBox(f.properties, point, size) });
  }
  return out;
}

/** Source entries for route lists, as the glyphs themselves: a tight turned box
 * (`obbIntersectsRect`) centred where the page sets the lettering — the middle of
 * a `bus-label`'s stretch (read left to right, as the layer reads it), or a
 * `bus-stack`'s point — lifted beside its street by `liftFor(p, stack)` px (the
 * page's own lift, style.js: liftBeside with numberOffset, a stack half a row
 * farther), turned by the street, at the lettering's size. No air is grown round
 * the street's run: the run is the street, and its glyphs sit on one side of it,
 * so a pad round the run scores clear corners as covered (gate 484). Every run is
 * its own entry; counting is by list identity (countRouteLists). */
export function routeEntries(features, project, size, liftFor = () => 0) {
  const out = [];
  const walk = (c, pts) => { if (typeof c?.[0] === 'number') pts.push(project(c)); else (c ?? []).forEach((x) => walk(x, pts)); };
  for (const f of features ?? []) {
    const p = f.properties ?? {}, kind = p.kind;
    if (kind !== 'bus-label' && kind !== 'bus-stack') continue;
    const id = routeIdentity(f);
    const side = p.side === -1 ? -1 : 1;
    if (kind === 'bus-stack') {
      const point = pointOf(f, project);
      if (!point) continue;
      const a = (Number(p.angle ?? 0) * Math.PI) / 180;
      let u = { x: Math.cos(a), y: Math.sin(a) };
      if (u.x < 0) u = { x: -u.x, y: -u.y }; // lettering keeps upright, as the layer flips it
      const rows = String(p.label ?? '').split('\n').length;
      const centre = {
        x: point.x + u.y * liftFor(p, true) * side,
        y: point.y - u.x * liftFor(p, true) * side,
      };
      out.push({
        id,
        box: {
          centre, u, v: { x: -u.y, y: u.x },
          halfW: routeTextWidth(p, size) / 2 + 1,
          // Row centres a row-height apart (style.js ROW_HEIGHT), ink about 0.4em
          // either side of the outer rows' centres.
          halfH: ((rows - 1) * size * 1.15) / 2 + size * 0.4,
        },
      });
    } else {
      const pts = [];
      walk(f.geometry?.coordinates, pts);
      if (pts.length < 2) continue;
      if (pts[0].x > pts.at(-1).x || (pts[0].x === pts.at(-1).x && pts[0].y > pts.at(-1).y)) pts.reverse();
      const lengths = [0];
      for (let i = 1; i < pts.length; i++) lengths.push(lengths[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
      let i = 1;
      while (i < pts.length - 1 && lengths[i] < lengths.at(-1) / 2) i++;
      const [a, b] = [pts[i - 1], pts[i]];
      const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const u = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
      const t = (lengths.at(-1) / 2 - lengths[i - 1]) / len;
      const mid = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
      const lift = liftFor(p, false);
      const centre = { x: mid.x + u.y * lift * side, y: mid.y - u.x * lift * side };
      out.push({
        id,
        box: {
          centre, u, v: { x: -u.y, y: u.x },
          halfW: routeTextWidth(p, size) / 2 + 1,
          // Half the figures' height (0.36em, style.js numberOffset) and a breath:
          // the ink, not the glyph cell MapLibre collides by.
          halfH: size * 0.4,
        },
      });
    }
  }
  return out;
}

/** Route lists a corner would hide: those rendered there (by identity), plus those
 * whose own glyph box meets the corner — the second catches a list the key's
 * keepout has suppressed in its own corner, which a rendered query scores 0. */
export function countRouteLists(renderedFeatures, sourceEntries, rect) {
  const ids = new Set();
  for (const f of renderedFeatures ?? []) ids.add(routeIdentity(f));
  for (const e of sourceEntries ?? []) if (obbIntersectsRect(e.box, rect)) ids.add(e.id);
  return ids.size;
}

/** One corner's score: names, alert marks and rail letters first, then route
 * lists, then express shields, then network. */
export function slotScore({ network = 0, names = 0, marks = 0, letters = 0, shields = 0, routes = 0 } = {}) {
  return { protected: names + marks + letters, routes, shields, network };
}
export const compareSlotScores = (a, b) => (a.protected - b.protected) || (a.routes - b.routes) || ((a.shields ?? 0) - (b.shields ?? 0)) || (a.network - b.network);

/** The least-covering of `slots` by `scoreOf` (raw counts per corner): protected
 * coverage first, then route lists, then network; a tie keeps the earliest slot,
 * as the old count did. */
export function chooseSlot(slots, scoreOf) {
  let best = null, bestScore = null;
  for (const slot of slots ?? []) {
    const score = slotScore(scoreOf(slot));
    if (!best || compareSlotScores(score, bestScore) < 0) { best = slot; bestScore = score; }
  }
  return best;
}

/** Whether a corner covers a name, a Live mark, a rail letter, an express shield
 * or a route list worth keeping clear of, so a settled corner covering one is
 * given up and re-chosen. */
export const coversProtected = ({ names = 0, marks = 0, letters = 0, shields = 0, routes = 0 } = {}) => names + marks + letters + shields + routes > 0;
