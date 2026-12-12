// RTD's feed shapes (shapes.txt) per route name, for the shape checks. The feed reader in
// feed.mjs leaves shapes out (the truth check does not need them); this reads just the three
// files needed here. Optional: without a feed the checks use RTD's route lines alone.
import { readFile } from 'node:fs/promises';
import { unzipSync } from 'fflate';
import { csvRows, readCsv } from '../../../scripts/lib/gtfs.mjs';
import { FEED_URL } from './feed.mjs';

const base = (n) => n.split('/').pop();

/** { shapes: Map(route name -> [[[lon,lat]...], ...]), source } from a zip's bytes. */
export function feedShapes(bytes, { want = null } = {}) {
  const zipped = unzipSync(bytes, { filter: (f) => ['routes.txt', 'trips.txt', 'shapes.txt'].includes(base(f.name)) });
  const dec = new TextDecoder();
  const t = Object.fromEntries(Object.entries(zipped).map(([n, d]) => [base(n), dec.decode(d)]));
  if (!t['shapes.txt']) throw new Error('the feed has no shapes.txt');
  const name = new Map(readCsv(t['routes.txt']).map((r) => [r.route_id, r.route_short_name || r.route_id]));
  const shapeRoute = new Map(); // shape_id -> route name (the first trip's)
  for (const trip of readCsv(t['trips.txt'])) if (trip.shape_id && !shapeRoute.has(trip.shape_id)) shapeRoute.set(trip.shape_id, name.get(trip.route_id));
  const rows = csvRows(t['shapes.txt']);
  const head = rows.next().value;
  const [ci, cs, cx, cy] = ['shape_id', 'shape_pt_sequence', 'shape_pt_lon', 'shape_pt_lat'].map((n) => head.indexOf(n));
  const pts = new Map();
  for (const r of rows) {
    const route = shapeRoute.get(r[ci]);
    if (!route || (want && !want.has(route))) continue;
    (pts.get(r[ci]) ?? pts.set(r[ci], []).get(r[ci])).push([+r[cs], +r[cx], +r[cy]]);
  }
  const shapes = new Map();
  for (const [id, list] of pts) {
    const route = shapeRoute.get(id);
    (shapes.get(route) ?? shapes.set(route, []).get(route)).push(list.sort((a, b) => a[0] - b[0]).map(([, x, y]) => [x, y]));
  }
  return shapes;
}

/** The feed's shapes from RTD_GTFS_ZIP (a file) or, failing that, the published zip; null if neither can be had. */
export async function loadShapes({ file = process.env.RTD_GTFS_ZIP, want } = {}) {
  try {
    let bytes;
    if (file) bytes = new Uint8Array(await readFile(file));
    else {
      const res = await fetch(FEED_URL);
      if (!res.ok) throw new Error(`downloading the feed: ${res.status}`);
      bytes = new Uint8Array(await res.arrayBuffer());
    }
    return { shapes: feedShapes(bytes, { want }), source: file ? 'file' : 'download' };
  } catch (e) {
    return { shapes: null, source: `none (${e.message})` };
  }
}
