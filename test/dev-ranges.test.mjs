// #1077: the dev asset server answers a Range request with 200 and the whole
// file, so slow-network measurements on it counted whole PMTiles archives.
// prepareServeDir routes /tiles/*.pmtiles through the one Function in dev, and
// the middleware answers the range itself. These pin the answers a byte-serving
// host gives, and that everything else still falls through to the asset server.
import test from 'node:test';
import assert from 'node:assert/strict';
import { onRequest, rangeOf } from '../functions/_middleware.js';

const body = Uint8Array.from({ length: 1000 }, (_, i) => i % 251);
const asset = () => new Response(body, { status: 200, headers: { 'content-type': 'application/octet-stream', etag: '"abc"' } });

function context(path, range, { method = 'GET', binding = '1', fetchAsset = asset } = {}) {
  return {
    request: new Request(`https://map.test${path}`, { method, headers: range ? { range } : {} }),
    env: {
      ...(binding === null ? {} : { DEV_BYTE_RANGES: binding }),
      ASSETS: { fetch: async () => fetchAsset() },
    },
    next: () => new Response('next'),
  };
}

test('rangeOf reads the single range a PMTiles loader asks for', () => {
  assert.deepEqual(rangeOf('bytes=0-99', 1000), { start: 0, end: 99 });
  assert.deepEqual(rangeOf('bytes=900-', 1000), { start: 900, end: 999 });
  assert.deepEqual(rangeOf('bytes=-50', 1000), { start: 950, end: 999 });
  assert.deepEqual(rangeOf('bytes=990-2000', 1000), { start: 990, end: 999 }, 'an end past EOF is clamped');
  assert.equal(rangeOf('bytes=1000-', 1000), 'unsatisfiable');
  assert.equal(rangeOf('bytes=-0', 1000), 'unsatisfiable');
  // Ignored, so the whole file is a valid answer (RFC 9110).
  assert.equal(rangeOf('bytes=10-5', 1000), null);
  assert.equal(rangeOf('bytes=0-9,20-29', 1000), null, 'multi-range is left to the whole file');
  assert.equal(rangeOf('items=0-9', 1000), null);
  assert.equal(rangeOf(null, 1000), null);
});

test('a dev PMTiles range is answered 206 with just the slice', async () => {
  const res = await onRequest(context('/tiles/sheet-4-street-x.pmtiles', 'bytes=100-199'));
  assert.equal(res.status, 206);
  assert.equal(res.headers.get('content-range'), 'bytes 100-199/1000');
  assert.equal(res.headers.get('content-length'), '100');
  assert.equal(res.headers.get('accept-ranges'), 'bytes');
  assert.equal(res.headers.get('etag'), '"abc"');
  assert.deepEqual(new Uint8Array(await res.arrayBuffer()), body.slice(100, 200));
});

test('open-ended and suffix ranges are sliced, and HEAD keeps only the headers', async () => {
  const open = await onRequest(context('/tiles/a.pmtiles', 'bytes=900-'));
  assert.equal(open.status, 206);
  assert.equal(open.headers.get('content-range'), 'bytes 900-999/1000');
  assert.deepEqual(new Uint8Array(await open.arrayBuffer()), body.slice(900));

  const suffix = await onRequest(context('/tiles/a.pmtiles', 'bytes=-50'));
  assert.equal(suffix.headers.get('content-range'), 'bytes 950-999/1000');

  const head = await onRequest(context('/tiles/a.pmtiles', 'bytes=0-99', { method: 'HEAD' }));
  assert.equal(head.status, 206);
  assert.equal(head.headers.get('content-length'), '100');
  assert.equal((await head.arrayBuffer()).byteLength, 0);
});

test('an unsatisfiable range is 416, as a byte-serving host answers', async () => {
  const res = await onRequest(context('/tiles/a.pmtiles', 'bytes=1000-'));
  assert.equal(res.status, 416);
  assert.equal(res.headers.get('content-range'), 'bytes */1000');
});

test('anything but one range on a pmtiles path falls through untouched', async () => {
  for (const [path, range, opts] of [
    ['/tiles/a.pmtiles', null],
    ['/tiles/a.pmtiles', 'bytes=0-99', { binding: null }],
    ['/tiles/ground/10/1/1.pbf', 'bytes=0-99'],
    ['/data/meta.json', 'bytes=0-99'],
  ]) {
    const res = await onRequest(context(path, range, opts));
    assert.equal(await res.text(), 'next', `${path} ${range} ${JSON.stringify(opts)}`);
  }
  // A multi-range is not something the loader asks for; the whole file is a valid answer.
  const multi = await onRequest(context('/tiles/a.pmtiles', 'bytes=0-9,20-29'));
  assert.equal(multi.status, 200);
  assert.deepEqual(new Uint8Array(await multi.arrayBuffer()), body);
});
