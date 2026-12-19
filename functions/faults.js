// Fault reports (#305): the page POSTs to /faults; this forwards to the
// LiveRoom object, which validates, stores (14 days) and alerts. With no
// relay bound (local dev, tests) an in-memory copy in faults.mjs serves the
// same routes, so the page and the checks see one behaviour either way.
import { MAX_BYTES, initialFaultState, recordReport, validateReport } from '../live/src/faults.mjs';

const memory = initialFaultState();
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

const roomOf = (env) => {
  try {
    return env.LIVE_ROOM?.get(env.LIVE_ROOM.idFromName('rtd')) ?? null;
  } catch {
    // Binding exists but worker not running (local dev without live relay)
    return null;
  }
};

export async function onRequest({ request, env }) {
  console.log('[faults] onRequest called', request.method, request.url);
  let room = null;
  try {
    room = roomOf(env);
    console.log('[faults] roomOf returned', room ? 'room' : 'null');
  } catch (e) {
    console.log('[faults] roomOf threw', e);
    room = null;
  }
  if (room) {
    try {
      return room.fetch(new Request('https://live-room.internal/faults', request));
    } catch (e) {
      console.log('[faults] room.fetch threw', e);
      // Live relay not reachable, fall back to in-memory
    }
  }
  if (request.method === 'GET') return json({ reports: memory.reports });
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  const text = await request.text();
  if (new TextEncoder().encode(text).length > MAX_BYTES) return json({ error: 'Too large' }, 413);
  let body;
  try { body = JSON.parse(text); } catch { return json({ error: 'Malformed' }, 400); }
  const report = validateReport(body);
  if (!report) return json({ error: 'Malformed' }, 400);
  const { status } = recordReport(memory, report, Date.now(), 'anon');
  return json({ ok: true }, status);
}
