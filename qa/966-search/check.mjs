// #966: the five intersections from #962's search evidence. Each must return the right corner
// first (both streets named), or an honest nearest-stop answer -- never a stop on a different
// street. From qa/966-search: `node check.mjs`, after public/data is built.
import { readFileSync, existsSync } from 'node:fs';
import { buildIndex, find, shortList, describe } from '../../public/js/search/find.js';

const data = new URL('../../public/data/', import.meta.url);
if (!existsSync(new URL('stops.geojson', data))) {
  console.error('public/data is not built: run npm run build:data (or npm run build) first');
  process.exit(2);
}
const read = (name) => JSON.parse(readFileSync(new URL(name, data), 'utf8'));
const index = buildIndex({
  directory: read('directory.json'),
  facilities: read('facilities.geojson'),
  stops: read('stops.geojson'),
  routeFeatures: read('routes.geojson').features,
});

// The streets each query names, as the issue lists them.
const QUERIES = [
  ['17th and Broadway', ['17th', 'broadway']],
  ['13th and Broadway', ['13th', 'broadway']],
  ['Colorado and 17th', ['colorado', '17th']],
  ['Broadway and Alameda', ['broadway', 'alameda']],
  ['Colfax and Broadway', ['colfax', 'broadway']],
];

let bad = 0;
for (const [q, streets] of QUERIES) {
  const items = shortList(find(index, q)).flatMap(([, list]) => list);
  const d = items[0] ? describe(items[0]) : null;
  const first = d?.main ?? '';
  const corner = streets.every((s) => first.toLowerCase().includes(s));
  const nearest = !corner && /^Nearest to\b/.test(d?.sub ?? '');
  console.log(`${corner || nearest ? 'ok  ' : 'FAIL'} ${q} -> ${first || '(nothing)'}${d ? ` (${d.sub})` : ''}`);
  if (!corner && !nearest) bad++;
}
process.exit(bad ? 1 : 0);
