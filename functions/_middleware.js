// Canonical host: the bare pages.dev address sends people on to
// map.chrisfnicholson.com, keeping the path and query (issue #183).
// Branch and hash previews are different hosts (<branch>.rtd-system-map.pages.dev),
// so an exact match leaves them — and the canonical host itself — untouched.
// The #view fragment is never sent to the server; leaving it out of Location
// is deliberate, because a browser inherits the original fragment on a 3xx
// redirect whose Location has none (RFC 9110 §10.2.2).
//
// It also serves the one vendored file as its own precompressed body (#587):
// see the brotli note in scripts/vendor.mjs. Pages compresses too, but at its own
// setting; the q11 body here is 61 KB smaller, and on Fast 4G that is ~300 ms of
// the wait before rtd:main (rtd:main lands ~50 ms after this file finishes).
// Any other request, or one that does not accept brotli, goes through
// context.next() exactly as before.

const CANONICAL_HOST = 'map.chrisfnicholson.com';
const BARE_PAGES_HOST = 'rtd-system-map.pages.dev';

// The asset and the headers its body needs. Content-Type and Cache-Control are
// what Pages sends for this module; Vary keeps a cache from handing the brotli
// body to a client that asked for gzip. public/_routes.json leaves this one
// /vendor/ path out of its exclude rules so this Function runs for it.
const PRECOMPRESSED = '/vendor/maplibre-gl.mjs';
const PRECOMPRESSED_BR = '/vendor/maplibre-gl.mjs.br';

function acceptsBrotli(request) {
  return /\bbr\b/.test(request.headers.get('accept-encoding') || '');
}

async function precompressed(context) {
  const { request } = context;
  const url = new URL(request.url);
  if (url.pathname !== PRECOMPRESSED) return null;
  if (request.method !== 'GET' && request.method !== 'HEAD') return null;
  if (!acceptsBrotli(request)) return null;
  const assets = context.env?.ASSETS;
  if (!assets) return null;
  // The .br file is a static asset; the asset server answers it like any file.
  const asset = await assets.fetch(new URL(PRECOMPRESSED_BR, url.origin));
  // A missing asset can come back as the site's HTML (the SPA fallback answers
  // 200 with index.html), which would be served as brotli garbage. Only take a
  // real, non-HTML body.
  if (!asset.ok || (asset.headers.get('content-type') || '').includes('text/html')) return null;
  // This variant gets its own strong ETag, derived from the asset's. Pages
  // gives the plain module a weak ETag over the same hash (W/"<hash>" for the
  // identity body, "<hash>" for the .br file): reusing it made a brotli client
  // holding the identity body match here and be handed a 304 for a body it
  // does not have, so it kept the 1.1 MB identity copy (live, #587 follow-up).
  const rawEtag = (asset.headers.get('etag') || '').trim();
  const etag = /^W\//i.test(rawEtag) ? rawEtag.replace(/^W\//i, '') : rawEtag;
  const variantEtag = etag.startsWith('"') && etag.endsWith('"') ? `${etag.slice(0, -1)}-br"` : etag || null;
  const headers = new Headers({
    'Content-Type': 'application/javascript; charset=utf-8',
    'Content-Encoding': 'br',
    Vary: 'Accept-Encoding',
    'Cache-Control': 'public, max-age=0, must-revalidate, no-transform',
  });
  if (variantEtag) headers.set('ETag', variantEtag);
  // A repeat visit revalidates: answer 304 when the browser already has this body,
  // so it costs no bytes, as the static asset's own 304 did. Match a listed
  // ETag exactly (weak comparison, per RFC 9110 §13.1.2) — never a substring,
  // which is how the identity body's W/"<hash>" used to match the .br "<hash>".
  const ifNoneMatch = (request.headers.get('if-none-match') || '').trim();
  const candidates = ifNoneMatch === '*' ? ['*'] : ifNoneMatch.split(',').map((tag) => tag.trim().replace(/^W\//i, ''));
  if (variantEtag && candidates.includes(variantEtag)) return new Response(null, { status: 304, headers });
  // A HEAD keeps the headers and drops the body, as the asset server does.
  // encodeBody: 'manual' is required for a body that is already compressed: by
  // default the runtime compresses it again to match Content-Encoding, which
  // would hand the browser brotli inside brotli (Cloudflare Workers Response docs).
  return new Response(request.method === 'HEAD' ? null : asset.body, { status: 200, headers, encodeBody: 'manual' });
}

export async function onRequest(context) {
  const url = new URL(context.request.url);
  // A trailing dot is the same host spelled differently; canonicalise it too.
  if (url.hostname.replace(/\.$/, '') !== BARE_PAGES_HOST) {
    const pre = await precompressed(context);
    return pre ?? context.next();
  }
  if (context.request.method !== 'GET' && context.request.method !== 'HEAD') return context.next();
  const target = `https://${CANONICAL_HOST}${url.pathname}${url.search}`;
  // Bounded caching: a 301 can otherwise be held indefinitely by a browser,
  // which would outlive any future decision to undo this mapping.
  return new Response(null, { status: 301, headers: { Location: target, 'Cache-Control': 'public, max-age=86400' } });
}
