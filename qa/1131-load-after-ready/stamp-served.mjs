// Make the dev server's serving copy of index.html carry a #poster stamp that
// matches this checkout's tiles, without editing the tracked page.
//
// The tracked public/index.html carries the last deploy's stamp; this worktree
// borrows public/tiles from another build, so scripts/lib/serve-page.mjs strips
// the stamp and the page falls back to archives.json + a PMTiles header ->
// directory -> tile chain. That fallback is not what a live first visit does.
// This recomputes data-ranges (and data-archives) from public/tiles/archives.json
// and the tracked page's opening view and data-early, and writes them into
// .wrangler/serve/index.html (gitignored).
//
//   node qa/1128-first-load/stamp-served.mjs [.wrangler/serve/index.html]
import { readFile, writeFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { openingTilePaths } from '../../scripts/lib/opening-tiles.mjs';

const PAGE = 'public/index.html';
const SERVED = process.argv[2] ?? '.wrangler/serve/index.html';
const SIZES = [{ width: 390, height: 844 }];
const decode = (s) => s.replaceAll('&quot;', '"').replaceAll('&amp;', '&').replaceAll('&lt;', '<');
const encode = (s) => String(s).replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
const attrOf = (tag, name) => { const m = new RegExp(`\\b${name}="([^"]*)"`).exec(tag); return m ? decode(m[1]) : null; };

const html = await readFile(PAGE, 'utf8');
const tag = /<div id="poster"[^>]*>/.exec(html)?.[0];
if (!tag) throw new Error('no #poster in public/index.html');
const view = attrOf(tag, 'data-view');
const early = attrOf(tag, 'data-early');
const { archives } = JSON.parse(await readFile('public/tiles/archives.json', 'utf8'));

const paths = openingTilePaths({ view, early: JSON.parse(early), sizes: SIZES });
const find = (family, tz, tx, ty) => archives.find((e) => e.family === family && tz >= e.minZoom && tz <= e.maxZoom && (!e.bounds || (() => {
  const sh = tz - e.refZoom, rx = sh >= 0 ? Math.floor(tx / 2 ** sh) : tx * 2 ** (-sh), ry = sh >= 0 ? Math.floor(ty / 2 ** sh) : ty * 2 ** (-sh);
  const [a, b, c, d] = e.bounds; return rx >= a && rx < c && ry >= b && ry < d;
})()));
const u64 = (buf, off) => Number(buf.readBigUInt64LE(off));
const rd = (buf, at) => { let v = 0, sh = 0, i = at; for (;;) { const b = buf[i++]; v += (b & 127) * 2 ** sh; if (b < 128) return [v, i]; sh += 7; } };
const zxyId = (tz, tx, ty) => {
  const rot = (n, x, y, rx, ry) => { if (ry === 0) { if (rx === 1) { x = n - 1 - x; y = n - 1 - y; } const t = x; x = y; y = t; } return [x, y]; };
  let d = 0, x = tx, y = ty;
  for (let s = 2 ** (tz - 1); s > 0; s >>= 1) { const rx = (x & s) > 0 ? 1 : 0, ry = (y & s) > 0 ? 1 : 0; d += s * s * ((3 * rx) ^ ry); [x, y] = rot(s, x, y, rx, ry); }
  let base = 0; for (let lev = 0; lev < tz; lev++) base += 4 ** lev;
  return base + d;
};

const byFile = new Map();
for (const path of paths) {
  const m = /^\/tiles\/([^/]+)\/(\d+)\/(\d+)\/(\d+)\.pbf$/.exec(path);
  if (!m) continue;
  const a = find(m[1], +m[2], +m[3], +m[4]);
  if (a) { if (!byFile.has(a.file)) byFile.set(a.file, []); byFile.get(a.file).push({ path, z: +m[2], x: +m[3], y: +m[4] }); }
}
const ranges = {};
for (const [file, list] of byFile) {
  const buf = await readFile(new URL(`../../public/tiles/${file}`, import.meta.url));
  const rootOff = u64(buf, 8), rootLen = u64(buf, 16), tileOff = u64(buf, 56), intComp = buf[97], tileComp = buf[98];
  let raw = buf.subarray(rootOff, rootOff + rootLen);
  if (intComp === 2) raw = gunzipSync(raw);
  let [count, pos] = rd(raw, 0);
  const ids = [], runsArr = [], L = [], O = [];
  let acc = 0;
  for (let i = 0; i < count; i++) { const [d, p2] = rd(raw, pos); pos = p2; acc += d; ids.push(acc); }
  const take = (n) => { const out = []; for (let i = 0; i < n; i++) { const [v, p2] = rd(raw, pos); pos = p2; out.push(v); } return out; };
  runsArr.push(...take(count)); L.push(...take(count)); O.push(...take(count));
  let prevEnd = tileOff;
  const abs = new Map();
  for (let i = 0; i < count; i++) { const o = O[i] === 0 ? prevEnd : tileOff + O[i] - 1; if (runsArr[i] > 0) abs.set(ids[i], o); prevEnd = o + L[i]; }
  for (const t of list) {
    const id = zxyId(t.z, t.x, t.y), start = abs.get(id);
    if (start != null) ranges[t.path] = [file, start, start + L[ids.indexOf(id)] - 1, tileComp];
  }
}

const served = await readFile(SERVED, 'utf8');
const out = served.replace(/<div id="poster"[^>]*>/, () => `<div id="poster" data-view="${view}" data-drawing="${attrOf(tag, 'data-drawing')}" data-ground="${attrOf(tag, 'data-ground')}" data-early="${encode(early)}" data-archives="${encode(JSON.stringify(archives))}" data-ranges="${encode(JSON.stringify(ranges))}">`);
await writeFile(SERVED, out);
console.log(`${SERVED}: ${Object.keys(ranges).length} opening tile ranges stamped over ${new Set(Object.values(ranges).map((r) => r[0])).size} archives`);
