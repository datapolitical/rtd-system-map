import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { brotliDecompressSync, gunzipSync } from 'node:zlib';
import { onRequest } from '../functions/_middleware.js';

// The precompressed vendor asset (#587): the middleware answers
// /vendor/maplibre-gl.mjs with the q11 brotli body scripts/vendor.mjs writes,
// so Fast 4G saves the 61 KB Pages' own compression leaves. Anything else,
// or a client without brotli, goes through next() unchanged.

const brAsset = '/vendor/maplibre-gl.mjs.br';

async function run(url, { method = 'GET', encoding = 'gzip, deflate, br', assets = true, cfEncoding, inm } = {}) {
  let nextCalled = false;
  const assetRequests = [];
  const env = assets ? {
    ASSETS: {
      fetch: async (input) => {
        const path = typeof input === 'string' ? input : new URL(input).pathname;
        assetRequests.push(path);
        if (path === '/vendor/maplibre-gl.mjs') return new Response(await readFile(new URL('../public/vendor/maplibre-gl.mjs', import.meta.url)), { status: 200, headers: { 'content-type': 'application/javascript; charset=utf-8', etag: 'W/"vendor-br"' } });
        if (path !== brAsset) return new Response('not found', { status: 404 });
        return new Response(await readFile(new URL(`../public${brAsset}`, import.meta.url)), { status: 200, headers: { 'content-type': 'application/octet-stream', etag: '"vendor-br"' } });
      },
    },
  } : {};
  const headers = { ...(encoding ? { 'accept-encoding': encoding } : {}), ...(inm ? { 'if-none-match': inm } : {}) };
  const request = new Request(url, { method, headers });
  // Cloudflare sets request.cf on every request and keeps the client's real
  // Accept-Encoding on it; tests that model production set cfEncoding.
  if (cfEncoding !== undefined) request.cf = { clientAcceptEncoding: cfEncoding };
  const response = await onRequest({ request, env, next: async () => { nextCalled = true; return new Response('next'); } });
  return { response, nextCalled, assetRequests };
}

test('the vendor bundle is served as one q11 brotli body to a brotli client', async () => {
  const { response, nextCalled, assetRequests } = await run('https://map.chrisfnicholson.com/vendor/maplibre-gl.mjs', { encoding: 'gzip, deflate, br' });
  assert.equal(nextCalled, false);
  assert.deepEqual(assetRequests, [brAsset]);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-encoding'), 'br');
  assert.equal(response.headers.get('vary'), 'Accept-Encoding');
  assert.match(response.headers.get('content-type') ?? '', /javascript/);
  // The body decodes to the very module index.html preloads, and is smaller than Pages' own.
  const decoded = brotliDecompressSync(Buffer.from(await response.arrayBuffer()));
  const original = await readFile(new URL('../public/vendor/maplibre-gl.mjs', import.meta.url));
  assert.ok(decoded.equals(original), 'the brotli body is the vendor module');
  assert.ok((await readFile(new URL(`../public${brAsset}`, import.meta.url))).length < original.length);
});

test('a HEAD keeps the headers and drops the body', async () => {
  const { response, nextCalled } = await run('https://map.chrisfnicholson.com/vendor/maplibre-gl.mjs', { method: 'HEAD' });
  assert.equal(nextCalled, false);
  assert.equal(response.headers.get('content-encoding'), 'br');
  assert.equal(await response.text(), '');
});

test('a client without brotli gets the identity body with its original weak ETag, not -br', async () => {
  for (const encoding of ['gzip, deflate', '', null]) {
    const { response, nextCalled } = await run('https://map.chrisfnicholson.com/vendor/maplibre-gl.mjs', { encoding });
    assert.equal(nextCalled, false, String(encoding));
    assert.equal(response.status, 200, String(encoding));
    assert.equal(response.headers.get('etag'), 'W/"vendor"', String(encoding));
    assert.equal(response.headers.get('vary'), 'Accept-Encoding', String(encoding));
    const original = await readFile(new URL('../public/vendor/maplibre-gl.mjs', import.meta.url));
    const body = Buffer.from(await response.arrayBuffer());
    if (response.headers.get('content-encoding') === 'gzip') {
      assert.ok(gunzipSync(body).equals(original), `${encoding}: gzipped identity body decodes to module`);
    } else {
      assert.equal(response.headers.get('content-encoding'), 'identity', String(encoding));
      assert.ok(body.equals(original), String(encoding));
    }
  }
});

test('identity revalidation matches only the identity tag, per-variant', async () => {
  const mk = (inm) => onRequest({
    request: new Request('https://map.chrisfnicholson.com/vendor/maplibre-gl.mjs', { headers: { 'accept-encoding': 'gzip', 'if-none-match': inm } }),
    env: { ASSETS: { fetch: async (input) => {
      const path = new URL(input).pathname;
      if (path === '/vendor/maplibre-gl.mjs') return new Response('identity', { status: 200, headers: { 'content-type': 'application/javascript', etag: 'W/"vendor-br"' } });
      return new Response(await readFile(new URL(`../public${brAsset}`, import.meta.url)), { status: 200, headers: { etag: '"vendor-br"' } });
    } } },
    next: async () => new Response('next'),
  });
  assert.equal((await mk('W/"vendor"')).status, 304, 'identity tag revalidates identity');
  assert.equal((await mk('"vendor-br-br"')).status, 200, 'variant tag must not revalidate identity');
  assert.equal((await mk('"other"')).status, 200, 'unrelated tag gets full body');
});

test('the client Accept-Encoding on request.cf decides the variant when Cloudflare rewrites the header', async () => {
  // Cloudflare presents "br, gzip" to the Function for every request and keeps
  // the client's real value on request.cf.clientAcceptEncoding. Reading only
  // the header made the identity branch unreachable in production, so an
  // identity client was handed the brotli variant's ETag (live #820).
  const identity = await run('https://map.chrisfnicholson.com/vendor/maplibre-gl.mjs', { encoding: 'br, gzip', cfEncoding: 'gzip, deflate' });
  assert.equal(identity.response.status, 200);
  assert.equal(identity.response.headers.get('etag'), 'W/"vendor"');
  assert.notEqual(identity.response.headers.get('content-encoding'), 'br');

  const none = await run('https://map.chrisfnicholson.com/vendor/maplibre-gl.mjs', { encoding: 'br, gzip', cfEncoding: null });
  assert.equal(none.response.headers.get('etag'), 'W/"vendor"');
  assert.equal(none.response.headers.get('content-encoding'), 'identity');

  const brotli = await run('https://map.chrisfnicholson.com/vendor/maplibre-gl.mjs', { encoding: 'br, gzip', cfEncoding: 'gzip, deflate, br' });
  assert.equal(brotli.response.headers.get('content-encoding'), 'br');
  assert.equal(brotli.response.headers.get('etag'), '"vendor-br"');
});

test('an identity client revalidating with the brotli variant tag gets 200 when the header is rewritten', async () => {
  const br = await run('https://map.chrisfnicholson.com/vendor/maplibre-gl.mjs', { encoding: 'br' });
  const brTag = br.response.headers.get('etag');
  assert.ok(brTag && !brTag.startsWith('W/'), `variant etag is strong: ${brTag}`);
  const again = await run('https://map.chrisfnicholson.com/vendor/maplibre-gl.mjs', { encoding: 'br, gzip', cfEncoding: 'identity', inm: brTag });
  assert.equal(again.response.status, 200, 'the br variant tag must not revalidate the identity body');
  assert.equal(again.response.headers.get('etag'), 'W/"vendor"');
});

test('other paths and other methods are not touched', async () => {
  for (const [url, method] of [['https://map.chrisfnicholson.com/vendor/maplibre-gl.css', 'GET'], ['https://map.chrisfnicholson.com/js/sheets/main.js', 'GET'], ['https://map.chrisfnicholson.com/vendor/maplibre-gl.mjs', 'POST']]) {
    const { nextCalled } = await run(url, { method });
    assert.equal(nextCalled, true, `${method} ${url}`);
  }
});

test('with no ASSETS binding (local dev, tests) it falls through instead of failing', async () => {
  const { response, nextCalled } = await run('https://map.chrisfnicholson.com/vendor/maplibre-gl.mjs', { assets: false });
  assert.equal(nextCalled, true);
  assert.equal(await response.text(), 'next');
});

test('a missing precompressed asset falls back to next()', async () => {
  // ASSETS answers 404 for everything: the build never wrote the .br file.
  let fellThrough = false;
  const fallback = await onRequest({
    request: new Request('https://map.chrisfnicholson.com/vendor/maplibre-gl.mjs', { headers: { 'accept-encoding': 'br' } }),
    env: { ASSETS: { fetch: async () => new Response('nope', { status: 404 }) } },
    next: async () => { fellThrough = true; return new Response('next'); },
  });
  assert.equal(fellThrough, true);
  assert.equal(await fallback.text(), 'next');
});

test('an HTML fallback for the .br path is not served as brotli garbage', async () => {
  // Pages' SPA fallback answers a missing file with index.html and a 200; that
  // must fall through to the normal asset, not be handed over as Content-Encoding: br.
  let fellThrough = false;
  const fallback = await onRequest({
    request: new Request('https://map.chrisfnicholson.com/vendor/maplibre-gl.mjs', { headers: { 'accept-encoding': 'br' } }),
    env: { ASSETS: { fetch: async () => new Response('<!doctype html><title>map</title>', { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } }) } },
    next: async () => { fellThrough = true; return new Response('next'); },
  });
  assert.equal(fellThrough, true);
  assert.equal(fallback.headers.get('content-encoding'), null);
  assert.equal(await fallback.text(), 'next');
});

test('a repeat visit revalidates to a 304 with no body', async () => {
  const { response } = await run('https://map.chrisfnicholson.com/vendor/maplibre-gl.mjs', { encoding: 'br' });
  const etag = response.headers.get('etag');
  assert.ok(etag);
  const again = await onRequest({
    request: new Request('https://map.chrisfnicholson.com/vendor/maplibre-gl.mjs', { headers: { 'accept-encoding': 'br', 'if-none-match': etag } }),
    env: { ASSETS: { fetch: async () => new Response(await readFile(new URL(`../public${brAsset}`, import.meta.url)), { status: 200, headers: { etag: '"vendor-br"' } }) } },
    next: async () => new Response('next'),
  });
  assert.equal(again.status, 304);
  assert.equal(await again.text(), '');
});

test('the identity body weak ETag (W/"<hash>") does not revalidate as the brotli body', async () => {
  // Live bug: a brotli client holding the cached 1.1 MB identity body sent
  // If-None-Match: W/"<hash>", and "<hash>" is a substring of that, so the
  // middleware answered 304 and the browser kept the identity copy forever.
  const { response, nextCalled } = await run('https://map.chrisfnicholson.com/vendor/maplibre-gl.mjs', { encoding: 'br' });
  const brEtag = response.headers.get('etag');
  assert.ok(brEtag && !brEtag.startsWith('W/'), `variant etag is strong: ${brEtag}`);
  const identityEtag = `W/${brEtag.replace(/-br"$/, '"')}`;
  const again = await onRequest({
    request: new Request('https://map.chrisfnicholson.com/vendor/maplibre-gl.mjs', { headers: { 'accept-encoding': 'br', 'if-none-match': identityEtag } }),
    env: { ASSETS: { fetch: async () => new Response(await readFile(new URL(`../public${brAsset}`, import.meta.url)), { status: 200, headers: { etag: '"vendor-br"' } }) } },
    next: async () => new Response('next'),
  });
  assert.equal(again.status, 200, 'identity etag must get the full brotli body, not a 304');
  assert.equal(again.headers.get('content-encoding'), 'br');
  assert.equal(nextCalled, false);
  // A substring/superset tag in a list likewise must not match...
  const listed = await onRequest({
    request: new Request('https://map.chrisfnicholson.com/vendor/maplibre-gl.mjs', { headers: { 'accept-encoding': 'br', 'if-none-match': `"other", W/"vendor-br"` } }),
    env: { ASSETS: { fetch: async () => new Response('x', { status: 200, headers: { etag: '"vendor-br"' } }) } },
    next: async () => new Response('next'),
  });
  assert.equal(listed.status, 304, 'weak form of the exact variant etag in a list still matches');
});

test('identity response header is explicitly the bare weak tag even when the asset tag is contaminated/unquoted', async () => {
  // Live defect: identity 200s carried W/"<hash>-br" and an identity client
  // holding that tag got a 304 from the br branch. The middleware must SET
  // the response ETag itself, whatever shape the asset tag arrives in.
  for (const assetEtag of ['W/"vendor-br"', '"vendor-br"', 'vendor-br', 'W/"vendor"']) {
    const res = await onRequest({
      request: new Request('https://map.chrisfnicholson.com/vendor/maplibre-gl.mjs', { headers: { 'accept-encoding': 'gzip', 'if-none-match': '"vendor-br"' } }),
      env: { ASSETS: { fetch: async () => new Response('identity', { status: 200, headers: { 'content-type': 'application/javascript', etag: assetEtag } }) } },
      next: async () => new Response('next'),
    });
    assert.equal(res.status, 200, `asset etag ${assetEtag}: br tag must not revalidate identity`);
    assert.equal(res.headers.get('etag'), 'W/"vendor"', `asset etag ${assetEtag}`);
    assert.match(res.headers.get('cache-control') ?? '', /^private/, 'shared cache must not serve stale variant copy');
    assert.equal(res.headers.get('cdn-cache-control'), 'no-store');
  }
});

test('no asset ETag at all: both variants still send an explicit ETag and revalidate per-variant', async () => {
  const env = { ASSETS: { fetch: async (input) => {
    const path = new URL(input).pathname;
    return new Response(path.endsWith('.br') ? 'br-body' : 'identity-body', { status: 200, headers: { 'content-type': 'application/javascript' } });
  } } };
  const mk = (encoding, inm) => onRequest({
    request: new Request('https://map.chrisfnicholson.com/vendor/maplibre-gl.mjs', { headers: { 'accept-encoding': encoding, ...(inm ? { 'if-none-match': inm } : {}) } }),
    env, next: async () => new Response('next'),
  });
  const id = await mk('gzip');
  assert.match(id.headers.get('etag') ?? '', /^W\/"[0-9a-f]{64}"$/, `identity fallback etag: ${id.headers.get('etag')}`);
  const br = await mk('br');
  assert.match(br.headers.get('etag') ?? '', /^"[0-9a-f]{64}-br"$/, `br fallback etag: ${br.headers.get('etag')}`);
  const id304 = await mk('gzip', id.headers.get('etag'));
  assert.equal(id304.status, 304);
  assert.equal(id304.headers.get('etag'), id.headers.get('etag'), '304 carries the identity tag header');
  assert.equal((await mk('gzip', br.headers.get('etag'))).status, 200, 'br tag must not revalidate identity (fallback)');
  const br304 = await mk('br', br.headers.get('etag'));
  assert.equal(br304.status, 304);
  assert.equal(br304.headers.get('etag'), br.headers.get('etag'), '304 carries the variant tag header');
  assert.equal((await mk('br', id.headers.get('etag'))).status, 200, 'identity tag must not revalidate br (fallback)');
});

test('the bare pages.dev host still redirects, precompressed path included', async () => {
  const { response, nextCalled } = await run('https://rtd-system-map.pages.dev/vendor/maplibre-gl.mjs');
  assert.equal(nextCalled, false);
  assert.equal(response.status, 301);
  assert.equal(response.headers.get('location'), 'https://map.chrisfnicholson.com/vendor/maplibre-gl.mjs');
});
