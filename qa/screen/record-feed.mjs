// Record one real snapshot of the Live relay to a fixture that qa/screen/live.mjs replays.
// The positions and alerts are RTD's own, exactly as the relay sent them; nothing is moved,
// added or made up. The fixture also carries each vehicle's reported next stop (RTD's stops
// file) so a replay can judge whether the arrow points at that stop.
//
//   npm run dev & npm run dev:live
//   node qa/screen/record-feed.mjs --url http://127.0.0.1:8788
//
// The default output is qa/screen/fixtures/live-feed.json. The recorded wrapper labels the
// data as recorded; the `snapshot` inside is the relay's own message shape.
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyMessage, message } from '../../public/js/realtime.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const FIXTURE = new URL('./fixtures/live-feed.json', import.meta.url);
const arg = (a, n) => { const i = a.indexOf(n); return i >= 0 ? a[i + 1] : null; };

async function stopPoints() {
  const doc = JSON.parse(await readFile(path.join(ROOT, 'public/data/stops.geojson'), 'utf8'));
  const byId = new Map();
  for (const f of doc.features ?? []) {
    const id = f?.properties?.id;
    if (id == null || !f.geometry?.coordinates) continue;
    byId.set(String(id), { at: f.geometry.coordinates, name: f.properties.name ?? '' });
  }
  return byId;
}

export function nextStopsOf(snapshot, stops) {
  const next = {};
  for (const row of snapshot?.vehicles?.list ?? []) {
    const stop = row?.[9] == null ? '' : String(row[9]);
    const hit = stop && stops.get(stop);
    if (hit) next[String(row[0])] = { stop, at: hit.at, name: hit.name };
  }
  return next;
}

async function main(argv) {
  const url = arg(argv, '--url') ?? 'http://127.0.0.1:8788';
  const out = path.resolve(arg(argv, '--out') ?? fileURLToPath(FIXTURE));
  const waitS = Number(arg(argv, '--wait') ?? 60);
  const wsUrl = new URL('/live/stream', url);
  wsUrl.protocol = wsUrl.protocol === 'https:' ? 'wss:' : 'ws:';
  const stops = await stopPoints();
  const socket = new WebSocket(wsUrl.href);
  let latest = null, saved = false;

  const finish = async (why) => {
    if (saved) return;
    saved = true;
    clearTimeout(timer);
    try { socket.close(); } catch { /* already closed */ }
    if (!latest?.vehicles?.list?.length) throw new Error(`no vehicles in the relay's snapshot (${why})`);
    const snapshot = message(latest, 'snapshot');
    const nextStops = nextStopsOf(snapshot, stops);
    const doc = {
      version: 1,
      recorded: true,
      label: 'Recorded real RTD positions and alerts, captured from the Live relay. Not invented or moved.',
      source: "RTD's GTFS-realtime feeds via the local Live relay (live/src/worker.mjs)",
      capturedAt: new Date().toISOString(),
      snapshot,
      nextStops,
    };
    await writeFile(out, `${JSON.stringify(doc, null, 1)}\n`);
    const ages = snapshot.vehicles.list.map((r) => snapshot.vehicles.at - r[7]).sort((a, b) => a - b);
    console.log(`wrote ${path.relative(ROOT, out)}: ${snapshot.vehicles.list.length} vehicles, ${snapshot.alerts?.list?.length ?? 0} alerts, ${Object.keys(nextStops).length} next stops, vehicle age ${ages[0]}..${ages[ages.length - 1]}s`);
  };
  const timer = setTimeout(() => finish('timed out').catch((e) => { console.error(e.message); process.exitCode = 1; }), waitS * 1000);
  socket.onmessage = (event) => {
    try {
      const m = JSON.parse(event.data);
      if (m.kind === 'snapshot') latest = applyMessage(null, m);
      else if (m.kind === 'update') latest = applyMessage(latest, m);
      else return;
      if (!latest?.vehicles?.list?.length) return;
      const age = Date.now() / 1000 - latest.vehicles.at;
      if (latest.vehicles.at > 0 && age <= 90) finish('fresh snapshot').catch((e) => { console.error(e.message); process.exitCode = 1; });
    } catch { /* not our message */ }
  };
  socket.onerror = () => { console.error(`could not connect to ${wsUrl.href}`); process.exitCode = 2; };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2)).catch((e) => { console.error(e); process.exitCode = 2; });
