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
// A client that does not accept brotli gets the identity body from the same
// middleware, with the original weak ETag (see the identity branch below):
// leaving it to fall through let the edge serve it the variant tag.

const CANONICAL_HOST = 'map.chrisfnicholson.com';
const BARE_PAGES_HOST = 'rtd-system-map.pages.dev';

// The asset and the headers its body needs. Content-Type and Cache-Control are
// what Pages sends for this module; Vary keeps a cache from handing the brotli
// body to a client that asked for gzip. public/_routes.json leaves this one
// /vendor/ path out of its exclude rules so this Function runs for it.
const PRECOMPRESSED = '/vendor/maplibre-gl.mjs';
const PRECOMPRESSED_BR = '/vendor/maplibre-gl.mjs.br';

// The client's own Accept-Encoding list. Cloudflare rewrites the header a
// Function sees to "br, gzip" for every request and keeps the client's real
// value on request.cf.clientAcceptEncoding (Cloudflare HTTP headers docs).
// Reading only the header made the identity branch unreachable in production:
// an identity client was handed the brotli variant's ETag and got a 304
// against it (live #820 follow-up). Without a cf object (unit tests,
// non-Cloudflare runtimes) the header is already the client's own value.
function clientEncoding(request) {
  const cf = request.cf;
  if (cf && typeof cf === 'object') return cf.clientAcceptEncoding || '';
  return request.headers.get('accept-encoding') || '';
}

function acceptsBrotli(request) {
  return /\bbr\b/.test(clientEncoding(request));
}

// Strip a weak prefix, surrounding quotes (when present) and a trailing
// "-br" variant suffix from an ETag, returning the bare strong tag (or null
// when there is no usable tag). Live identity responses carried
// W/"<hash>-br": the asset server's tag cannot be trusted to arrive in one
// canonical shape, and when bareEtag used to fail it returned null, the
// branch set NO ETag header at all, and the runtime/edge supplied the
// contaminated variant tag for the identity body. So: parse leniently, and
// (below) never send a response with no explicitly-set ETag.
function bareEtag(raw) {
  let etag = (raw || '').trim().replace(/^W\//i, '').trim();
  if (etag.startsWith('"') && etag.endsWith('"') && etag.length >= 2) etag = etag.slice(1, -1);
  if (!etag || /["\s,]/.test(etag)) return null;
  if (etag.endsWith('-br')) etag = etag.slice(0, -3);
  return etag ? `"${etag}"` : null;
}

// Last-resort tag when the asset carries no parseable ETag: the SHA-256 of
// the exact body served. Self-consistent per variant (a client revalidates
// with the tag we sent, and we recompute over the same asset body).
async function hashEtag(bytes) {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `"${hex}"`;
}

// Exact If-None-Match membership (weak comparison, RFC 9110 §13.1.2):
// candidates have any W/ prefix stripped; callers compare against the
// per-variant tag, never a substring.
function ifNoneMatchIncludes(request, tag) {
  const header = (request.headers.get('if-none-match') || '').trim();
  if (!header || !tag) return false;
  if (header === '*') return true;
  const bare = tag.replace(/^W\//i, '');
  return header.split(',').map((t) => t.trim().replace(/^W\//i, '')).includes(bare);
}

async function precompressed(context) {
  const { request } = context;
  const url = new URL(request.url);
  if (url.pathname !== PRECOMPRESSED) return null;
  if (request.method !== 'GET' && request.method !== 'HEAD') return null;
  const assets = context.env?.ASSETS;
  if (!assets) return null;
  if (!acceptsBrotli(request)) {
    // Identity variant: own it here too. Falling through to context.next()
    // let Pages/the edge hand back an identity body carrying the *variant*
    // tag (W/"<hash>-br", live #587 follow-up), so a plain client could
    // revalidate against a tag belonging to the brotli body. Serve the plain
    // asset with its original weak ETag ("<hash>" without the -br suffix)
    // and match If-None-Match against that tag only.
    const asset = await assets.fetch(new URL(PRECOMPRESSED, url.origin));
    if (!asset.ok || (asset.headers.get('content-type') || '').includes('text/html')) return null;
    let base = bareEtag(asset.headers.get('etag'));
    const bytes = await asset.arrayBuffer();
    if (!base) base = await hashEtag(bytes);
    // Explicit, unconditional: the returned response's ETag header is set
    // here, never inherited from asset.body/the runtime (live defect).
    const identityEtag = `W/${base}`;
    // Pre-encode with a coding the client accepts (gzip, else deflate) so
    // the body is already in its final coding with an exact Content-Length,
    // and encodeBody:'manual' stops any second pass; the edge passes an
    // accepted coding through. The identity *tag* stays W/"<hash>" for every
    // coding, since the decoded body is identical. Clients accepting neither
    // get the plain body.
    const ae = clientEncoding(request);
    const coding = /\bgzip\b/.test(ae) ? 'gzip' : /\bdeflate\b/.test(ae) ? 'deflate' : null;
    let body = bytes;
    if (coding) {
      const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream(coding));
      body = await new Response(stream).arrayBuffer();
    }
    const headers = new Headers({
      'Content-Type': 'application/javascript; charset=utf-8',
      'Content-Encoding': coding || 'identity',
      'Content-Length': String(body.byteLength),
      Vary: 'Accept-Encoding',
      // private + CDN no-store: a shared/edge cache must not serve a stale
      // variant-tagged copy of this URL to the other variant. The browser
      // cache still revalidates (304s above/below) as before.
      'Cache-Control': 'private, max-age=0, must-revalidate, no-transform',
      'CDN-Cache-Control': 'no-store',
      ETag: identityEtag,
    });
    if (ifNoneMatchIncludes(request, identityEtag)) return new Response(null, { status: 304, headers });
    return new Response(request.method === 'HEAD' ? null : body, { status: 200, headers, encodeBody: 'manual' });
  }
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
  // bareEtag also strips a pre-existing "-br" suffix, so a stale/contaminated
  // asset tag ("<hash>-br") never double-suffixes to "<hash>-br-br".
  let etag = bareEtag(asset.headers.get('etag'));
  let body = asset.body;
  if (!etag) {
    const bytes = await asset.arrayBuffer();
    etag = await hashEtag(bytes);
    body = bytes;
  }
  const variantEtag = `${etag.slice(0, -1)}-br"`;
  const headers = new Headers({
    'Content-Type': 'application/javascript; charset=utf-8',
    'Content-Encoding': 'br',
    Vary: 'Accept-Encoding',
    'Cache-Control': 'private, max-age=0, must-revalidate, no-transform',
    'CDN-Cache-Control': 'no-store',
    ETag: variantEtag,
  });
  // A repeat visit revalidates: answer 304 when the browser already has this body,
  // so it costs no bytes, as the static asset's own 304 did. Match a listed
  // ETag exactly (weak comparison, per RFC 9110 §13.1.2) — never a substring,
  // which is how the identity body's W/"<hash>" used to match the .br "<hash>".
  if (ifNoneMatchIncludes(request, variantEtag)) return new Response(null, { status: 304, headers });
  // A HEAD keeps the headers and drops the body, as the asset server does.
  // encodeBody: 'manual' is required for a body that is already compressed: by
  // default the runtime compresses it again to match Content-Encoding, which
  // would hand the browser brotli inside brotli (Cloudflare Workers Response docs).
  return new Response(request.method === 'HEAD' ? null : body, { status: 200, headers, encodeBody: 'manual' });
}

// The page itself (`/`): Cloudflare Pages answers the front page through the
// Function without an ETag and with a Last-Modified that moves on every
// request, so the offline worker's background check (sw.js) re-downloaded the
// whole 31 KB compressed HTML on every return visit though it was unchanged
// (#1229). Give it a stable validator from the asset's own ETag (or, if the
// asset has none, from the bytes served) and answer If-None-Match with 304.
// The body stays whatever context.next() serves (already compressed for the
// client); only the validator headers change.
async function indexPage(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  if (url.pathname !== '/' && url.pathname !== '/index.html') return null;
  if (request.method !== 'GET' && request.method !== 'HEAD') return null;
  const assets = env?.ASSETS;
  let tag = null;
  let cacheControl = 'public, max-age=0, must-revalidate';
  if (assets) {
    try {
      const asset = await assets.fetch(new Request(new URL('/index.html', url.origin), { method: 'HEAD' }));
      if (asset.ok) {
        tag = bareEtag(asset.headers.get('etag'));
        cacheControl = asset.headers.get('cache-control') || cacheControl;
      }
    } catch { /* no ASSETS binding: fall through to the response below */ }
  }
  if (!tag) {
    const response = await context.next();
    if (response.status !== 200) return response;
    const bytes = await response.arrayBuffer();
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
    tag = `"${hex}"`;
    const etag = `W/${tag}`;
    if (ifNoneMatchIncludes(request, etag)) {
      return new Response(null, { status: 304, headers: { ETag: etag, 'Cache-Control': cacheControl } });
    }
    const headers = new Headers(response.headers);
    headers.set('ETag', etag);
    headers.delete('Last-Modified');
    return new Response(response.status === 204 || request.method === 'HEAD' ? null : bytes, {
      status: response.status, statusText: response.statusText, headers, encodeBody: 'manual',
    });
  }
  const etag = `W/${tag}`;
  if (ifNoneMatchIncludes(request, etag)) {
    return new Response(null, { status: 304, headers: { ETag: etag, 'Cache-Control': cacheControl } });
  }
  const response = await context.next();
  if (response.status !== 200) return response;
  const headers = new Headers(response.headers);
  headers.set('ETag', etag);
  headers.delete('Last-Modified');
  return new Response(response.body, {
    status: response.status, statusText: response.statusText, headers, encodeBody: 'manual',
  });
}

// --- Byte ranges on the dev server (#1077) ------------------------------------------------
//
// `wrangler pages dev` serves static assets whole whatever Range asks (miniflare's
// asset server has no byte-range support), while the live site answers a PMTiles
// read with 206 and just the slice. A slow-network measurement on the dev server
// therefore counted whole archives (9.3 MB where the live site sent 0.6 MB) and
// landed late for it. In dev, scripts/lib/serve-page.mjs hands this Function a
// _routes.json that lets /tiles/*.pmtiles through (production's tracked
// _routes.json still excludes all of /tiles) and scripts/dev.mjs sets
// DEV_BYTE_RANGES; this answers the range from the asset the way a byte-serving
// host does. Only a single range: the PMTiles loader never asks for more than
// one, and for anything else the whole file (200) is a valid answer.
const BYTE_RANGE = /^\s*bytes\s*=\s*(\d*)\s*-\s*(\d*)\s*$/i;

// The one range a header asks for, or null to answer with the whole file.
// 'unsatisfiable' is the 416 case (RFC 9110: a valid range that starts at or
// past the end); a malformed or reversed spec is ignored, so the file is sent.
export function rangeOf(header, length) {
  const match = BYTE_RANGE.exec(header ?? '');
  if (!match) return null;
  const [, first, last] = match;
  if (first === '' && last === '') return null;
  if (first === '') {
    const suffix = Number(last);
    if (suffix === 0) return 'unsatisfiable';
    return { start: Math.max(0, length - suffix), end: length - 1 };
  }
  const start = Number(first);
  if (start >= length) return 'unsatisfiable';
  const end = last === '' ? length - 1 : Math.min(Number(last), length - 1);
  if (end < start) return null;
  return { start, end };
}

async function devRange(context) {
  const { request, env } = context;
  if (env?.DEV_BYTE_RANGES !== '1') return null;
  if (request.method !== 'GET' && request.method !== 'HEAD') return null;
  const url = new URL(request.url);
  if (!url.pathname.startsWith('/tiles/') || !url.pathname.endsWith('.pmtiles')) return null;
  const header = request.headers.get('range');
  if (!header) return null;
  // Ask for the whole asset (no Range): the dev asset server ignores it anyway,
  // and this stays one code path if it ever learns to answer ranges.
  const asset = await env.ASSETS.fetch(new URL(url.pathname, url.origin));
  // A missing file comes back as the front page (200 text/html); leave that as it is.
  if (!asset.ok || (asset.headers.get('content-type') ?? '').includes('text/html')) return asset;
  const body = await asset.arrayBuffer();
  const headers = new Headers({ 'accept-ranges': 'bytes', 'content-type': 'application/octet-stream' });
  const etag = asset.headers.get('etag');
  if (etag) headers.set('etag', etag);
  const range = rangeOf(header, body.byteLength);
  if (range === 'unsatisfiable') {
    headers.set('content-range', `bytes */${body.byteLength}`);
    return new Response(null, { status: 416, headers });
  }
  if (!range) {
    headers.set('content-length', String(body.byteLength));
    return new Response(body, { status: 200, headers });
  }
  const slice = body.slice(range.start, range.end + 1);
  headers.set('content-length', String(slice.byteLength));
  headers.set('content-range', `bytes ${range.start}-${range.end}/${body.byteLength}`);
  return new Response(request.method === 'HEAD' ? null : slice, { status: 206, headers });
}

export async function onRequest(context) {
  const ranged = await devRange(context);
  if (ranged) return ranged;
  const url = new URL(context.request.url);
  // A trailing dot is the same host spelled differently; canonicalise it too.
  if (url.hostname.replace(/\.$/, '') !== BARE_PAGES_HOST) {
    const pre = await precompressed(context);
    if (pre) return pre;
    return (await indexPage(context)) ?? context.next();
  }
  if (context.request.method !== 'GET' && context.request.method !== 'HEAD') return context.next();
  const target = `https://${CANONICAL_HOST}${url.pathname}${url.search}`;
  // Bounded caching: a 301 can otherwise be held indefinitely by a browser,
  // which would outlive any future decision to undo this mapping.
  return new Response(null, { status: 301, headers: { Location: target, 'Cache-Control': 'public, max-age=86400' } });
}
