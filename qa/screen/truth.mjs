// Truth check: does the map show the network RTD's feed describes?
//
// Every other check compares one build output with another. This one reads the
// raw feed (lib/feed.mjs) and compares it with what the map ships
// (public/data), so a build mistake (a station dropped from a line, a wrong
// end station, data older than the feed) is seen.
//
//   node qa/screen/truth.mjs [--out FILE] [--today YYYY-MM-DD]
//
// Exit 0 with or without findings (report first); exit 2 when the feed or the
// map data could not be read.
import { readFile, readdir, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildFeed, loadFeedZip } from './lib/feed.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const NEAR_M = 150; // how close a map station must be to a feed station to be the same one

const RULES = { 'truth-feed': 'TR-01', 'truth-line': 'TR-02', 'truth-station': 'TR-03', 'truth-order': 'TR-04', 'truth-drawn': 'TR-05', 'truth-bus': 'TR-06' };
const words = (v) => [...new Set(String(v ?? '').split(/[ ,|]+/).filter(Boolean))];

// Metres on a flat plane around one latitude: good to a metre over a city.
const flat = ([lon, lat], lat0) => [lon * 111320 * Math.cos((lat0 * Math.PI) / 180), lat * 110540];
const metres = (a, b) => {
  const [x1, y1] = flat(a, a[1]), [x2, y2] = flat(b, a[1]);
  return Math.hypot(x1 - x2, y1 - y2);
};
const norm = (s) => String(s ?? '').toLowerCase().replace(/\b(station|stn|and)\b/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();

function finding(kind, { drawing = null, target, severity = 'fault', text, measure = {}, evidence = {} }) {
  return { kind, rule: RULES[kind], drawing, theme: null, target, key: `${kind}|${drawing ?? '-'}|${target}`, severity, text, measure, evidence };
}

// Words of a name, enough to tell stations apart: lower case, 4-letter stems, "station" and the like dropped.
const stems = (s) => new Set(norm(s).split(' ').filter((w) => w.length > 2 && !['ave', 'the', 'and', 'transit', 'center', 'ctr'].includes(w)).map((w) => w.slice(0, 4)));
/** The station among `stations` whose name shares most words with `name`; null if none, or a tie. */
function endStation(name, stations) {
  const want = stems(name);
  const scored = stations.map((f) => {
    const have = new Set([...stems(f.properties.label), ...stems(f.properties.name)]);
    const n = [...want].filter((w) => have.has(w)).length;
    const whole = (a) => new Set(norm(a).split(' '));
    const w1 = whole(name), w2 = new Set([...whole(f.properties.label), ...whole(f.properties.name)]);
    const exact = [...w1].filter((w) => w2.has(w)).length;
    // shared word stems over all stems (Jaccard), and whole words count extra
    return { f, n: n / (want.size + have.size - n || 1) + exact / (w1.size + w2.size - exact || 1) };
  }).filter((x) => x.n).sort((a, b) => b.n - a.n);
  return scored.length && (scored.length === 1 || scored[0].n > scored[1].n) ? scored[0].f : null;
}

/** Nearest feed station to a map station (same id first, else within NEAR_M), among `ids`. */
function match(mapStation, feed, ids) {
  const own = String(mapStation.properties.id);
  if (ids.has(own)) return { id: own, by: 'id', metres: 0 };
  const at = mapStation.geometry?.coordinates;
  if (!at) return null;
  let best = null;
  for (const id of ids) {
    const s = feed.stations.get(id);
    for (const p of s?.points ?? []) {
      const d = metres(at, p);
      if (d <= NEAR_M && (!best || d < best.metres)) best = { id, by: 'position', metres: Math.round(d) };
    }
  }
  return best;
}

// Distance of a point from a polyline, and how far along it the nearest point is.
function along(line, at, lat0) {
  const pts = line.map((p) => flat(p, lat0)), q = flat(at, lat0);
  let best = { d: Infinity, arc: 0 }, run = 0;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
    const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy || 1, len = Math.sqrt(len2);
    const t = Math.max(0, Math.min(1, ((q[0] - ax) * dx + (q[1] - ay) * dy) / len2));
    const d = Math.hypot(q[0] - ax - t * dx, q[1] - ay - t * dy);
    if (d < best.d) best = { d, arc: run + t * len };
    run += len;
  }
  return best;
}

/**
 * A feed line the map does not draw by decision (decision log 2026-11-01): "a rail line that runs one way only and stops
 * only where other lines stop is not drawn or listed". The feed's trips of such a line are positioning trains.
 * Nothing is named: the line is found from the trips' directions and the stations other lines serve.
 */
export function positioningOnly(feed, name) {
  const line = feed.lines.get(name);
  if (!line || Object.keys(line.patterns).length !== 1) return false;
  const others = new Set();
  for (const [n, l] of feed.lines) if (n !== name) for (const id of l.served) others.add(id);
  return line.served.size > 0 && [...line.served].every((id) => others.has(id));
}

/**
 * feed   buildFeed()'s result, plus { sha256 } if known
 * data   { meta, stations: [features], routes: [features], sheets: { id: [features] } }
 * today  YYYYMMDD (the feed's first day looked at)
 * published  optional { version, sha256, local } for the feed RTD publishes now
 */
export function truth({ feed, data, today, published = null }) {
  const out = [];
  const mapStations = data.stations.filter((f) => f.properties.served);
  const mapRail = new Map(); // line -> pieces (slot 0 geometries)
  for (const f of data.routes) {
    const p = f.properties;
    if (p.mode !== 'rail') continue;
    if (!mapRail.has(p.route)) mapRail.set(p.route, []);
    if ((p.slot ?? 0) === 0) mapRail.get(p.route).push(...(f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates));
  }
  const endsOf = new Map((data.meta?.rail ?? []).map((r) => [r.route, r.ends ?? []]));

  // truth-feed
  const { start, end, version } = feed.info;
  if (!start || !end || today < start || today > end) {
    out.push(finding('truth-feed', { target: 'feed dates', text: `The feed covers ${start ?? '?'} to ${end ?? '?'}, which does not include today (${today}).`, measure: { start, end, today } }));
  }
  const built = data.meta?.sources?.gtfs ?? null;
  if (!built) {
    out.push(finding('truth-feed', { target: 'map feed', text: 'The map data does not say which feed it was built from.', measure: {} }));
  } else if (published) {
    const same = built.sha256 && published.sha256 ? built.sha256 === published.sha256 : built.version === published.version;
    if (!same) {
      out.push(finding('truth-feed', {
        target: 'map feed', text: `The map was built from feed ${built.version}, but RTD publishes ${published.version ?? 'a different one'} now.`,
        measure: { built: built.version, published: published.version }, evidence: { builtSha: built.sha256, publishedSha: published.sha256 ?? null, comparedWithLocalCopy: Boolean(published.local) },
      }));
    }
  }

  // truth-line
  const feedLines = new Set(feed.lines.keys());
  const mapLines = new Set(mapRail.keys());
  for (const l of [...feedLines].sort()) if (!mapLines.has(l) && !positioningOnly(feed, l)) {
    out.push(finding('truth-line', { target: `line ${l}`, text: `Line ${l} has ${feed.lines.get(l).trips} trip-days in the next ${feed.dates.length} days but is not on the map.`, measure: { trips: feed.lines.get(l).trips } }));
  }
  for (const l of [...mapLines].sort()) if (!feedLines.has(l)) {
    out.push(finding('truth-line', { target: `line ${l}`, text: `Line ${l} is on the map but has no trips in the next ${feed.dates.length} days.`, measure: { trips: 0 } }));
  }

  // Per line: stations, order, ends.
  const matched = new Map(); // line -> { byFeed: Map(feedId -> map feature), missing, extra }
  const summary = [];
  for (const l of [...feedLines].filter((x) => mapLines.has(x)).sort()) {
    const line = feed.lines.get(l);
    const mine = mapStations.filter((f) => words(f.properties.lines).includes(l));
    const byFeed = new Map(), extra = [], names = [];
    for (const f of mine) {
      const m = match(f, feed, line.served);
      if (!m) { extra.push(f); continue; }
      if (!byFeed.has(m.id)) byFeed.set(m.id, f);
      const a = norm(f.properties.label || f.properties.name), b = norm(feed.stations.get(m.id)?.name);
      if (a !== b && !b.includes(a) && !a.includes(b)) names.push({ map: f.properties.label || f.properties.name, feed: feed.stations.get(m.id)?.name, id: m.id });
    }
    const missing = [...line.served].filter((id) => !byFeed.has(id));
    matched.set(l, { byFeed, missing, extra });
    for (const f of extra) out.push(finding('truth-station', { target: `line ${l} / station ${f.properties.id}`, text: `The map gives line ${l} the station "${f.properties.name}", which none of the line's trips serve.`, measure: { mapStations: mine.length, feedStations: line.served.size }, evidence: { name: f.properties.name, at: f.geometry?.coordinates } }));
    for (const id of missing) out.push(finding('truth-station', { target: `line ${l} / station ${id}`, text: `The line ${l} trips serve "${feed.stations.get(id)?.name ?? id}", which the map does not give to the line.`, measure: { mapStations: mine.length, feedStations: line.served.size }, evidence: { feedId: id, at: feed.stations.get(id)?.points[0] } }));
    if (names.length) out.push(finding('truth-station', { target: `line ${l} / names`, severity: 'note', text: `${names.length} station name(s) on line ${l} differ from the feed's beyond abbreviation (names differ by design).`, measure: { differing: names.length }, evidence: { names } }));

    // Order: along the map's line, in the feed's most common pattern for each direction.
    const pieces = mapRail.get(l) ?? [];
    const orderFaults = [];
    const lat0 = mine[0]?.geometry?.coordinates?.[1] ?? 0;
    for (const [dir, ids] of Object.entries(line.common)) {
      const placed = [];
      for (const id of ids) {
        const f = byFeed.get(id);
        if (!f || !pieces.length) continue;
        let best = null;
        pieces.forEach((pc, i) => { const r = along(pc, f.geometry.coordinates, lat0); if (!best || r.d < best.d) best = { ...r, piece: i }; });
        if (best.d <= NEAR_M) placed.push({ id, name: f.properties.name, ...best });
      }
      const left = new Set();
      let cur = null, sign = 0;
      for (let i = 0; i < placed.length; i++) {
        const p = placed[i], prev = placed[i - 1];
        if (!prev || prev.piece !== p.piece) {
          if (prev) left.add(prev.piece);
          if (left.has(p.piece)) { orderFaults.push({ dir, at: p.name, why: 'the line leaves a stretch of the map and comes back' }); break; }
          cur = p.piece; sign = 0;
        } else {
          const s = Math.sign(p.arc - prev.arc);
          if (s && sign && s !== sign) { orderFaults.push({ dir, at: p.name, why: 'stations run back the other way along the line' }); break; }
          if (s) sign = s;
        }
      }
    }
    for (const o of orderFaults) out.push(finding('truth-order', { target: `line ${l} / order`, text: `On line ${l}, direction ${o.dir}, the feed's stations are out of order on the map at "${o.at}": ${o.why}.`, measure: { direction: o.dir }, evidence: o }));

    // Ends: the map's end stations against the ends of the most common pattern in each direction.
    const feedEnds = new Set(Object.values(line.common).flatMap((ids) => [ids[0], ids[ids.length - 1]]));
    const mapEndIds = new Set();
    for (const name of endsOf.get(l) ?? []) {
      // The map names its ends the way riders say them ("Mineral"), so find the line's own station by shared words.
      const f = endStation(name, mine);
      const m = f && match(f, feed, line.served);
      if (m) mapEndIds.add(m.id);
      else out.push(finding('truth-order', { target: `line ${l} / end ${name}`, severity: 'note', text: `The map's end "${name}" for line ${l} could not be matched to one of the line's stations.`, measure: {}, evidence: { name } }));
    }
    if (endsOf.has(l)) {
      for (const id of feedEnds) if (!mapEndIds.has(id)) out.push(finding('truth-order', { target: `line ${l} / end ${id}`, text: `Line ${l} trips end at "${feed.stations.get(id)?.name}", which the map does not give as an end of the line.`, measure: {}, evidence: { feedId: id } }));
      for (const id of mapEndIds) if (!feedEnds.has(id)) out.push(finding('truth-order', { target: `line ${l} / end ${id}`, text: `The map ends line ${l} at "${feed.stations.get(id)?.name}", which is not an end of the line's most common trips.`, measure: {}, evidence: { feedId: id } }));
    }
    const ok = !extra.length && !missing.length && !orderFaults.length;
    summary.push({ line: l, stations: line.served.size, ends: [...feedEnds].map((id) => feed.stations.get(id)?.name), ok });
  }

  // truth-drawn: what each drawing shows of each line. One finding per drawing. A fault when it is the
  // finest drawing or drops an end station; otherwise a note (coarser drawings thin stations on purpose,
  // and the check cannot know which thinning is wanted).
  const sheetIds = Object.keys(data.sheets);
  const finest = [...sheetIds].sort((a, b) => data.sheets[b].length - data.sheets[a].length)[0];
  for (const [id, features] of Object.entries(data.sheets)) {
    const showing = new Set(features.filter((f) => f.properties.kind === 'rail').map((f) => f.properties.route));
    const present = new Set(features.filter((f) => f.properties.kind === 'station').map((f) => String(f.properties.id)));
    const byLine = {};
    const gone = new Set(), goneEnds = new Set(); // distinct stations (a shared one counts once)
    for (const l of [...showing].sort()) {
      const m = matched.get(l);
      if (!m) continue;
      const ends = new Set(Object.values(feed.lines.get(l).common).flatMap((ids) => [ids[0], ids[ids.length - 1]]));
      for (const [feedId, f] of m.byFeed) {
        if (present.has(String(f.properties.id))) continue;
        const end = ends.has(feedId);
        (byLine[l] ??= []).push({ name: f.properties.name, mapId: f.properties.id, end });
        gone.add(f.properties.id);
        if (end) goneEnds.add(f.properties.id);
      }
    }
    const dropped = gone.size, droppedEnds = goneEnds.size;
    if (!dropped) continue;
    const lineCount = Object.keys(byLine).length;
    const fault = id === finest || droppedEnds > 0;
    out.push(finding('truth-drawn', {
      drawing: id, target: `drawing ${id}`, severity: fault ? 'fault' : 'note',
      text: `Drawing ${id}${id === finest ? ' (the finest)' : ''} shows ${showing.size} rail line(s) but has no station feature for ${dropped} station(s) across ${lineCount} line(s), ${droppedEnds} of them end stations.`,
      measure: { dropped, lines: lineCount, endStations: droppedEnds, finest: id === finest },
      evidence: { byLine },
    }));
  }

  // truth-bus
  const drawnBy = (id) => new Set((data.sheets[id] ?? []).filter((f) => ['bus', 'bus-pair', 'bus-label', 'bus-stack'].includes(f.properties.kind)).flatMap((f) => words(f.properties.routes)));
  // The map draws a family of routes under one code (its routes carry the feed's names in `gtfs`).
  const members = new Map();
  for (const f of data.routes) {
    const p = f.properties;
    if (p.mode === 'bus') members.set(p.route, new Set([p.route, ...words(p.gtfs)]));
  }
  const covers = (codes) => new Set([...codes].flatMap((c) => [...(members.get(c) ?? [c])]));
  const finestBus = covers(drawnBy(finest));
  const feedBus = feed.bus;
  // Routes served by an extra feed (directory extras/extra-feeds, e.g. HOP via Via/Passio) are
  // not in RTD's GTFS, so feed.bus never contains them. The build records them in meta.extras
  // only when the extra feed parses to lines with trips (paths and stops), and in
  // sources.<key>.drawn with that feed's service window. Count those as having trips when the
  // window covers today; a drawn route in neither feed is still phantom.
  const extraBus = new Set();
  for (const e of data.meta?.extras ?? []) if (e?.route) extraBus.add(e.route);
  for (const s of Object.values(data.meta?.sources ?? {})) {
    if (!s || typeof s !== 'object' || !Array.isArray(s.drawn)) continue;
    if (s.start && s.end && (today < s.start || today > s.end)) continue;
    for (const r of s.drawn) extraBus.add(r);
  }
  for (const r of [...feedBus].sort()) if (!finestBus.has(r)) out.push(finding('truth-bus', { drawing: finest, target: `route ${r}`, text: `Bus route ${r} has trips in the next ${feed.dates.length} days but is not in the finest drawing (${finest}).`, measure: {} }));
  const allDrawn = new Set(sheetIds.flatMap((id) => [...drawnBy(id)]));
  for (const r of [...allDrawn].sort()) {
    const names = members.get(r) ?? new Set([r]);
    if (![...names].some((n) => feedBus.has(n) || feedLines.has(n) || extraBus.has(n))) out.push(finding('truth-bus', { target: `route ${r}`, text: `Route ${r} is drawn on the map but has no trips in the feed's next ${feed.dates.length} days.`, measure: {}, evidence: { feedNames: [...names], extraFeedNames: [...extraBus] } }));
  }

  out.summary = summary;
  return out;
}

// --- command line ------------------------------------------------------------

async function loadData() {
  const dir = path.join(ROOT, 'public/data');
  const json = async (f) => JSON.parse(await readFile(path.join(dir, f), 'utf8'));
  const meta = await json('meta.json');
  const stations = (await json('stations.geojson')).features;
  const routes = (await json('routes.geojson')).features;
  const sheets = {};
  for (const f of await readdir(dir)) {
    const m = f.match(/^sheet-([\d.]+)\.geojson$/);
    if (m) sheets[m[1]] = (await json(f)).features;
  }
  return { meta, stations, routes, sheets };
}

const denverToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Denver' }).format(new Date()).replaceAll('-', '');

async function main() {
  const args = process.argv.slice(2);
  const arg = (n) => (args.includes(n) ? args[args.indexOf(n) + 1] : null);
  const today = (arg('--today') ?? '').replaceAll('-', '') || denverToday();
  const outFile = arg('--out') ?? path.join(ROOT, 'qa/.scratch/screen/truth/findings.json');
  let feed, data, published;
  try {
    const zip = await loadFeedZip({ cacheDir: path.join(ROOT, 'qa/.scratch/screen/feed') });
    feed = buildFeed(zip.texts, { today });
    published = { version: feed.info.version, sha256: zip.sha256, local: zip.local };
    data = await loadData();
  } catch (e) {
    console.error(`truth: could not read the feed or the map data: ${e.message}`);
    process.exit(2);
  }
  const findings = truth({ feed, data, today, published });
  const summary = findings.summary;
  await mkdir(path.dirname(outFile), { recursive: true });
  await writeFile(outFile, JSON.stringify({ today, feed: feed.info, built: data.meta.sources?.gtfs ?? null, summary, findings }, null, 2));
  for (const s of summary) console.log(`line ${s.line}: ${s.stations} stations, ends ${s.ends.join(' and ')}, ${s.ok ? 'matches' : 'DIFFERS'}`);
  console.log(`\n${findings.length} finding(s):`);
  for (const f of findings) console.log(`${f.severity.padEnd(5)} ${f.kind.padEnd(14)} ${f.drawing ?? '-'}  ${f.target}  ${f.text}`);
  console.log(`\nwritten ${outFile}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
