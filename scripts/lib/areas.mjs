// The areas search can find by name (#1007). The base map's ground already
// carries the districts a rider types ("Upper Downtown", "Lower Downtown")
// and the cities around them ("Denver"). A district's directional parts
// ("Upper …", "Lower …") share a core name; when RTD's own search data also
// names that core (a landmark such as "Downtown Aquarium"), the core plus its
// city is a place riders mean ("Downtown Denver"), with the shared word as an
// alias ("Downtown"). Every name comes from the data; none is listed here.
import { ALL_PLACE_CLASSES, readPlaces } from './basenames.mjs';

// Position words that split a district into parts; not place names.
const POSITION = new Set(['north', 'south', 'east', 'west', 'northeast', 'northwest', 'southeast', 'southwest', 'upper', 'lower', 'central']);
const AREA_CLASSES = new Set(['suburb', 'quarter', 'neighbourhood']);
const MAX_CITY_KM = 15;

const fold = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const words = (s) => fold(s).split(/[^a-z0-9]+/).filter(Boolean);
const title = (ws) => ws.map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
const km = (a, b) => {
  const k = Math.PI / 180;
  const x = (b[0] - a[0]) * k * Math.cos(((a[1] + b[1]) / 2) * k);
  const y = (b[1] - a[1]) * k;
  return Math.hypot(x, y) * 6371;
};

function nearestCity(at, cities) {
  let best = null;
  for (const c of cities) {
    const d = km(at, c.at);
    if (!best || d < best.d || (d === best.d && String(c.name) < String(best.c.name))) best = { c, d };
  }
  return best;
}

/**
 * The area features to build from the ground's place records and RTD's
 * landmarks: one point per district core shared by directional parts and
 * named by the landmarks, at their average, named "<Core> <City>".
 */
export function areasFrom(names, landmarks = [], { maxCityKm = MAX_CITY_KM } = {}) {
  const cities = names.filter((n) => n.cls === 'city' || n.cls === 'town');
  const landmarkPhrases = landmarks
    .map((f) => words(f?.properties?.name ?? f?.name ?? '').join(' '))
    .filter(Boolean);
  const notable = (core) => landmarkPhrases.some((p) => p === core || p.startsWith(`${core} `) || p.endsWith(` ${core}`) || p.includes(` ${core} `));
  const groups = new Map();
  for (const area of names) {
    if (!AREA_CLASSES.has(area.cls) || !Array.isArray(area.at)) continue;
    const ws = words(area.name);
    let i = 0;
    while (i < ws.length - 1 && POSITION.has(ws[i])) i++;
    if (!i) continue; // no directional part before the core
    const coreWords = ws.slice(i);
    if (!coreWords.length) continue;
    const core = coreWords.join(' ');
    if (!notable(core)) continue;
    const city = nearestCity(area.at, cities);
    if (!city || city.d > maxCityKm) continue;
    if (core === words(city.c.name).join(' ')) continue;
    const key = `${core}|${city.c.name}`;
    if (!groups.has(key)) groups.set(key, { coreWords, city: city.c, areas: [] });
    groups.get(key).areas.push(area);
  }
  const features = [];
  for (const group of groups.values()) {
    const points = new Map();
    for (const a of group.areas) points.set(a.at.map((v) => v.toFixed(5)).join(','), a.at);
    if (points.size < 2) continue;
    const all = [...points.values()];
    const at = [all.reduce((s, p) => s + p[0], 0) / all.length, all.reduce((s, p) => s + p[1], 0) / all.length]
      .map((v) => Number(v.toFixed(5)));
    const name = `${title(group.coreWords)} ${group.city.name}`;
    const aliases = [...new Set([title(group.coreWords), ...group.areas.map((a) => a.name)])]
      .filter((a) => words(a).join(' ') !== words(name).join(' '));
    features.push({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: at },
      properties: { name, aliases, city: group.city.name, area: true },
    });
  }
  return features.sort((a, b) => a.properties.name.localeCompare(b.properties.name));
}

/** The area features from the committed ground pack and built landmarks. */
export function areaSet(pack, landmarks = [], options = {}) {
  if (!pack) return [];
  const { names } = readPlaces(pack, { classes: ALL_PLACE_CLASSES });
  return areasFrom(names, landmarks, options);
}
