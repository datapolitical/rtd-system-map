// What search finds, and in what order (DESIGN.md, "Search"): routes by number, letter, variant
// code or name, rail stations, Park-n-Rides and transit centers, landmarks, areas, and bus stops
// by name or stop number. Pure: it takes RTD's built data (directory.json, facilities.geojson,
// stops.geojson, landmarks.geojson, areas.geojson) and a typed query, and returns results that
// say what each is and where it is. It knows nothing of the map that shows them, so the zoomable
// map uses it as it is (test/search-find.test.mjs).

export const SHOWN = 8; // results at most
// How many each group gets first; room a group doesn't use goes to the groups below.
const QUOTA = { routes: 4, stations: 3, places: 2, stops: 3 };
export const HEADINGS = { routes: 'Routes', stations: 'Stations', places: 'Places', stops: 'Bus stops' };
const ORDER = ['routes', 'stations', 'places', 'stops'];
// A match score this high is a weak one: the words were found inside other words, or only in
// the names of a route's ends.
const WEAK = 3;
// A Park-n-Ride or transit center this close to a rail station is that station's own, and is
// found as the station. The routes of a place are those at stops within a five-minute walk.
const AT_STATION_M = 300;
export const WALK_M = 400;
// A landmark's card also names the rail station nearest it, at any distance: the closest one is
// still the answer for a place in the suburbs, and its distance says how far it is.
const stationDistance = (m) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`);
// The service tiers, most frequent first: a tie between two routes goes to the one that comes more often.
const TIERS = ['frequent', 'every30', 'hourly', 'infrequent', 'peak', 'limited', 'none', 'unknown'];

export const fold = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
export const wordsOf = (s) => fold(s).split(/[^a-z0-9]+/).filter(Boolean);
// One collator, made once: `localeCompare` makes one per call, and a single letter matches thousands of stops.
const natural = new Intl.Collator('en', { numeric: true }).compare;

/** Metres between two [lon, lat] points, near enough for a walk. */
export function metres(a, b) {
  const k = Math.PI / 180;
  const x = (b[0] - a[0]) * k * Math.cos(((a[1] + b[1]) / 2) * k);
  const y = (b[1] - a[1]) * k;
  return Math.hypot(x, y) * 6371000;
}

// How well every word of the query matches the words of a name: 0 is a perfect match, higher is
// worse, null is no match. Each query word must start a word of the name (or, from three
// letters, be inside one).
// Edit distance behind a small cap: one slip in a word of four or more letters ("Unon", "colfx").
function editWithin(a, b, cap) {
  if (Math.abs(a.length - b.length) > cap) return cap + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  let prev2 = null;
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let min = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      // Two letters typed the other way round are one slip, not two ("Unino" for "Union").
      if (prev2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cur[j] = Math.min(cur[j], prev2[j - 2] + 1);
      min = Math.min(min, cur[j]);
    }
    if (min > cap) return cap + 1;
    prev2 = prev;
    prev = cur;
  }
  return prev[b.length];
}
// Rider shorthand (#445): "stn" is how a station is typed on a phone. RTD's data prints either
// form, too ("Stn" at a stop, "Station" at a rail station; "Ctr" in one name, "Center" in
// another), so a typed word matches a name word as itself or as what either stands for (#1163).
const EXPAND = { stn: ['station'], sta: ['station'], ctr: ['center'], lightrail: ['light', 'rail'], lrt: ['light', 'rail'] };
const formsOf = (t) => (EXPAND[t] ? [t, ...EXPAND[t]] : [t]);
// How well one word matches another: exact, a word-start, inside it, or one slip off.
function near(a, b) {
  if (a === b) return 0;
  if (b.startsWith(a)) return 1;
  if (a.length >= 3 && b.includes(a)) return 3;
  if (a.length >= 4 && b.length >= 4) {
    const cap = a.length >= 7 ? 2 : 1;
    if (editWithin(a, b, cap) <= cap) return 5;
  }
  return Infinity;
}

// Every token against the word in its place in one whole name, near enough (one slip allowed).
const inPlaceOf = (tokens, words) => tokens.length === words.length && tokens.every((t, i) => formsOf(t).some((a) => formsOf(words[i]).some((b) => b === a || b.startsWith(a) || (a.length >= 4 && editWithin(a, b, 1) <= 1))));

function match(tokens, words, names = []) {
  let total = 0;
  for (const t of tokens) {
    let best = Infinity;
    for (let i = 0; i < words.length; i++) {
      for (const a of formsOf(t)) for (const b of formsOf(words[i])) {
        const s = near(a, b);
        if (s < Infinity) best = Math.min(best, s + i * 0.1);
      }
    }
    if (best === Infinity) return null;
    total += best;
  }
  // The whole name with one slip in it ("Unon Station") is still that name, not a weak match:
  // every token against the word in its place, near enough. Ranked above routes that only end there.
  const inPlace = inPlaceOf(tokens, words) || names.some((n) => inPlaceOf(tokens, n));
  return (inPlace ? total * 0.3 : total) + words.length * 0.01;
}
// The query is the whole name, word for word.
const whole = (tokens, words) => tokens.length === words.length && tokens.every((t, i) => formsOf(t).some((a) => formsOf(words[i]).includes(a)));

// An intersection is two streets around "&" or "and" (#966): "17th and Broadway" is the corner
// of 17th and Broadway, in either order. The kind of street (St, Ave, Blvd) and a direction
// (N, S, W) are optional, and a number matches only itself: 17th is never 16th.
const CROSSING = /\s*(?:&|\band\b)\s*/i;
// RTD writes the corner in a name with a slash as often as with "&" ("Commerce City / 72nd
// Ave" for the stops at "Commerce City & 72nd"): a name is read with either (#1163).
const NAME_CROSSING = /\s*(?:&|\/|\band\b)\s*/i;
const STREET_KIND = new Set(['st', 'street', 'ave', 'avenue', 'blvd', 'boulevard', 'dr', 'drive', 'rd', 'road', 'pkwy', 'parkway', 'pl', 'place', 'ct', 'court', 'way', 'cir', 'circle', 'ln', 'lane', 'ter', 'terrace', 'hwy', 'highway', 'expy', 'expressway', 'sq', 'square', 'trl', 'trail', 'pt', 'point', 'loop']);
const DIRECTION = new Set(['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw', 'north', 'south', 'east', 'west', 'northeast', 'northwest', 'southeast', 'southwest']);
// A side that is only a kind or a direction ("Court Pl", "East Dr") keeps its first word: it is
// the street's name, not something to drop.
const streetCore = (words) => {
  const core = words.filter((w) => !STREET_KIND.has(w) && !DIRECTION.has(w));
  return core.length ? core : words.slice(0, 1);
};

const crossingWords = (text, separator) => {
  const sides = String(text ?? '').split(separator).map(wordsOf).filter((s) => s.length);
  return sides.length === 2 ? sides.map(streetCore) : null;
};
/** The two streets of an intersection name, each as its own words, or null if it names no crossing. */
export function crossingOf(text) {
  return crossingWords(text, CROSSING);
}
// One street as typed against one side of a crossing: the same word, or the same number with
// or without its ordinal ending ("17" is "17th"); a near miss only for a name of four letters.
function sameStreet(a, b) {
  if (a === b) return true;
  const number = (x) => x.match(/^(\d+)(?:st|nd|rd|th)?$/);
  const na = number(a), nb = number(b);
  if (na || nb) return !!(na && nb && na[1] === nb[1]);
  if (a.length >= 3 && b.startsWith(a)) return true;
  if (b.length >= 3 && a.startsWith(b)) return true;
  return a.length >= 4 && b.length >= 4 && editWithin(a, b, 1) <= 1;
}
/** Whether `names` is a stop (or place) at the corner `sides` names, in either order. */
export function atCrossing(sides, ...names) {
  if (!sides || sides.some((s) => !s.length)) return false;
  return names.some((name) => {
    const mine = crossingWords(name, NAME_CROSSING);
    if (!mine || mine.some((s) => !s.length)) return false;
    return [0, 1].some((flip) => sides.every((s, i) => s.every((t) => mine[(i + flip) % 2].some((w) => sameStreet(t, w)))));
  });
}
// How far a rider will walk to the nearest corner when no stop is on it.
const NEAREST_M = 800;
/** Stops near where the two streets come closest, nearest first, when none is on the corner. */
function nearestStops(stops, sides) {
  const on = (e, side) => streetCore(e.words).some((w) => side.some((t) => sameStreet(t, w)));
  const one = stops.filter((e) => on(e, sides[0]));
  const two = stops.filter((e) => on(e, sides[1]));
  if (!one.length || !two.length) return [];
  // The corner is between the closest pair of stops on the two streets; offer the stops within
  // a short walk of it. Said as the nearest, never as the corner itself.
  let best = null;
  for (const x of one) for (const y of two) {
    const m = metres(x.at, y.at);
    if (!best || m < best.m) best = { m, at: [(x.at[0] + y.at[0]) / 2, (x.at[1] + y.at[1]) / 2] };
  }
  if (!best) return [];
  return stops.map((e) => ({ e, m: metres(e.at, best.at) }))
    .filter((x) => x.m <= NEAREST_M && (on(x.e, sides[0]) || on(x.e, sides[1])))
    .sort((x, y) => x.m - y.m)
    .slice(0, 3);
}

const routeCodes = (text) => String(text ?? '').split(/[,\s]+/).filter(Boolean);
/** What a Park-n-Ride or transit center is called, from RTD's facility record. */
export const placeKind = (p) => (p.class !== 'TS' && p.spaces > 0 ? 'Park-n-Ride' : 'Transit center');

/**
 * The index search reads. Any part may be missing while its file is still loading: `directory`
 * is directory.json, `facilities`, `stops` and `landmarks` are GeoJSON. Stops that are a station's
 * platforms are left to the station.
 */
export function buildIndex({ directory = null, facilities = null, stops = null, landmarks = null, areas = null, routeFeatures = null } = {}) {
  // Variant codes from the shipped routes.geojson (`gtfs`: "228A 228F" for the 228) as well as
  // directory aliases (#696): so search finds a variant code even on a data build made before
  // directory.json carried `aliases`. Derived here, never hardcoded.
  const published = new Map();
  for (const f of routeFeatures ?? []) {
    const props = f?.properties ?? {};
    if (!props.route || !props.gtfs) continue;
    const set = published.get(String(props.route)) ?? new Set();
    for (const c of String(props.gtfs).split(/\s+/).filter(Boolean)) set.add(c);
    published.set(String(props.route), set);
  }
  const modeOf = new Map((directory?.routes ?? []).map((r) => [r.route, r]));
  // A route as a card shows it: its mode, and a rail line's colour, from the directory.
  const asRoutes = (codes) => [...new Set(codes)].sort(natural).map((route) => {
    const r = modeOf.get(route);
    return { mode: r?.mode === 'rail' ? 'rail' : 'bus', route, ...(r?.mode === 'rail' && r.color ? { color: r.color } : {}) };
  });
  const routes = (directory?.routes ?? []).map((r) => ({
    r,
    code: fold(r.route),
    alias: r.code ? fold(r.code) : null, // RTD's map code for the route ("BOND" for the Bound)
    // The variant codes RTD publishes for this route ("228A" for the 228, from the build's
    // directory aliases, #696): each is this route under the name a timetable prints.
    variants: [...new Set([...(r.aliases ?? []), ...[...(published.get(String(r.route)) ?? [])].filter((c) => c !== String(r.route) && c !== r.code)])]
      .map((a) => ({ text: String(a), fold: fold(a) })),
    words: wordsOf(`${r.route} ${(r.aliases ?? []).join(' ')} ${[...(published.get(String(r.route)) ?? [])].join(' ')} ${r.mode === 'rail' ? 'line light rail' : ''} ${r.name ?? ''}`),
    // The name alone: a route's number is an identifier, not a word of its name (#1167).
    nameWords: wordsOf(r.name ?? ''),
    goes: wordsOf((r.goes ?? []).map((g) => g.name).join(' ')),
  }));
  const stations = (directory?.stations ?? []).map((s) => ({
    s,
    words: wordsOf(`${s.label ?? ''} ${s.name ?? ''}`),
    routes: [...asRoutes(routeCodes(s.lines)).map((x) => ({ ...x, mode: 'rail' })), ...asRoutes(routeCodes(s.buses))],
  }));
  const stopList = (stops?.features ?? []).filter((f) => !f.properties.platform).map((f) => ({
    p: f.properties,
    at: f.geometry.coordinates,
    id: String(f.properties.id),
    words: wordsOf(f.properties.name),
    routes: asRoutes(routeCodes(f.properties.lines ?? f.properties.routes)),
  }));
  // Places are RTD's Park-n-Rides and transit centers, then the landmarks its search layer
  // names (landmarks.geojson, already the ones the map doesn't name as a station or facility),
  // then the areas built from the base map's own district names (areas.geojson, #1007).
  const places = [
    ...(facilities?.features ?? [])
      .filter((f) => !(directory?.stations ?? []).some((s) => s.at && metres(s.at, f.geometry.coordinates) <= AT_STATION_M))
      .map((f) => ({ p: f.properties, at: f.geometry.coordinates, words: wordsOf(f.properties.name) })),
    ...(landmarks?.features ?? [])
      .filter((f) => f.geometry?.coordinates && String(f.properties?.name ?? '').trim())
      .map((f) => ({ p: f.properties, at: f.geometry.coordinates, words: wordsOf(f.properties.name), landmark: true })),
    ...(areas?.features ?? [])
      .filter((f) => f.geometry?.coordinates && String(f.properties?.name ?? '').trim())
      .map((f) => ({ p: f.properties, at: f.geometry.coordinates, words: wordsOf(f.properties.name), aliases: (f.properties?.aliases ?? []).map(wordsOf), area: true })),
  ];
  return { routes, stations, places, stops: stopList, asRoutes };
}

/** Every match for a query, by group, best first. */
export function find(index, query) {
  const q = fold(query).trim();
  const crossing = crossingOf(query);
  // "and" is the crossing's own word, not part of a street's name.
  const tokens = wordsOf(query).filter((t) => !(crossing && t === 'and'));
  const compact = q.replace(/\s+/g, '');
  const found = { routes: [], stations: [], places: [], stops: [] };
  if (!tokens.length) return found;

  for (const e of index.routes ?? []) {
    // A published variant code ("228A", #696), typed alone or with the route's name: `via`
    // is that code as RTD prints it, so the row can say which code was matched.
    const via = e.variants.find((v) => v.fold === compact) ?? e.variants.find((v) => tokens.some((t) => formsOf(t).includes(v.fold))) ?? null;
    let score = null;
    if (e.code === compact || e.alias === compact || (via && via.fold === compact)) score = -10;
    else if (e.r.mode === 'rail' && tokens.length === 2 && formsOf(tokens[1]).includes('line') && e.code === tokens[0]) score = -9;
    else if (via && tokens.length > 1) score = match(tokens, e.words) === null ? null : -9;
    else if (tokens.length === 1 && e.code.startsWith(compact)) score = -5 + e.code.length * 0.01;
    else {
      // A route's number is not a word of its name: match the name alone as well as the whole
      // line, so "Broadway" finds the Broadway route as strongly as a place that starts with it
      // (#1167), while "15 Colfax" still matches the number and the name together.
      const byName = match(tokens, e.nameWords);
      const byWords = match(tokens, e.words);
      const own = byName === null ? byWords : byWords === null ? byName : Math.min(byName, byWords);
      // A crossing is matched by name, never by where a route ends: "Broadway 27th" is not 17th.
      const far = own === null && !crossing ? match(tokens, e.goes) : null;
      score = own ?? (far === null ? null : 4 + far);
    }
    // Ties go to trains, then to the route that comes most often. `quality` is the match alone,
    // before those tiebreaks, so shortList can compare a route with a station alike (#549).
    const tier = Math.max(0, TIERS.indexOf(e.r.tier));
    if (score !== null) found.routes.push({ kind: 'route', exact: score <= -9, quality: score, score: score - (e.r.mode === 'rail' ? 0.5 : 0) + tier * 0.01 + (e.r.wk ?? 99) / 1000, e, ...(via ? { via: via.text } : {}) });
  }
  for (const e of index.stations ?? []) {
    const at = crossing ? atCrossing(crossing, e.s.label, e.s.name) : false;
    const score = crossing ? (at ? -8 : null) : match(tokens, e.words, [wordsOf(e.s.label), wordsOf(e.s.name)]);
    if (score !== null) found.stations.push({ kind: 'station', exact: at || whole(tokens, wordsOf(e.s.label)) || whole(tokens, wordsOf(e.s.name)), quality: score, score: score + (e.s.served ? 0 : 0.5), e });
  }
  for (const e of index.places ?? []) {
    const aliases = e.aliases ?? [];
    const at = crossing ? atCrossing(crossing, e.p.name, ...aliases.map((a) => a.join(' '))) : false;
    let score = null;
    if (crossing) score = at ? -8 : null;
    else {
      // A place's own name or any name data gives it (an area's alias, #1007): its best match.
      const matches = [e.words, ...aliases].map((w) => match(tokens, w)).filter((x) => x !== null);
      if (matches.length) score = Math.min(...matches);
    }
    if (score !== null) {
      const exact = at || whole(tokens, e.words) || aliases.some((a) => whole(tokens, a));
      found.places.push({ kind: 'place', exact, quality: score, score, e });
    }
  }
  const digits = /^\d+$/.test(compact) && compact.length >= 3;
  for (const e of index.stops ?? []) {
    let score = null;
    if (crossing) score = atCrossing(crossing, e.p.name) ? -8 : null;
    else if (digits && e.id === compact) score = -10;
    else if (digits && e.id.startsWith(compact)) score = -5;
    else score = match(tokens, e.words);
    if (score !== null) found.stops.push({ kind: 'stop', exact: crossing ? true : score === -10, quality: score, score, e });
  }
  // Nothing at the corner: the nearest stops, said to be nearest, never shown as the corner.
  if (crossing && !found.stops.length) {
    for (const { e, m } of nearestStops(index.stops ?? [], crossing)) {
      found.stops.push({ kind: 'stop', exact: false, quality: 5, score: 5 + m / 100000, e, near: { corner: `${crossing[0].join(' ')} and ${crossing[1].join(' ')}`, m } });
    }
  }
  const name = (x) => x.e.r?.route ?? x.e.s?.label ?? x.e.p?.name ?? '';
  const order = (a, b) => a.score - b.score || natural(name(a), name(b)) || natural(a.e.id ?? '', b.e.id ?? '');
  for (const g of ORDER) found[g].sort(order);
  return found;
}

/**
 * The short list shown: at most eight, in groups. Each group gets its share and the room a
 * group doesn't use goes to the next. Groups are ordered by how well each group's best match
 * fits the typing, best first: a whole name (or an exact route number) leads ("Union Station"
 * is the station, then the lines that go there; "15" is route 15); a match by word-start --
 * each typed word is a word of the name, or its start -- comes next; a weak match (words found
 * inside other words, or a route found only by where it ends) goes last. Within a tier
 * stations, routes and places are placed by their match alone (`quality`, to a tenth, before
 * the rail and frequency tiebreaks in `score`): a station typed by part of its name therefore leads the lines
 * and buses matched no better (#549), while a route matched better still leads the station, and
 * a place whose name starts with the typing leads a station that only has the word later. A bus
 * stop keeps its place behind them. On an equal match the station comes first, then the route,
 * the place and the stop. Returns `[[group, [match]]]`.
 */
export function shortList(found) {
  const take = Object.fromEntries(ORDER.map((g) => [g, Math.min(found[g].length, QUOTA[g])]));
  let room = SHOWN - ORDER.reduce((n, g) => n + take[g], 0);
  for (const g of ORDER) {
    const more = Math.max(0, Math.min(room, found[g].length - take[g]));
    take[g] += more;
    room -= more;
  }
  // Eight in all, even when every group is full: the last groups give way.
  let over = ORDER.reduce((n, g) => n + take[g], 0) - SHOWN;
  for (const g of [...ORDER].reverse()) {
    const less = Math.max(0, Math.min(over, take[g] - 1));
    take[g] -= less;
    over -= less;
  }
  const quality = (list) => list[0].quality ?? list[0].score;
  const tier = (list) => (list[0].exact ? 0 : quality(list) >= WEAK ? 2 : 1);
  // A station, a route or a place is placed in its tier by its match alone (`quality`), cut to
  // a tenth: the kind of match and the word it starts at. The hundredth that separates two names
  // of different lengths does not move a group past another, so a place whose name starts with
  // the typing leads a station that only has the word later, while a station typed by part of
  // its name leads the routes matched no better (#549). An area whose whole shared name is typed
  // is exact and leads even a longer place name (#1007). A bus stop keeps its place behind them.
  // On a tie the station comes first, then the route, the place and the stop.
  const RANKS = { stations: 0, routes: 1, places: 2, stops: 3 };
  const strength = ([g, list]) => (g === 'stops' ? Infinity : Math.floor(quality(list) * 10 + 1e-9) / 10);
  return ORDER.map((g) => [g, found[g].slice(0, take[g])])
    .filter(([, list]) => list.length)
    .sort((a, b) => tier(a[1]) - tier(b[1])
      || (strength(a) === strength(b) ? 0 : strength(a) - strength(b))
      || RANKS[a[0]] - RANKS[b[0]]);
}

const frequency = (r) => {
  if (r.tier === 'none' || r.tier === 'unknown') return 'No weekday service';
  if (r.tier === 'peak') return 'Rush hours only';
  if (r.tier === 'limited' || !r.wk) return 'A few trips a day';
  return `Every ${r.wk} min`;
};
const ends = (r) => (r.goes ?? []).map((g) => g.name).join(' to ');
const dot = (parts) => parts.filter(Boolean).join(' · ');
const spacesOf = (p) => (p.spaces > 0 ? `${Number(p.spaces).toLocaleString('en-US')} parking spaces` : '');

/**
 * A match as the list shows it and as a screen reader says it: `{ main, sub, label, mark }`.
 * `mark` is what stands at the row's left: a route's chip, or the kind of place.
 */
export function describe(item) {
  if (item.kind === 'route') {
    const r = item.e.r;
    const rail = r.mode === 'rail';
    const main = rail ? `${r.route} Line` : r.name || `Route ${r.route}`;
    // Found by a variant code ("228A", #696): say which code, then the grouped route's facts.
    const sub = dot([item.via, rail ? ends(r) : '', frequency(r)]);
    return { main, sub, label: `${rail ? '' : `Route ${r.route}, `}${main}, ${sub.replace(/ · /g, ', ')}`, mark: { kind: rail ? 'rail' : 'bus', text: r.route, color: rail ? r.color : null } };
  }
  if (item.kind === 'station') {
    const s = item.e.s;
    const name = s.label || s.name;
    const lines = routeCodes(s.lines);
    const sub = s.served === false ? 'Rail station · No trains this week' : dot(['Rail station', lines.join(', ')]);
    return { main: name, sub, label: `${name}, ${sub.replace(/ · /g, ', ')}`, mark: { kind: 'station' } };
  }
  if (item.kind === 'place') {
    const p = item.e.p;
    if (item.e.area) {
      const sub = dot(['Area', p.city]);
      return { main: p.name, sub, label: `${p.name}, ${sub.replace(/ · /g, ', ')}`, mark: { kind: 'place', text: '◆' } };
    }
    if (item.e.landmark) {
      const sub = dot(['Landmark', p.address]);
      return { main: p.name, sub, label: `${p.name}, ${sub.replace(/ · /g, ', ')}`, mark: { kind: 'place', text: '★' } };
    }
    const kind = placeKind(p);
    const sub = dot([kind, spacesOf(p)]);
    return { main: p.name, sub, label: `${p.name}, ${sub.replace(/ · /g, ', ')}`, mark: { kind: 'place', text: kind === 'Park-n-Ride' ? 'P' : 'TC' } };
  }
  const p = item.e.p;
  const sub = dot([item.near ? `Nearest to ${item.near.corner}` : '', `Stop ${p.id}`, p.heading]);
  return { main: p.name, sub, label: `${p.name}, ${sub.replace(/ · /g, ', ')}`, mark: { kind: 'stop' } };
}

/**
 * What choosing a match hands to the map: what it is, where it is, and what its card says.
 * `{ kind, name, at: [lon, lat] | null, bbox, note, routes: [{ mode, route, color }], ... }`.
 * A route carries its directory entry; a place, the routes at stops within a five-minute walk.
 */
export function result(item, index) {
  if (item.kind === 'route') {
    const r = item.e.r;
    return { kind: 'route', mode: r.mode === 'rail' ? 'rail' : 'bus', route: r.route, name: r.name, bbox: r.bbox ?? null, entry: r, via: item.via ?? null };
  }
  if (item.kind === 'station') {
    const s = item.e.s;
    return { kind: 'station', id: s.id, name: s.label || s.name, at: s.at ?? null,
      note: dot(['Rail station', s.served === false ? 'No trains this week' : '', s.parking > 0 ? `${Number(s.parking).toLocaleString('en-US')} parking spaces` : '']), routes: item.e.routes };
  }
  if (item.kind === 'place') {
    const p = item.e.p;
    const nearStops = (index?.stops ?? []).filter((s) => metres(s.at, item.e.at) <= WALK_M);
    if (item.e.landmark || item.e.area) {
      // The station nearest the place, however far, and the routes at it and at the stops
      // within a five-minute walk: what a rider would take from here.
      const station = (index?.stations ?? [])
        .filter((s) => s.s.at)
        .map((s) => ({ s, d: metres(s.s.at, item.e.at) }))
        .sort((a, b) => a.d - b.d)[0];
      const codes = [...nearStops.flatMap((s) => s.routes.map((x) => x.route)), ...(station?.s.routes ?? []).map((x) => x.route)];
      const routes = index?.asRoutes ? index.asRoutes(codes) : [];
      const nearest = station ? `Nearest station ${station.s.s.label || station.s.s.name}, ${stationDistance(station.d)}` : '';
      const note = item.e.area ? dot(['Area', p.city]) : dot(['Landmark', p.address]);
      return { kind: 'place', id: p.id, name: p.name, at: item.e.at, note,
        lead: dot([nearest, nearStops.length ? 'Routes at stops within a five-minute walk' : '']), routes };
    }
    const routes = index?.asRoutes ? index.asRoutes(nearStops.flatMap((s) => s.routes.map((x) => x.route))) : [];
    return { kind: 'place', id: p.id, name: p.name, at: item.e.at, note: dot([placeKind(p), spacesOf(p)]),
      lead: routes.length ? 'Routes at stops within a five-minute walk' : '', routes };
  }
  const p = item.e.p;
  return { kind: 'stop', id: item.e.id, name: p.name, at: item.e.at, note: dot([`Bus stop ${p.id}`, p.heading]), routes: item.e.routes };
}
