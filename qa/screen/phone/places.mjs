// The 12 places of the flicker and hand-over checks: some pins' places, downtown, and a seeded sample of stations. Pure.
import { hashSeed, mulberry32, shuffle } from '../grid.mjs';

const near = (a, b, d = 0.02) => Math.abs(a.lat - b.lat) < d && Math.abs(a.lon - b.lon) < d;

/**
 * pins: pins.json's pins (with `view`), hub: [lon, lat], stations: stations.geojson features. n places: `nPins` pins' places (distinct),
 * downtown (the hub), the rest a seeded sample of stations at least 0.02 degrees from any chosen place.
 */
export function choosePlaces({ pins, hub, stations, seed = 'phone-2026', n = 12, nPins = 5 }) {
  const rand = mulberry32(hashSeed(seed)), out = [{ name: 'downtown', why: 'the hub', lat: hub[1], lon: hub[0] }];
  const take = (p) => { if (!out.some((q) => near(p, q))) out.push(p); };
  for (const pin of shuffle(pins.filter((p) => p.view), rand)) { if (out.length >= 1 + nPins) break; take({ name: `pin ${pin.id}`, why: 'a pin', lat: pin.view.lat, lon: pin.view.lon }); }
  for (const s of shuffle(stations.filter((x) => x.properties?.name && x.geometry?.type === 'Point'), rand)) {
    if (out.length >= n) break;
    take({ name: `station ${s.properties.name}`, why: 'seeded sample', lat: s.geometry.coordinates[1], lon: s.geometry.coordinates[0] });
  }
  return out.slice(0, n).map((p, i) => ({ ...p, id: `p${String(i + 1).padStart(2, '0')}`, lat: Math.round(p.lat * 1e5) / 1e5, lon: Math.round(p.lon * 1e5) / 1e5 }));
}
