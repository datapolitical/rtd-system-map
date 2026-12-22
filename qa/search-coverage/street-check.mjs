import fs from 'node:fs';
import { buildIndex, find, shortList } from '../../public/js/search/find.js';
const read = (f) => JSON.parse(fs.readFileSync(new URL(`../../public/data/${f}`, import.meta.url), 'utf8'));
const index = buildIndex({
  directory: read('directory.json'), facilities: read('facilities.geojson'), stops: read('stops.geojson'),
  landmarks: read('landmarks.geojson'), routeFeatures: read('routes.geojson').features,
});
const stations = index.stations ?? [];
let bad = 0;
for (const word of ['Colfax', 'Federal', 'Alameda']) {
  const sharing = stations.filter((e) => new RegExp(`\\b${word}`, 'i').test(e.s.label || e.s.name || ''));
  const top = shortList(find(index, word)).flatMap(([, list]) => list).slice(0, 3);
  const topStations = top.filter((x) => x.kind === 'station').map((x) => x.e.s.label || x.e.s.name);
  const ok = sharing.some((e) => topStations.includes(e.s.label || e.s.name));
  console.log(`${word}: ${sharing.length} station(s) share it; top3 stations=${JSON.stringify(topStations)} -> ${ok ? 'OK' : 'MISSING'}`);
  if (!ok) bad++;
}
if (bad) { console.error(`${bad} street word(s) lost their station from the top 3`); process.exit(1); }
