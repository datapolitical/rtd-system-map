// Canonical host: the bare pages.dev address sends people on to
// map.chrisfnicholson.com, keeping the path and query (issue #183).
// Branch and hash previews are different hosts (<branch>.rtd-system-map.pages.dev),
// so an exact match leaves them — and the canonical host itself — untouched.
// The #view fragment is never sent to the server; leaving it out of Location
// is deliberate, because a browser inherits the original fragment on a 3xx
// redirect whose Location has none (RFC 9110 §10.2.2).

const CANONICAL_HOST = 'map.chrisfnicholson.com';
const BARE_PAGES_HOST = 'rtd-system-map.pages.dev';

export async function onRequest(context) {
  const url = new URL(context.request.url);
  // A trailing dot is the same host spelled differently; canonicalise it too.
  if (url.hostname.replace(/\.$/, '') !== BARE_PAGES_HOST) return context.next();
  if (context.request.method !== 'GET' && context.request.method !== 'HEAD') return context.next();
  const target = `https://${CANONICAL_HOST}${url.pathname}${url.search}`;
  // Bounded caching: a 301 can otherwise be held indefinitely by a browser,
  // which would outlive any future decision to undo this mapping.
  return new Response(null, { status: 301, headers: { Location: target, 'Cache-Control': 'public, max-age=86400' } });
}
