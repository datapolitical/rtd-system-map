import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHash } from 'node:crypto';
import { onRequest } from '../functions/_middleware.js';

// The front page through the middleware (#1229): live Pages answered `/`
// without an ETag and with a Last-Modified that moved every request, so the
// offline worker's background check re-downloaded the whole compressed HTML
// on every return visit. The middleware must give it a stable validator and
// answer If-None-Match with 304.

const PAGE = '<!doctype html><title>map</title>';
const ASSET_TAG = 'W/"asset-hash"';

async function run({ url = 'https://map.chrisfnicholson.com/', method = 'GET', inm, assetEtag = ASSET_TAG, assets = true } = {}) {
  let nextCalls = 0;
  const assetRequests = [];
  const env = assets ? {
    ASSETS: {
      fetch: async (input) => {
        const req = input instanceof Request ? input : new Request(input);
        assetRequests.push(`${req.method} ${new URL(req.url).pathname}`);
        const headers = { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=0, must-revalidate' };
        if (assetEtag != null) headers.etag = assetEtag;
        return new Response(null, { status: 200, headers });
      },
    },
  } : {};
  const headers = { 'accept-encoding': 'br, gzip', ...(inm ? { 'if-none-match': inm } : {}) };
  const request = new Request(url, { method, headers });
  const response = await onRequest({
    request,
    env,
    next: async () => {
      nextCalls += 1;
      return new Response(method === 'HEAD' ? null : PAGE, {
        status: 200,
        headers: {
          'content-type': 'text/html; charset=utf-8',
          'cache-control': 'public, max-age=0, must-revalidate',
          'content-encoding': 'br',
          'last-modified': new Date().toUTCString(),
        },
      });
    },
  });
  return { response, nextCalls, assetRequests };
}

test('the front page gets a stable weak ETag from the asset and no moving Last-Modified', async () => {
  const { response, nextCalls, assetRequests } = await run();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('etag'), 'W/"asset-hash"');
  assert.equal(response.headers.get('last-modified'), null, 'moving Last-Modified is removed');
  assert.equal(response.headers.get('content-encoding'), 'br', 'the served encoding is kept');
  assert.equal(await response.text(), PAGE);
  assert.equal(nextCalls, 1);
  assert.deepEqual(assetRequests, ['HEAD /index.html'], 'only a HEAD asks the asset for its tag');
});

test('a matching If-None-Match gets a 304 with no body and no next() work', async () => {
  for (const inm of ['W/"asset-hash"', '"asset-hash"', '"other", W/"asset-hash"']) {
    const { response, nextCalls } = await run({ inm });
    assert.equal(response.status, 304, inm);
    assert.equal(response.headers.get('etag'), 'W/"asset-hash"', inm);
    assert.equal(await response.text(), '', inm);
    assert.equal(nextCalls, 0, `${inm}: no page response is generated for a 304`);
  }
});

test('a non-matching If-None-Match still gets the whole page', async () => {
  const { response, nextCalls } = await run({ inm: '"stale"' });
  assert.equal(response.status, 200);
  assert.equal(await response.text(), PAGE);
  assert.equal(nextCalls, 1);
});

test('HEAD gets the validator and no body', async () => {
  const { response, nextCalls } = await run({ method: 'HEAD' });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('etag'), 'W/"asset-hash"');
  assert.equal(await response.text(), '');
  assert.equal(nextCalls, 1);
});

test('without ASSETS (tests/dev without the binding) the body is kept and a content-hash validator is still sent', async () => {
  const hash = createHash('sha256').update(PAGE).digest('hex');
  const { response, nextCalls, assetRequests } = await run({ assets: false });
  assert.equal(response.status, 200);
  assert.equal(nextCalls, 1);
  assert.deepEqual(assetRequests, []);
  assert.equal(response.headers.get('etag'), `W/"${hash}"`);
  assert.equal(await response.text(), PAGE);
});

test('an asset with no ETag still gets a stable content-hash validator', async () => {
  const hash = createHash('sha256').update(PAGE).digest('hex');
  const first = await run({ assetEtag: null });
  assert.equal(first.response.status, 200);
  assert.equal(first.response.headers.get('etag'), `W/"${hash}"`);
  const again = await run({ assetEtag: null, inm: `W/"${hash}"` });
  assert.equal(again.response.status, 304);
  assert.equal(await again.response.text(), '');
});

test('other paths are left to the precompressed handler and next()', async () => {
  const { response, nextCalls, assetRequests } = await run({ url: 'https://map.chrisfnicholson.com/js/sheets/main.js' });
  assert.equal(response.status, 200);
  assert.equal(nextCalls, 1);
  assert.deepEqual(assetRequests, []);
});
