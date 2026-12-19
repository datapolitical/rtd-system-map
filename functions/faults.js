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

// `npm run dev` serves only the site: the Live relay is a separate Worker
// (wrangler.toml), so a locally bound room can accept a request and never
// answer (measured: POST /faults hung for 15 s in the checks). Give the relay
// a short chance, so a local relay still works, then use the memory copy.
const RELAY_TIMEOUT_MS = 1500;
const localRequest = (request) => {
  try {
    const { hostname } = new URL(request.url);
    return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1' || hostname === '[::1]';
  } catch {
    return false;
  }
};

export async function onRequest({ request, env }) {
  const room = roomOf(env);
  if (room) {
    try {
      // Await inside the try: a relay that is bound but not running rejects
      // the fetch (rather than throwing), and the in-memory copy below must
      // still answer both GET and POST. Clone so a failed attempt leaves the
      // request readable.
      const pending = room.fetch(new Request('https://live-room.internal/faults', request.clone())).then((r) => r, () => null);
      const response = localRequest(request)
        ? await Promise.race([pending, new Promise((resolve) => setTimeout(() => resolve(null), RELAY_TIMEOUT_MS))])
        : await pending;
      // A relay that is up but not serving (a 5xx) is as good as down; the
      // memory copy below re-validates and answers the same routes. A 429
      // (rate limited) is the relay's real answer and is kept.
      if (response?.ok || response?.status === 429) return response;
    } catch {
      // Live relay unreachable (local dev, tests): fall back to in-memory.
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
