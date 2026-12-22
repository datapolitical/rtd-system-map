// Page-side PMTiles loader behind the ?tiles=pmtiles (or ?pmtiles) switch (issue #297).
// Reads /tiles/archives.json (produced by scripts/pack-tiles.mjs) and resolves individual
// /tiles/<set>/<z>/<x>/<y>.pbf requests via HTTP range requests to the matching archive.
//
// Load speed (#297 repeat/first visit): the opening view's range reads start in the head
// script (index.html) while the page's modules load, exactly as loose opening tiles do
// (window.early). The head script cannot import the PMTiles library, so it fetches the
// opening tiles' byte ranges itself (header is 16 KiB; directories follow from the header;
// tiles follow from the directory) and hands this loader promises to reuse. Reuse is by
// URL+range in a page map, and the service worker's range cache (public/sw.js) keys the
// same ranges, so a repeat visit issues no archive network reads at all. All readers
// share one header/directory cache, so a view's tiles cost one header read and one
// directory read per archive, not one per tile.
import { PMTiles, FetchSource, SharedPromiseCache } from '../../vendor/pmtiles.mjs';
import { retrying } from './net-retry.js';

export function usePmtiles(search = '') {
  const params = new URLSearchParams(search);
  // Archives are the published form (#297, the 20,000-file limit); loose files only on request,
  // for a local build that has not been packed.
  return params.get('tiles') !== 'loose';
}

export const familyOf = (name) => name; // archives are per tile directory (see pack-tiles.mjs)

export function parseTilePath(pathname) {
  const match = /\/tiles\/([^/]+)\/(\d+)\/(\d+)\/(\d+)\.pbf$/.exec(pathname);
  if (!match) return null;
  return {
    family: familyOf(match[1]),
    z: Number(match[2]),
    x: Number(match[3]),
    y: Number(match[4]),
  };
}

export function findArchive(archives, family, z, x, y) {
  for (const a of archives) {
    if (a.family !== family || z < a.minZoom || z > a.maxZoom) continue;
    if (!a.bounds) return a;
    const shift = z - a.refZoom;
    const rx = shift >= 0 ? Math.floor(x / 2 ** shift) : x * 2 ** (-shift);
    const ry = shift >= 0 ? Math.floor(y / 2 ** shift) : y * 2 ** (-shift);
    const [minX, minY, maxX, maxY] = a.bounds;
    if (rx >= minX && rx < maxX && ry >= minY && ry < maxY) return a;
  }
  return null;
}

const toArrayBuffer = (data) => (
  data instanceof ArrayBuffer
    ? data
    : data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength)
);

// One range read, retried while the network is away (#1141): a rejected
// fetch, a temporary server answer, or an attempt that never answered (a
// tunnel can keep a connection hanging) is tried again after a backoff.
// Each attempt has its own abort, so this read's timeout or the map's abort
// stops that attempt only.
function readRange(url, range, { signal, fetchImpl = globalThis.fetch, attemptMs = 30_000, ...retry } = {}) {
  return retrying(async () => {
    if (signal?.aborted) throw signal.reason ?? new DOMException('Aborted', 'AbortError');
    const attempt = new AbortController();
    const stop = () => attempt.abort(signal?.reason);
    signal?.addEventListener?.('abort', stop, { once: true });
    const timer = attemptMs ? setTimeout(() => attempt.abort(new DOMException('The read timed out', 'TimeoutError')), attemptMs) : null;
    timer?.unref?.();
    try {
      const res = await fetchImpl(url, { signal: attempt.signal, headers: { range } });
      if (res.status === 408 || res.status === 429 || res.status >= 500) {
        const error = new Error(`Bad response code: ${res.status}`);
        error.retry = true;
        throw error;
      }
      return res;
    } finally {
      if (timer != null) clearTimeout(timer);
      signal?.removeEventListener?.('abort', stop);
    }
  }, { signal, ...retry });
}

// Completed byte ranges, so a tile the map drops and asks for again is answered
// from memory instead of the network (#1090: ~65-85 KB re-read per slow-4G zoom,
// 10-12% of a sweep's PMTiles bytes). Bounded by bytes, least recently used
// first: a phone cannot hold every range a session reads. One cache is shared
// by every archive of a page (createLoaderFromManifest).
export class RangeCache {
  constructor(maxBytes = 16 * 1024 * 1024) {
    this.maxBytes = maxBytes;
    this.bytes = 0;
    this.entries = new Map();
  }

  get(key) {
    const data = this.entries.get(key);
    if (!data) return undefined;
    // A hit is a use: move it to the newest end so eviction follows use, not read order.
    this.entries.delete(key);
    this.entries.set(key, data);
    return data;
  }

  keep(key, data) {
    const size = data.byteLength;
    if (!(size > 0) || size > this.maxBytes) return;
    const old = this.entries.get(key);
    if (old) {
      this.bytes -= old.byteLength;
      this.entries.delete(key);
    }
    this.entries.set(key, data);
    this.bytes += size;
    for (const [k, v] of this.entries) {
      if (this.bytes <= this.maxBytes) break;
      this.entries.delete(k);
      this.bytes -= v.byteLength;
    }
  }
}

// The range requests the opening view needs, in the order they can start: the 16 KiB
// header first (every archive), then one read per opening tile. Directory reads need
// the header, so they are not listed here; the loader issues them from the warmed
// header (see warmedRangeFetch below). `tiles` is [{family,z,x,y}].
export function openingRangeRequests(archives, tiles, baseUrl) {
  const byFile = new Map();
  for (const t of tiles) {
    const a = findArchive(archives, t.family, t.z, t.x, t.y);
    if (a) byFile.set(a.file, a);
  }
  const reqs = [];
  for (const a of byFile.values()) {
    reqs.push({ url: new URL(a.file, baseUrl).href, range: 'bytes=0-16383' });
  }
  return reqs;
}

// A FetchSource that answers from warmed range promises (window.__pmtilesWarmed, filled
// by the head script) instead of fetching again. Ranges are `bytes=<start>-<end>`
// exactly as FetchSource asks; the head script stores each range's bytes under
// `${url}|${range}`. Anything not warmed falls through to the network.
//
// The network fetch is our own, not FetchSource's, for one reason (#694): a host may
// answer a range request with the whole file — Cloudflare Pages returns 200 to range
// requests by design, and a cold edge on the custom domain does the same until the file
// is cached there, so the first visit after a deploy (new hashed archives, cold
// everywhere) got whole archives. FetchSource throws on that ("...does not support HTTP
// Byte Serving"), and a warmed whole file handed on as the slice parsed as garbage.
// Here a 200 is sliced to the requested range, and a warmed answer is trusted only when
// it is exactly this range's length.
export function warmedFetchSource(url, warmed = globalThis.__pmtilesWarmed, ranges = new RangeCache(), net = {}) {
  const source = new FetchSource(url);
  // A host that answers a range request with the whole file (Cloudflare Pages
  // does, and a dev server may) hands us the archive on every read. Keep the
  // first answer and slice later ranges out of it: without this, one archive is
  // downloaded again for its header, each directory and each tile. On a phone
  // network that is the difference between a drawing arriving and never
  // arriving (#1067: the landing drawing's 3.5 MB archive queued behind three
  // full copies of another).
  let whole = null;
  source.getBytes = async (offset, length, signal) => {
    if (whole) return { data: whole.slice(offset, offset + length) };
    const range = `bytes=${offset}-${offset + length - 1}`;
    // A range already read is not read again: the map drops and recreates tiles
    // through a zoom, and a slow link cannot pay for the same bytes twice. The
    // archive is part of the key: the cache is shared by every archive.
    const key = `${url}|${range}`;
    const kept = ranges.get(key);
    if (kept) return { data: kept };
    if (warmed && typeof warmed.get === 'function') {
      // The head script warms with page-relative URLs; the loader asks with absolute ones.
      let hit = warmed.get(`${url}|${range}`);
      if (!hit) { try { hit = warmed.get(`${new URL(url).pathname}|${range}`); } catch { /* keep miss */ } }
      if (hit) {
        const bytes = await hit;
        if (bytes && bytes.byteLength === length) {
          ranges.keep(key, bytes);
          return { data: bytes };
        }
      }
    }
    const res = await readRange(url, range, { signal, ...net });
    if (res.status !== 200 && res.status !== 206) throw new Error(`Bad response code: ${res.status}`);
    const buf = await res.arrayBuffer();
    // A whole file sliced from a start past its end is the 416 a byte-serving host sends.
    if (res.status === 200 && length > 0 && offset >= buf.byteLength) throw new Error('Bad response code: 416');
    if (res.status === 200) whole = buf;
    const data = res.status === 206 ? buf.slice(0, length) : buf.slice(offset, offset + length);
    ranges.keep(key, data);
    const etag = res.headers.get('etag');
    return { data, etag: etag && !etag.startsWith('W/') ? etag : undefined };
  };
  return source;
}

export function createLoaderFromManifest(manifest, baseUrl, open = null, warmed = globalThis.__pmtilesWarmed, net = {}) {
  const archives = manifest?.archives ?? [];
  const cache = new SharedPromiseCache(500);
  const readers = new Map();
  const inflight = new Map();
  // One range cache for every archive of the page: the budget is the page's, not each archive's.
  const ranges = new RangeCache();
  const openDefault = (url) => new PMTiles(warmedFetchSource(url, warmed, ranges, net), cache);
  const openReader = open ?? openDefault;
  const readerFor = (file) => {
    let reader = readers.get(file);
    if (!reader) {
      reader = openReader(new URL(file, baseUrl).href);
      readers.set(file, reader);
    }
    return reader;
  };
  return {
    async tile(pathname, signal) {
      const parsed = parseTilePath(pathname);
      if (!parsed) return new ArrayBuffer(0);
      const archive = findArchive(archives, parsed.family, parsed.z, parsed.x, parsed.y);
      if (!archive) return new ArrayBuffer(0);
      const key = `${archive.file}|${parsed.z}/${parsed.x}/${parsed.y}`;
      let pending = inflight.get(key);
      if (!pending) {
        // One in-flight read per tile (the two ground sources ask for the same tile):
        // concurrent requests share it instead of each starting its own range reads.
        pending = (async () => {
          // Detach the first caller's abort signal: other consumers of this shared read
          // must not be cancelled when one view's request is aborted.
          const result = await readerFor(archive.file).getZxy(parsed.z, parsed.x, parsed.y);
          return result?.data ? toArrayBuffer(result.data) : new ArrayBuffer(0);
        })();
        inflight.set(key, pending);
        const settle = () => { if (inflight.get(key) === pending) inflight.delete(key); };
        pending.then(settle, settle);
      }
      const data = await pending;
      return data.slice(0);
    },
  };
}

export async function createPmtilesLoader(manifestUrl, net = {}) {
  const response = await fetch(manifestUrl);
  if (!response.ok) throw new Error(`${response.status} ${manifestUrl}`);
  const manifest = await response.json();
  return createLoaderFromManifest(manifest, manifestUrl, null, undefined, net);
}
