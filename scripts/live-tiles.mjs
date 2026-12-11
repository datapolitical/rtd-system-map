// Writes live/src/tiles.json: the GraphQL grid the relay queries, derived from
// the bounds of the built routes (RTD's service geometry), padded a little so
// a vehicle just past the last stop still falls inside a tile. Run by
// build:data after the routes are drawn; never hand-edit the output.
import { readFileSync, writeFileSync } from 'node:fs';
import { tilesForBounds } from '../live/src/graphql.mjs';

const routes = JSON.parse(readFileSync(new URL('../public/data/routes.geojson', import.meta.url), 'utf8'));
let [w, s, e, n] = [Infinity, Infinity, -Infinity, -Infinity];
const walk = (c) => {
  if (typeof c[0] === 'number') { w = Math.min(w, c[0]); s = Math.min(s, c[1]); e = Math.max(e, c[0]); n = Math.max(n, c[1]); }
  else c.forEach(walk);
};
for (const f of routes.features) walk(f.geometry.coordinates);
if (!Number.isFinite(w)) throw new Error('live-tiles: no route geometry to derive bounds from');
const tiles = tilesForBounds([w, s, e, n]);
writeFileSync(new URL('../live/src/tiles.json', import.meta.url), `${JSON.stringify(tiles, null, 1)}\n`);
console.log(`live-tiles: ${tiles.length} tiles from routes bounds [${w}, ${s}, ${e}, ${n}]`);
