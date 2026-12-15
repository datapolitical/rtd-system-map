import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { onRequest } from '../functions/_middleware.js';

// The middleware's host logic (issue #183): only the bare pages.dev host
// redirects, to the canonical host with path and query kept. Fragments are
// never sent to a server, so there is nothing to copy — and Location must
// carry none, or the browser would use it instead of inheriting #view
// (RFC 9110 §10.2.2).

async function run(url, method = 'GET') {
  let nextCalled = false;
  const response = await onRequest({
    request: new Request(url, { method }),
    next: async () => { nextCalled = true; return new Response('next'); },
  });
  return { response, nextCalled };
}

test('bare pages.dev host 301s to the canonical host, path and query kept', async () => {
  const { response, nextCalled } = await run('https://rtd-system-map.pages.dev/some/path?view=downtown&x=1');
  assert.equal(response.status, 301);
  assert.equal(response.headers.get('location'), 'https://map.chrisfnicholson.com/some/path?view=downtown&x=1');
  assert.equal(nextCalled, false);
});

test('bare host root redirects, with no fragment added to Location', async () => {
  const { response } = await run('https://rtd-system-map.pages.dev/');
  assert.equal(response.status, 301);
  assert.equal(response.headers.get('location'), 'https://map.chrisfnicholson.com/');
  assert.ok(!response.headers.get('location').includes('#'));
});

test('branch and hash preview hosts are not redirected', async () => {
  for (const host of ['my-branch.rtd-system-map.pages.dev', 'abc1234.rtd-system-map.pages.dev']) {
    const { response, nextCalled } = await run(`https://${host}/`);
    assert.equal(nextCalled, true, host);
    assert.equal(response.status, 200, host);
  }
});

test('the canonical host itself is not redirected (no loop)', async () => {
  const { response, nextCalled } = await run('https://map.chrisfnicholson.com/?view=downtown');
  assert.equal(nextCalled, true);
  assert.equal(response.status, 200);
});

test('non-GET/HEAD on the bare host passes through with the downstream response unaltered', async () => {
  const { response, nextCalled } = await run('https://rtd-system-map.pages.dev/live/stream', 'POST');
  assert.equal(nextCalled, true);
  assert.equal(response.status, 200);
  assert.equal(await response.text(), 'next');
});

test('HEAD on the bare host redirects like GET', async () => {
  const { response, nextCalled } = await run('https://rtd-system-map.pages.dev/', 'HEAD');
  assert.equal(response.status, 301);
  assert.equal(response.headers.get('location'), 'https://map.chrisfnicholson.com/');
  assert.equal(nextCalled, false);
});

test('the redirect carries a bounded Cache-Control', async () => {
  const { response } = await run('https://rtd-system-map.pages.dev/');
  assert.match(response.headers.get('cache-control') ?? '', /max-age=\d+/);
});

test('_routes.json keeps static assets off the Function while entry and deep paths still invoke it', async () => {
  const routes = JSON.parse(await readFile(new URL('../public/_routes.json', import.meta.url), 'utf8'));
  assert.equal(routes.version, 1);
  const matches = (pattern, path) => new RegExp(`^${pattern.split('*').map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`).test(path);
  const invokes = (path) => routes.include.some((p) => matches(p, path)) && !routes.exclude.some((p) => matches(p, path));
  // Static on the canonical domain: served without a billed Function invocation.
  for (const path of ['/tiles/sheet-3/9/1/2.pbf', '/data/stops.geojson', '/js/live.js', '/vendor/maplibre-gl.css', '/vendor/overpass-latin.woff2', '/vendor/glyphs/Overpass%20Medium/0-255.pbf', '/vendor/maplibre-gl-worker.mjs', '/vendor/fflate.mjs', '/vendor/pmtiles.mjs', '/vendor/maplibre-gl.mjs.br', '/icons/favicon-32.png', '/poster/x.png', '/favicon.ico', '/_headers', '/_redirects', '/deploy-manifest.json', '/sw.js', '/manifest.webmanifest', '/og.png'])
    assert.equal(invokes(path), false, path);
  // The vendor bundle runs the Function (#587, to serve its q11 brotli body),
  // as do entry pages and any deep (non-asset) path, and Live.
  for (const path of ['/vendor/maplibre-gl.mjs', '/', '/index.html', '/some/deep/path', '/live/stream', '/live/state'])
    assert.equal(invokes(path), true, path);
});

test('a trailing-dot spelling of the bare host redirects too', async () => {
  const { response, nextCalled } = await run('https://rtd-system-map.pages.dev./?view=downtown');
  assert.equal(response.status, 301);
  assert.equal(response.headers.get('location'), 'https://map.chrisfnicholson.com/?view=downtown');
  assert.equal(nextCalled, false);
});
