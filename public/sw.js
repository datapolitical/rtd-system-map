// The sheets page offline and on return visits (DESIGN.md, "Quality floor", Offline; issue #14).
// After one visit the page opens at once from saved copies, with or without a connection: its own
// files and the tiles (each sheet's and the ground's) of the places looked at.
//
// Saved copies are served FIRST and never waited behind the network (a slow or late connection
// used to hold a return visit for seconds). Freshness is handled behind the scenes, by build:
//   - The saved files form one generation (one page cache and one tile cache). A page and
//     everything it fetches come from the same generation, so two builds never mix.
//   - Once a visit has drawn, the page asks for a check (message "revalidate"). The worker
//     re-fetches every saved file, and only if something changed does it save the whole set as
//     the next generation, all or nothing. It then tells the page ("update"), which offers a reload.
//   - The next navigation switches to the next generation before answering, so a new deploy
//     reaches riders on the visit after the check, or at once on that reload.
//   - A first visit, or a file never saved, goes to the network as before.
// Anything else, the Live relay among it, is never touched here, so live arrival times are
// always the relay's own. (The departures files are the timetable, part of the build.)

const STATE = 'sheets-state'; // one entry: which generations exist
const STATE_KEY = '/__sheets-state';
const TILE_CAP = 3000; // per generation, about 30 MB at the most; the oldest go first
const BATCH = 6;

// Where a navigation's first seconds go inside this worker (issue #406): the phone's load log
// (js/loadlog.js) reads the last navigation's timings from the STATE cache. Durations only,
// relative to this script's evaluation: no addresses, nothing personal. On a cold start the
// script is evaluated fresh (boot), may install and activate, and only then sees the fetch;
// naming each step is what tells SW boot, activation, the state read and the cache match apart.
const T0 = performance.now();
const TIMING_KEY = '/__sheets-timing';
const life = { install: null, actStart: null, actEnd: null, fetches: 0 };
const ago = (t) => (t == null ? null : Math.round(t - T0));

// The sheets page and what it fetches. Other pages (the classic map) are left to the network.
const OWN = /^\/(?:|index\.html|js\/.+|vendor\/.+|tiles\/archives\.json|data\/(?:meta\.json|sheets\.json|directory\.json|live-groups\.json|programs\.json|facilities\.geojson|stops\.geojson|route-stops\.geojson|departures\/[\w-]+\.json))$/;
const TILE = /^\/tiles\/[\w.-]+\/\d+\/\d+\/\d+\.pbf$/;

const kind = (url) => {
  if (url.origin !== location.origin) return null;
  return TILE.test(url.pathname) ? 'tile' : OWN.test(url.pathname) ? 'own' : null;
};
const pageName = (id) => `sheets-p-${id}`;
const tileName = (id) => `sheets-t-${id}`;
const cacheFor = (id, k) => (k === 'tile' ? tileName(id) : pageName(id));

// --- Which generation is current -----------------------------------------------------------
let memo;
const state = () => (memo ??= (async () => {
  try {
    const hit = await (await caches.open(STATE)).match(location.origin + STATE_KEY);
    return hit ? await hit.json() : {};
  } catch { return {}; }
})());
const save = async (s) => {
  memo = Promise.resolve(s);
  await (await caches.open(STATE)).put(location.origin + STATE_KEY, new Response(JSON.stringify(s), { headers: { 'content-type': 'application/json' } }));
};
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

let creating;
async function current() {
  const s = await state();
  if (s.current) return s;
  return (creating ??= (async () => { const made = { ...s, current: newId() }; await save(made); return made; })());
}
const dropGeneration = async (id) => { if (id) { await caches.delete(pageName(id)); await caches.delete(tileName(id)); } };

// What generation a page belongs to, so its later requests come from the same one.
const clients = new Map();

self.addEventListener('install', () => { life.install = performance.now(); self.skipWaiting(); });
self.addEventListener('activate', (event) => {
  life.actStart = performance.now();
  event.waitUntil((async () => {
    const s = await state();
    const live = new Set([STATE, RANGES, ...[s.current, s.next, s.prev].filter(Boolean).flatMap((id) => [pageName(id), tileName(id)])]);
    // A cache this version doesn't name is an old one's (older workers' too). Deleting a
    // generation of up to TILE_CAP tiles takes seconds on a phone, and a fresh worker's
    // activation gates the first navigation it serves, so the deletions run behind the
    // scenes and never hold activation (issue #406); whatever survives is retried next time.
    (async () => {
      for (const name of await caches.keys()) if (name.startsWith('sheets-') && !live.has(name)) await caches.delete(name);
    })().catch(() => {});
    // Nothing is fetched on a page's behalf any more: its saved copy is served first.
    await self.registration?.navigationPreload?.disable();
    await self.clients.claim();
    life.actEnd = performance.now();
  })());
});

let puts = 0;
async function keep(cacheName, request, response) {
  // A redirected answer can't be given to a page's own request later; an opaque one can't be checked.
  if (!response || response.status !== 200 || response.redirected || !['basic', 'cors', 'default'].includes(response.type)) return;
  // Not the front page the host answers a tile it doesn't have with, which comes with the tiles'
  // own type (_headers): it is known by its "<".
  if (cacheName.startsWith('sheets-t-') && new Uint8Array(await response.clone().arrayBuffer())[0] === 0x3c) return;
  const cache = await caches.open(cacheName);
  await cache.put(request, response);
  if (cacheName.startsWith('sheets-t-') && ++puts % 100 === 0) {
    const keys = await cache.keys();
    for (const old of keys.slice(0, Math.max(0, keys.length - TILE_CAP))) await cache.delete(old);
  }
}

// The saved copy at once; the network only for what was never saved.
async function saved(event, key, k) {
  const nav = event.request.mode === 'navigate';
  const stepped = nav ? performance.now() : 0;
  const first = nav && life.fetches++ === 0;
  let s = await state();
  const stateAt = nav ? performance.now() : 0;
  const hadNext = Boolean(nav && s.next);
  if (nav && s.next) {
    // A complete newer build is waiting: this visit starts on it. Switching is decided in
    // memory at once; dropping the oldest generation (up to TILE_CAP tiles) and recording
    // the switch happen behind the scenes, never before this navigation is answered:
    // awaiting them cost cold return visits 1.3-2 s before the request even left (#406).
    // If the worker dies first, the next navigation makes the same switch again.
    const switched = { current: s.next, prev: s.current };
    const dropped = s.prev;
    s = switched;
    memo = Promise.resolve(switched);
    event.waitUntil((async () => { await save(switched); await dropGeneration(dropped); })().catch(() => {}));
  }
  s = s.current ? s : await current();
  const earlier = !nav && clients.get(event.clientId);
  const id = earlier && [s.current, s.prev].includes(earlier) ? earlier : s.current;
  if (nav && event.resultingClientId) clients.set(event.resultingClientId, id);
  const name = cacheFor(id, k);
  const matchAt = nav ? performance.now() : 0;
  const hit = await (await caches.open(name)).match(key);
  if (nav) {
    const done = performance.now();
    const timing = {
      boot: ago(stepped), // fetch event reached the worker, ms after script evaluation
      first, // first fetch this worker lifetime: the worker was just booted for it
      install: ago(life.install), activateStart: ago(life.actStart), activateEnd: ago(life.actEnd),
      stateMs: Math.round(stateAt - stepped), switched: hadNext,
      matchMs: Math.round(done - matchAt), hit: Boolean(hit), totalMs: Math.round(done - stepped),
    };
    event.waitUntil((async () => {
      await (await caches.open(STATE)).put(location.origin + TIMING_KEY, new Response(JSON.stringify(timing), { headers: { 'content-type': 'application/json' } }));
    })().catch(() => {}));
  }
  if (hit) return hit;
  const response = await fetch(event.request);
  if (response.ok) event.waitUntil(keep(name, key, response.clone()).catch(() => {}));
  return response;
}



// PMTiles archives (#297): the loader reads archives by byte range, and a range answer can't
// be replayed as a whole file, so the generation caches never kept them — repeat views
// re-fetched every range and offline views drew nothing (job 592). Here each range is kept
// under its own exact range key (the loader asks for the same header, directory and tile
// ranges on every view), so a repeat view is answered from this cache with no network, and
// an offline view draws what was seen. A whole-archive download was measured far slower
// (job 583: 65 s to street level), so misses still fetch only the requested range.
const RANGES = 'sheets-pmtiles-ranges-v1';
let rangePuts = 0;
async function rangeResponse(request, url) {
  const range = request.headers.get('range') ?? '';
  // A query parameter, not a fragment: Cache Storage ignores fragments, so ranges keyed
  // by fragment would all collide on one entry per archive.
  const key = `${url.href}?__range=${encodeURIComponent(range)}`;
  const cache = await caches.open(RANGES).catch(() => null);
  const hit = cache ? await cache.match(key).catch(() => null) : null;
  if (hit) {
    const bytes = await hit.arrayBuffer();
    const m = /bytes=(\d+)-(\d*)/.exec(range);
    const total = hit.headers.get('x-archive-size');
    const headers = { 'accept-ranges': 'bytes', 'content-length': String(bytes.byteLength) };
    // The cached slice may have been clamped at EOF, so its last byte is start+length-1,
    // not the requested end (and never bytes.length-1 for an open-ended range).
    if (m && total && bytes.byteLength) headers['content-range'] = `bytes ${m[1]}-${Number(m[1]) + bytes.byteLength - 1}/${total}`;
    return new Response(bytes, { status: range ? 206 : 200, headers });
  }
  const response = await fetch(request);
  if (cache && response.status === 206) {
    const total = /\/(\d+)$/.exec(response.headers.get('content-range') ?? '')?.[1];
    const body = await response.clone().arrayBuffer();
    const headers = { 'content-type': 'application/octet-stream' };
    if (total) headers['x-archive-size'] = total;
    await cache.put(key, new Response(body, { headers })).catch(() => {});
    if (++rangePuts % 100 === 0) {
      const keys = await cache.keys();
      for (const old of keys.slice(0, Math.max(0, keys.length - 600))) await cache.delete(old).catch(() => {});
    }
    return response;
  }
  if (response.status === 200) {
    // The host answered the range request with the whole file. Cloudflare Pages does this
    // by design ("Pages currently returns 200 responses for HTTP range requests", its
    // serving docs), and a cold edge on the custom domain does the same until the file is
    // cached there — so the first visit after a deploy, whose archives are new hashed
    // files no edge has seen, got whole archives here. Handing the whole file on as the
    // requested slice fed PMTiles garbage (directory read at the wrong offset) and its
    // tiles never decoded: Loading… until a reload found the edge warm (#694). Slice the
    // range out, cache the slice under its range key, and answer a proper 206.
    const m = /bytes=(\d+)-(\d*)/.exec(range);
    if (m) {
      const body = await response.arrayBuffer();
      const start = Number(m[1]);
      const end = m[2] ? Math.min(Number(m[2]), body.byteLength - 1) : body.byteLength - 1;
      // Past EOF (or a reversed range): unsatisfiable, as a byte-serving host answers.
      if (end < start) return new Response(null, { status: 416, headers: { 'accept-ranges': 'bytes', 'content-range': `bytes */${body.byteLength}` } });
      const slice = body.slice(start, end + 1);
      if (cache) {
        await cache.put(key, new Response(slice, { headers: { 'content-type': 'application/octet-stream', 'x-archive-size': String(body.byteLength) } })).catch(() => {});
        // Same bound as the 206 path above: on a host that always answers 200, every
        // slice arrives this way and the range cache would otherwise grow without limit.
        if (++rangePuts % 100 === 0) {
          const keys = await cache.keys();
          for (const old of keys.slice(0, Math.max(0, keys.length - 600))) await cache.delete(old).catch(() => {});
        }
      }
      return new Response(slice, { status: 206, headers: { 'accept-ranges': 'bytes', 'content-type': 'application/octet-stream', 'content-length': String(slice.byteLength), 'content-range': `bytes ${start}-${end}/${body.byteLength}` } });
    }
  }
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const archiveUrl = new URL(request.url);
  if (archiveUrl.origin === location.origin && archiveUrl.pathname.endsWith('.pmtiles') && request.headers.has('range')) {
    event.respondWith(rangeResponse(request, archiveUrl));
    return;
  }
  if (request.headers.has('range')) return;
  const url = new URL(request.url);
  const k = kind(url);
  if (!k) return;
  // The page is kept under its plain address: the theme a link forces is read by the page itself.
  const key = request.mode === 'navigate' ? new Request(url.origin + url.pathname) : request;
  event.respondWith(saved(event, key, k));
});

// --- Checking for a new build, behind the scenes ----------------------------------------------
const sameBytes = async (a, b) => {
  const tagA = a.headers.get('etag');
  const tagB = b.headers.get('etag');
  if (tagA && tagB) return tagA === tagB;
  const [x, y] = await Promise.all([a.clone().arrayBuffer(), b.clone().arrayBuffer()]);
  if (x.byteLength !== y.byteLength) return false;
  const p = new Uint8Array(x);
  const q = new Uint8Array(y);
  for (let i = 0; i < p.length; i++) if (p[i] !== q[i]) return false;
  return true;
};

let checking;
const revalidate = () => (checking ??= run().catch(() => {}).finally(() => { checking = null; }));
async function run() {
  const s = await state();
  if (!s.current || s.next) return;
  const cache = await caches.open(pageName(s.current));
  const urls = (await cache.keys()).map((r) => r.url);
  if (!urls.length) return;
  const fresh = [];
  let changed = false;
  for (let i = 0; i < urls.length; i += BATCH) {
    fresh.push(...await Promise.all(urls.slice(i, i + BATCH).map(async (url) => {
      const response = await fetch(new Request(url, { cache: 'no-cache' }));
      if (response.status !== 200 || response.redirected) throw new Error('Not a whole new build');
      if (!await sameBytes(await cache.match(url), response)) changed = true;
      return [url, response];
    })));
  }
  if (!changed) return;
  // All or nothing: the next generation exists only once every file of it is saved.
  const next = newId();
  try {
    const target = await caches.open(pageName(next));
    for (const [url, response] of fresh) await target.put(url, response);
  } catch (error) { await dropGeneration(next); throw error; }
  await save({ ...(await state()), next });
  for (const client of await self.clients.matchAll({ type: 'window' })) client.postMessage({ type: 'update' });
}

// The files the first visit fetched before this worker was there to keep them: the page lists
// them once it has drawn (js/sheets/main.js). Tiles may ONLY come from the HTTP cache:
// a missing/evicted entry waits for a later controlled visit, never another download.
// The page also asks here for the check above, once it has drawn.
self.addEventListener('message', (event) => {
  if (event.data?.type === 'revalidate') { event.waitUntil(revalidate()); return; }
  if (event.data?.type !== 'keep' || !Array.isArray(event.data.urls)) return;
  event.waitUntil((async () => {
    const { current: id } = await current();
    for (const href of event.data.urls) {
      let url;
      try { url = new URL(href, location.origin); } catch { continue; }
      const k = kind(url);
      if (!k) continue;
      url.hash = '';
      const request = new Request(url.href, k === 'tile'
        ? { mode: 'same-origin', credentials: 'omit', cache: 'only-if-cached' }
        : { mode: 'cors', credentials: 'omit' });
      const name = cacheFor(id, k);
      if (await (await caches.open(name)).match(request)) continue;
      try { await keep(name, request, await fetch(request)); } catch { /* offline again: the next visit keeps it */ }
    }
  })());
});
