// #1209: what the search box must find, from the built data alone.
//
// The targets are every rail station, every bus route and every Park-n-Ride in
// public/data, and the queries are the ways a rider types them: the exact name,
// it in lowercase, a common short form (no "Station", "&" for "and"), and one
// typo (a letter dropped, a letter wrong, two letters the other way round).
// Nothing here is a hand-written list of names: they all come from RTD's data.
//
// `first` is the first row the box shows (shortList's first item), and `right`
// says whether that row is the thing typed: the station, the route, the
// Park-n-Ride, or -- as DESIGN.md says -- the rail station a Park-n-Ride within
// 300 m of it is found as.

import { readFileSync } from 'node:fs';
import { buildIndex, find, shortList, describe, placeKind, metres } from '../../public/js/search/find.js';

const DATA = new URL('../../public/data/', import.meta.url);

export function loadWorld(dir = DATA) {
  const read = (name, fallback = null) => {
    try { return JSON.parse(readFileSync(new URL(name, dir))); } catch { return fallback; }
  };
  const directory = read('directory.json') ?? { routes: [], stations: [] };
  const facilities = read('facilities.geojson');
  const stops = read('stops.geojson');
  const landmarks = read('landmarks.geojson');
  const areas = read('areas.geojson');
  const routeFeatures = read('routes.geojson')?.features ?? [];
  const index = buildIndex({ directory, facilities, stops, landmarks, areas, routeFeatures });
  return { index, directory, facilities, stops, landmarks, areas };
}

/** Every thing the issue names: rail stations, bus routes, Park-n-Rides. */
export function targetsOf({ directory, facilities }) {
  const targets = [];
  for (const s of directory.stations ?? []) targets.push({ kind: 'station', id: s.id, name: s.label || s.name, at: s.at });
  for (const r of directory.routes ?? []) if (r.mode !== 'rail') targets.push({ kind: 'route', id: r.route, name: r.route });
  for (const f of facilities?.features ?? []) if (placeKind(f.properties) === 'Park-n-Ride') targets.push({ kind: 'place', id: f.properties.id, name: f.properties.name, at: f.geometry.coordinates });
  return targets;
}

const longestWord = (name) => String(name).split(/\s+/).filter((w) => /[a-z]/i.test(w)).sort((a, b) => b.length - a.length)[0] ?? '';

/** One typo of `name`: a dropped letter, a wrong letter, or two letters swapped. */
export function typoOf(name, style) {
  const w = longestWord(name);
  if (!w || w.length < 3) return null;
  const i = Math.floor(w.length / 2);
  if (style === 'drop') {
    if (w.length < 4) return null;
    // Delete a letter, never punctuation: the middle first, then outward.
    const order = [i, ...Array.from({ length: w.length }, (_, x) => x)].filter((x) => /[a-z0-9]/i.test(w[x]));
    for (const x of order) {
      const t = w.slice(0, x) + w.slice(x + 1);
      if (t.length >= 3) return name.replace(w, t);
    }
    return null;
  }
  if (style === 'wrong') {
    const ch = w[i];
    const sub = /[0-9]/.test(ch) ? '9' : /[a-z]/i.test(ch) ? (ch.toLowerCase() === 'x' ? 'z' : 'x') : null;
    return sub && sub !== ch ? name.replace(w, w.slice(0, i) + sub + w.slice(i + 1)) : null;
  }
  if (style === 'swap') {
    const j = i < w.length - 1 ? i : i - 1;
    return name.replace(w, w.slice(0, j) + w[j + 1] + w[j] + w.slice(j + 2));
  }
  return null;
}

/** The ways a rider types one name, each labeled. */
export function variantsOf(name) {
  const out = [['exact', name], ['lower', name.toLowerCase()]];
  if (/\bStation\b/i.test(name)) out.push(['no-station', name.replace(/\s*\bStation\b/i, '').trim()]);
  if (name.includes('&')) out.push(['amp-and', name.replace(/\s*&\s*/g, ' and ')]);
  else if (/\band\b/i.test(name)) out.push(['and-amp', name.replace(/\s+and\s+/i, ' & ')]);
  for (const style of ['drop', 'wrong', 'swap']) {
    const q = typoOf(name, style);
    if (q && q !== name) out.push([`typo-${style}`, q]);
  }
  return out;
}

/** The first row the box shows for `query`, or null. */
export const firstOf = (index, query) => shortList(find(index, query))[0]?.[1]?.[0] ?? null;

/** Whether a shown row is the thing typed. */
export function isRight(item, target) {
  if (!item) return false;
  if (target.kind === 'station') return item.kind === 'station' && String(item.e.s.id) === String(target.id);
  if (target.kind === 'route') return item.kind === 'route' && item.e.r.route === target.id;
  // A Park-n-Ride within 300 m of a rail station is found as that station (DESIGN.md).
  if (item.kind === 'place') return String(item.e.p.id) === String(target.id);
  if (item.kind === 'station' && target.at && item.e.s.at) return metres(item.e.s.at, target.at) <= 300;
  return false;
}

/** A shown row as a short, stable name, for the report. */
export function nameOf(item) {
  if (!item) return '(nothing)';
  return `${item.kind}: ${describe(item).main}`;
}

/** Run every target through every one of its queries. */
export function runMatrix(index, targets) {
  const counts = {};
  const misses = [];
  for (const t of targets) {
    for (const [variant, query] of variantsOf(t.name)) {
      const item = firstOf(index, query);
      const ok = isRight(item, t);
      const key = `${t.kind}/${variant.split('-')[0] === 'typo' ? 'typo' : variant}`;
      counts[key] ??= { right: 0, all: 0 };
      counts[key].all++;
      if (ok) counts[key].right++;
      else misses.push({ kind: t.kind, id: t.id, name: t.name, variant, query, first: nameOf(item) });
    }
  }
  return { counts, misses };
}

/** The cause of a miss, in the report's words. */
export function causeOf(miss) {
  if (!miss.variant.startsWith('typo')) return 'short form did not lead';
  const w = longestWord(miss.name);
  const n = miss.variant === 'typo-drop' ? Math.max(0, w.length - 1) : w.length;
  return n < 4
    ? `${n}-letter word: a slip is only forgiven in words of four or more letters`
    : 'a slip was forgiven but another thing led';
}
