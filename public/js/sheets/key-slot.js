// Which corner the stop-group key stands in (#431): free of the group's stops first
// (main.js keeps that rule), then covering the least of what a rider came to see.
// Ranking, in order (Principles 1 and 2 over 5): a place or station name or a Live
// alert mark under the key is a fact hidden, a route-number list under it is the
// number a rider acts on, and only then do the network lines a corner covers count.
// So a corner covering none of the names or marks beats any covering some, a corner
// covering no route list beats one covering some when names and marks tie, and if
// every clear corner covers some the least-covering is taken. Only the key moves:
// names, route lists, marks and vehicles never do.
//
// Scoring must not depend on where the key now stands. A name under the key is
// dropped by the #435 filter or held off by the #366 keepout marks, so a query over
// what is rendered finds nothing there and the corner looks clear — the pan fault
// in gate 482 — and a route list suppressed by the keepout marks is likewise
// invisible to a rendered query. Each corner is therefore scored by the union of
// what is rendered there and what its source features put there: a station name's
// measured `bx` box (#435), a place, hall or landmark name's estimated box from its
// point and letter size, and a route list's own run (its `bus-label` segment, or a
// `bus-stack` point with its turning). Source geometry does not move when the key
// does, so a corner's score is the same occupied or not and re-choosing on settling
// can never send the key back and forth: the rendered part can only shrink where
// the key sits, never grow, so the chosen corner stays chosen. main.js scores
// once per settling (moveend/idle), never while the map moves.

/** Layers whose words the key must not cover: place names, station names, a bus hall's
 * name and landmark names, each drawing's own copy. Street lettering is not a place
 * name and does not steer the key as a name (#431 scope); route lists steer it at the
 * next rank (isKeyRouteLayer). */
export const isKeyNameLayer = (l) => l.type === 'symbol' && l.layout?.visibility !== 'none'
  && (/^place-/.test(l.id) || /^name-/.test(l.id) || /^hall-label-/.test(l.id) || /^landmark-\d+$/.test(l.id));

/** Live's alert marks as drawn: a closed stop's X, an elevator badge and a route's
 * warning badge, including the badge's per-drawing copies. Vehicle markers are not
 * alert marks and never steer the key; they are never moved either. */
export const isKeyAlertLayer = (l) => l.type === 'symbol' && l.layout?.visibility !== 'none'
  && l.id.startsWith('live-alert-');

/** Route-number lists as drawn: a bus street's numbers and stacks, and the picked
 * route's copies of them. A rider acts on these numbers (Principle 1), so they
 * steer the key below names and marks and above the network lines. */
export const isKeyRouteLayer = (l) => l.type === 'symbol' && l.layout?.visibility !== 'none'
  && (/^(bus-number|bus-stack|picked-number|picked-stack)-/.test(l.id));

export const keyNameLayerIds = (layers) => (layers ?? []).filter(isKeyNameLayer).map((l) => l.id);
export const keyAlertLayerIds = (layers) => (layers ?? []).filter(isKeyAlertLayer).map((l) => l.id);
export const keyRouteLayerIds = (layers) => (layers ?? []).filter(isKeyRouteLayer).map((l) => l.id);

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
  if (/^landmark-\d+$/.test(id)) return `landmark|${p.name ?? ''}|${c}`;
  return `${id}|${p.nid ?? p.name ?? p.text ?? ''}|${c}`;
}

/** One identity for a route list: its numbers, however many runs carry them. */
export const routeIdentity = (f) => `route|${String(f.properties?.label ?? '').replace(/\s+/g, ' ').trim()}`;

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
 * and spacing main.js works out from the drawing and the place's class and rank. */
export function placeNameBox(p, point, { size, spacing = 0.22 }) {
  const { width, height } = wrappedTextSize(String(p?.name ?? '').toUpperCase(), size, 0.68 + spacing, 8);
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

/** A stacked route list's box: its lines turned by the street's `angle`, centred
 * on its point with air for the lift beside the street. */
export function stackBox(p, point, size) {
  const lines = String(p?.label ?? '').split('\n');
  const width = Math.max(0, ...lines.map((l) => l.length)) * size * 0.62;
  const height = lines.length * size * 1.15;
  const a = ((Number(p?.angle ?? 0)) * Math.PI) / 180, cos = Math.abs(Math.cos(a)), sin = Math.abs(Math.sin(a));
  return centeredBox(point, width * cos + height * sin + 36, width * sin + height * cos + 36);
}

/** Does a projected polyline meet `rect` grown by `pad`? A route list's glyphs sit
 * beside its street by up to about that much, so the run is grown a little. */
export function polylineIntersectsRect(points, rect, pad = 0) {
  if (!points?.length) return false;
  const r = { left: rect.left - pad, top: rect.top - pad, right: rect.right + pad, bottom: rect.bottom + pad };
  if (points.length === 1) return points[0].x >= r.left && points[0].x <= r.right && points[0].y >= r.top && points[0].y <= r.bottom;
  for (let i = 1; i < points.length; i++) {
    const [x1, y1] = [points[i - 1].x, points[i - 1].y], [x2, y2] = [points[i].x, points[i].y];
    // Liang-Barsky: the segment clipped to the rect is non-empty.
    const dx = x2 - x1, dy = y2 - y1;
    let t0 = 0, t1 = 1, ok = true;
    for (const [p, q] of [[-dx, x1 - r.left], [dx, r.right - x1], [-dy, y1 - r.top], [dy, r.bottom - y1]]) {
      if (p === 0) { if (q < 0) { ok = false; break; } }
      else if (p < 0) { if (q / p > t1) { ok = false; break; } t0 = Math.max(t0, q / p); }
      else if (q / p < t0) { ok = false; break; }
      else t1 = Math.min(t1, q / p);
    }
    if (ok && t0 <= t1) return true;
  }
  return false;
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

/** Source entries for route lists: a `bus-label` run as its projected points (its
 * glyphs sit along it), a `bus-stack` as its turned box. Every run is its own
 * entry; main.js counts distinct list identities among those meeting a corner. */
export function routeEntries(features, project, size) {
  const out = [];
  const walk = (c, pts) => { if (typeof c?.[0] === 'number') pts.push(project(c)); else (c ?? []).forEach((x) => walk(x, pts)); };
  for (const f of features ?? []) {
    const kind = f.properties?.kind;
    if (kind !== 'bus-label' && kind !== 'bus-stack') continue;
    const id = routeIdentity(f);
    if (kind === 'bus-stack') {
      const point = pointOf(f, project);
      if (point) out.push({ id, box: stackBox(f.properties, point, size) });
    } else {
      const points = [];
      walk(f.geometry?.coordinates, points);
      if (points.length) out.push({ id, points });
    }
  }
  return out;
}

/** One corner's score: names and alert marks first, then route lists, then network. */
export function slotScore({ network = 0, names = 0, marks = 0, routes = 0 } = {}) {
  return { protected: names + marks, routes, network };
}
export const compareSlotScores = (a, b) => (a.protected - b.protected) || (a.routes - b.routes) || (a.network - b.network);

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

/** Whether a corner covers a name, a Live mark or a route list worth keeping clear
 * of, so a settled corner covering one is given up and re-chosen. */
export const coversProtected = ({ names = 0, marks = 0, routes = 0 } = {}) => names + marks + routes > 0;
