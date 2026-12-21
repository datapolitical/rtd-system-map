// Live: the page's WebSocket to the relay (live/src/worker.mjs). One Durable
// Object serves every viewer, so it's always the same one here.

const json = (body, status, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers } });

export function onRequest({ request, env }) {
  if (request.method !== 'GET') return json({ error: 'Method not allowed' }, 405);
  if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return json({ error: 'WebSocket upgrade required' }, 426, { Upgrade: 'websocket' });
  // Browsers send Origin on a WebSocket handshake. Another site can't quietly
  // stream through this one's relay.
  const origin = request.headers.get('Origin');
  if (origin && origin !== new URL(request.url).origin) return json({ error: 'Origin not allowed' }, 403);
  if (!env.LIVE_ROOM) return json({ error: 'The live relay is not set up' }, 503);
  const room = env.LIVE_ROOM.get(env.LIVE_ROOM.idFromName('rtd'));
  // A page with only a stop's or a station's card open asks for that (`?for=card`): it is sent
  // its stops' predictions, not the vehicles.
  const q = new URL(request.url).searchParams;
  const card = q.get('for') === 'card';
  const gz = q.get('gz') === '1'; // page advertises it can gunzip binary frames (#544)
  const params = new URLSearchParams(card ? { for: 'card' } : {});
  if (gz) params.set('gz', '1');
  // `?all=1`: also send the vehicles that have no trip (deadheading, between runs), marked trip null.
  // Only the Next Ride page asks; this map's own page never does and is sent what it always was.
  if (!card && q.get('all') === '1') params.set('all', '1');
  return room.fetch(new Request(`https://live-room.internal/stream${params.size ? `?${params}` : ''}`, request));
}
