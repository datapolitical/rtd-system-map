// Page-side PMTiles loader behind the ?tiles=pmtiles (or ?pmtiles) switch (issue #297).
// Reads /tiles/archives.json (produced by scripts/pack-tiles.mjs) and resolves individual
// /tiles/<set>/<z>/<x>/<y>.pbf requests via HTTP range requests to the matching archive.
import { PMTiles, FetchSource } from '../../vendor/pmtiles.mjs';

export function usePmtiles(search = '') {
  const params = new URLSearchParams(search);
  // Archives are the published form (#297, the 20,000-file limit); loose files only on request,
  // for a local build that has not been packed.
  return params.get('tiles') !== 'loose';
}

export const familyOf = (name) => {
  if (name.startsWith('sheet-')) return 'sheet';
  if (name.startsWith('routes-')) return 'routes';
  return name;
};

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

export function createLoaderFromManifest(manifest, baseUrl, open = (url) => new PMTiles(new FetchSource(url))) {
  const archives = manifest?.archives ?? [];
  const readers = new Map();
  const readerFor = (file) => {
    let reader = readers.get(file);
    if (!reader) {
      reader = open(new URL(file, baseUrl).href);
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
      const result = await readerFor(archive.file).getZxy(parsed.z, parsed.x, parsed.y, signal);
      return result?.data ? toArrayBuffer(result.data) : new ArrayBuffer(0);
    },
  };
}

export async function createPmtilesLoader(manifestUrl) {
  const response = await fetch(manifestUrl);
  if (!response.ok) throw new Error(`${response.status} ${manifestUrl}`);
  const manifest = await response.json();
  return createLoaderFromManifest(manifest, manifestUrl);
}
