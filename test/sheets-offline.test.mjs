import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
const ORIGIN = 'https://map.test';
const urlOf = (x) => (typeof x === 'string' ? x : x.url);

// A worker run against in-memory caches and a scripted network. `site` maps a path to its body now.
function worker(site = {}, { offline = false } = {}) {
  const stores = new Map();
  const events = new Map();
  const posted = [];
  const fetched = [];
  const requests = [];
  const state = { site: { ...site }, httpCache: {}, offline };
  const open = (name) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const m = stores.get(name);
    return {
      match: async (r) => m.get(urlOf(r))?.clone(),
      put: async (r, res) => { m.set(urlOf(r), res.clone()); },
      keys: async () => [...m.keys()].map((u) => new Request(u)),
      delete: async (r) => m.delete(urlOf(r)),
    };
  };
  const context = vm.createContext({
    URL, Request, Response, Uint8Array, Date, Math, JSON, Promise, Map, Set, Error, performance,
    location: { origin: ORIGIN },
    self: {
      addEventListener: (name, fn) => events.set(name, fn),
      registration: {}, skipWaiting() {},
      clients: { claim: async () => {}, matchAll: async () => [{ postMessage: (m) => posted.push(m) }] },
    },
    fetch: async (request) => {
      const path = new URL(urlOf(request)).pathname;
      requests.push(request);
      if (request.cache === 'only-if-cached') {
        if (!(path in state.httpCache)) throw new TypeError('HTTP cache miss');
        return new Response(state.httpCache[path]);
      }
      fetched.push(path);
      if (state.offline) throw new Error('offline');
      if (!(path in state.site)) return new Response('missing', { status: 404 });
      const range = request.headers?.get?.('range');
      if (range && state.range206) {
        const m = /bytes=(\d+)-(\d*)/.exec(range);
        const body = state.site[path];
        const slice = body.slice(Number(m[1]), m[2] ? Number(m[2]) + 1 : undefined);
        return new Response(slice, { status: 206, headers: { 'content-range': `bytes ${m[1]}-${Number(m[1]) + slice.length - 1}/${body.length}`, etag: `"${body}"` } });
      }
      return new Response(state.site[path], { status: 200, headers: { etag: `"${state.site[path]}"` } });
    },
    caches: { open: async (n) => open(n), keys: async () => [...stores.keys()], delete: async (n) => { if (state.deleteGate) await state.deleteGate; stores.delete(n); } },
  });
  vm.runInContext(source, context);
  const background = [];
  const w = {
    state, posted, fetched, requests, stores,
    async ask(path = '/', { navigate = false, clientId = 'tab' } = {}) {
      const request = new Request(`${ORIGIN}${path}`);
      Object.defineProperty(request, 'mode', { value: navigate ? 'navigate' : 'cors' });
      let answer;
      events.get('fetch')({ request, clientId, resultingClientId: navigate ? clientId : undefined,
        respondWith: (p) => { answer = p; }, waitUntil: (p) => background.push(p) });
      return answer && (await answer).text();
    },
    async askRange(path, range) {
      const request = new Request(`${ORIGIN}${path}`, { headers: { range } });
      let answer;
      events.get('fetch')({ request, clientId: 'tab', respondWith: (p) => { answer = p; }, waitUntil: (p) => background.push(p) });
      const res = answer && (await answer);
      return { status: res?.status, text: res ? await res.text() : null, rangeHeader: res?.headers.get('content-range') };
    },
    handled: (path) => { let r; events.get('fetch')({ request: new Request(`${ORIGIN}${path}`), respondWith: () => { r = true; }, waitUntil() {} }); return Boolean(r); },
    async message(data) { events.get('message')({ data, waitUntil: (p) => background.push(p) }); await w.settle(); },
    async settle() { await Promise.all(background.splice(0)); },
  };
  return w;
}
const BUILD_A = { '/': 'page A', '/js/a.js': 'script A', '/data/meta.json': 'meta A' };

// The first visit's files are handed over by the page once it has drawn.
async function seed(w, paths = Object.keys(BUILD_A)) {
  await w.message({ type: 'keep', urls: paths.map((p) => ORIGIN + p) });
}

test('a return visit is answered from saved copies without waiting for the network', async () => {
  const w = worker(BUILD_A);
  await seed(w);
  w.fetched.length = 0;
  w.state.site = {}; // a network that would answer nothing; it must not even be asked
  assert.equal(await w.ask('/', { navigate: true }), 'page A');
  assert.equal(await w.ask('/js/a.js'), 'script A');
  assert.equal(await w.ask('/data/meta.json'), 'meta A');
  assert.equal(w.fetched.length, 0);
});

test('offline, saved copies still open the page', async () => {
  const w = worker(BUILD_A);
  await seed(w);
  w.state.offline = true;
  assert.equal(await w.ask('/', { navigate: true }), 'page A');
  await w.message({ type: 'revalidate' });
  assert.equal(await w.ask('/', { navigate: true }), 'page A');
  assert.equal(w.posted.length, 0);
});

test('a first visit, or a file never saved, goes to the network and is then kept', async () => {
  const w = worker(BUILD_A);
  assert.equal(await w.ask('/', { navigate: true }), 'page A');
  await w.settle();
  w.state.offline = true;
  assert.equal(await w.ask('/', { navigate: true }), 'page A');
  w.state.offline = false;
  w.state.site['/js/late.js'] = 'late';
  assert.equal(await w.ask('/js/late.js'), 'late');
});

test('a new deploy is saved whole behind the scenes and reaches the next navigation', async () => {
  const w = worker(BUILD_A);
  await seed(w);
  w.state.site = { '/': 'page B', '/js/a.js': 'script B', '/data/meta.json': 'meta B' };
  assert.equal(await w.ask('/', { navigate: true, clientId: 'one' }), 'page A'); // this visit still opens at once
  await w.message({ type: 'revalidate' });
  assert.equal(JSON.stringify(w.posted), '[{"type":"update"}]');
  // The page already open keeps getting its own build, never half of each.
  assert.equal(await w.ask('/js/a.js', { clientId: 'one' }), 'script A');
  // The next navigation starts on the new build, all of it.
  assert.equal(await w.ask('/', { navigate: true, clientId: 'two' }), 'page B');
  assert.equal(await w.ask('/js/a.js', { clientId: 'two' }), 'script B');
  assert.equal(await w.ask('/data/meta.json', { clientId: 'two' }), 'meta B');
});

test('switching to a waiting build answers the navigation without waiting for the old generation to be dropped (#406)', async () => {
  const w = worker(BUILD_A);
  await seed(w);
  w.state.site = { '/': 'page B', '/js/a.js': 'script B', '/data/meta.json': 'meta B' };
  await w.message({ type: 'revalidate' }); // a complete newer build is waiting (next generation)
  assert.equal(await w.ask('/', { navigate: true, clientId: 'one' }), 'page B'); // switch to it: build A is now the oldest generation
  w.state.site = { '/': 'page C', '/js/a.js': 'script C', '/data/meta.json': 'meta C' };
  await w.message({ type: 'revalidate' }); // build C waiting; switching to it must drop build A's generation
  // Dropping the oldest generation is slow on a phone (up to TILE_CAP tiles): hold it open.
  let release;
  w.state.deleteGate = new Promise((r) => { release = r; });
  const answer = w.ask('/', { navigate: true, clientId: 'two' });
  const raced = await Promise.race([answer, new Promise((r) => setTimeout(() => r('still waiting'), 250))]);
  assert.equal(raced, 'page C', 'the navigation must be answered from the new build at once, not behind the deletion');
  release();
  await w.settle();
  assert.equal(await w.ask('/js/a.js', { clientId: 'two' }), 'script C');
});

test('data never mixes two builds: a check that cannot finish changes nothing', async () => {
  const w = worker(BUILD_A);
  await seed(w);
  w.state.site = { '/': 'page B', '/js/a.js': 'script B' }; // meta.json now missing: half a deploy
  await w.message({ type: 'revalidate' });
  assert.equal(w.posted.length, 0);
  w.state.offline = true;
  assert.equal(await w.ask('/', { navigate: true }), 'page A');
  assert.equal(await w.ask('/js/a.js'), 'script A');
  assert.equal(await w.ask('/data/meta.json'), 'meta A');
});

test('an unchanged build is not saved again and no update is announced', async () => {
  const w = worker(BUILD_A);
  await seed(w);
  const before = [...w.stores.keys()].sort();
  await w.message({ type: 'revalidate' });
  assert.equal(w.posted.length, 0);
  assert.deepEqual([...w.stores.keys()].sort(), before);
});

test('tiles come from saved copies too, kept apart from the page files', async () => {
  const w = worker({ ...BUILD_A, '/tiles/sheet-2.5/12/853/1554.pbf': 'tile' });
  await seed(w);
  assert.equal(await w.ask('/tiles/sheet-2.5/12/853/1554.pbf'), 'tile'); // never saved: network, then kept
  await w.settle();
  w.state.offline = true;
  assert.equal(await w.ask('/tiles/sheet-2.5/12/853/1554.pbf'), 'tile');
  assert.ok([...w.stores.keys()].some((n) => n.startsWith('sheets-t-')));
});

test('first-visit tile handoff can only read the HTTP cache, never download a tile again', async () => {
  const path = '/tiles/ground/10/213/388.pbf';
  const w = worker();
  w.state.httpCache[path] = 'cached tile';
  await seed(w, [path]);
  assert.equal(w.requests.length, 1);
  assert.equal(w.requests[0].cache, 'only-if-cached');
  assert.equal(w.requests[0].mode, 'same-origin');
  assert.deepEqual(w.fetched, []);
  w.state.offline = true;
  assert.equal(await w.ask(path), 'cached tile');
});

test('a tile missing from the HTTP cache waits for an ordinary controlled request', async () => {
  const path = '/tiles/ground/10/213/388.pbf';
  const w = worker({ [path]: 'tile from network' });
  await seed(w, [path]);
  assert.deepEqual(w.fetched, [], 'the keep handoff must not use the network on a cache miss');
  assert.equal(await w.ask(path), 'tile from network');
  await w.settle();
  w.state.offline = true;
  assert.equal(await w.ask(path), 'tile from network');
});

test('a navigation leaves inside-worker timings for the load log (#406)', async () => {
  const w = worker(BUILD_A);
  await seed(w);
  assert.equal(await w.ask('/', { navigate: true }), 'page A');
  await w.settle();
  const stateCache = w.stores.get('sheets-state');
  const timing = JSON.parse(await stateCache.get(`${ORIGIN}/__sheets-timing`).text());
  assert.equal(timing.hit, true);
  assert.equal(timing.first, true);
  assert.equal(timing.switched, false);
  for (const k of ['boot', 'stateMs', 'matchMs', 'totalMs']) assert.equal(typeof timing[k], 'number', k);
});

test('the live relay, the classic map and other pages are left alone', () => {
  const w = worker(BUILD_A);
  assert.equal(w.handled('/classic/'), false);
  assert.equal(w.handled('/live/arrivals'), false);
  assert.equal(w.handled('/api/live.json'), false);
  assert.equal(w.handled('/data/departures/A.json'), true);
  assert.equal(w.handled('/data/live-groups.json'), true, 'Live ids belong to the same cached generation as their tiles');
});

test('a range request answered with the whole file is sliced to 206 and cached (#694)', async () => {
  // Cloudflare Pages answers range requests with 200 and the whole file (its docs say so; a
  // cold edge on the custom domain does the same, a warm one answers 206). The worker must
  // slice the range out itself: the page asked for bytes 2-5, never for the file. Without
  // the slicing the whole archive reached the PMTiles reader as if it were the slice, the
  // directory parsed as garbage, and a post-deploy return visit stayed on Loading… (#694).
  const w = worker({ '/tiles/a-123.pmtiles': '0123456789abcdef' });
  const first = await w.askRange('/tiles/a-123.pmtiles', 'bytes=2-5');
  assert.equal(first.status, 206);
  assert.equal(first.text, '2345');
  assert.equal(first.rangeHeader, 'bytes 2-5/16');
  w.state.offline = true; // a repeat visit is answered from the range cache, no network
  const second = await w.askRange('/tiles/a-123.pmtiles', 'bytes=2-5');
  assert.equal(second.status, 206);
  assert.equal(second.text, '2345');
});

test('a 206 range answer is cached and replayed (#694)', async () => {
  const w = worker({ '/tiles/a-123.pmtiles': '0123456789abcdef' });
  w.state.range206 = true;
  const first = await w.askRange('/tiles/a-123.pmtiles', 'bytes=4-9');
  assert.equal(first.status, 206);
  assert.equal(first.text, '456789');
  w.state.offline = true;
  assert.equal((await w.askRange('/tiles/a-123.pmtiles', 'bytes=4-9')).text, '456789');
});

test('a whole-file range answer truncated at EOF replays with the clamped end (#694 review)', async () => {
  const w = worker({ '/tiles/a-123.pmtiles': '0123456789abcdef' });
  const first = await w.askRange('/tiles/a-123.pmtiles', 'bytes=14-100');
  assert.equal(first.status, 206);
  assert.equal(first.text, 'ef');
  assert.equal(first.rangeHeader, 'bytes 14-15/16');
  const open = await w.askRange('/tiles/a-123.pmtiles', 'bytes=14-');
  assert.equal(open.text, 'ef');
  assert.equal(open.rangeHeader, 'bytes 14-15/16');
  w.state.offline = true; // replays come from the range cache below
  const replay = await w.askRange('/tiles/a-123.pmtiles', 'bytes=14-100');
  assert.equal(replay.status, 206);
  assert.equal(replay.text, 'ef');
  assert.equal(replay.rangeHeader, 'bytes 14-15/16', 'replay must not claim bytes past EOF');
  const openReplay = await w.askRange('/tiles/a-123.pmtiles', 'bytes=14-');
  assert.equal(openReplay.rangeHeader, 'bytes 14-15/16', 'open-ended replay ends at the last cached byte, not at its length');
});

test('a whole-file range answer past EOF (or reversed) is 416 and not cached (#694 review)', async () => {
  const w = worker({ '/tiles/a-123.pmtiles': '0123456789abcdef' });
  const past = await w.askRange('/tiles/a-123.pmtiles', 'bytes=20-25');
  assert.equal(past.status, 416);
  assert.equal(past.rangeHeader, 'bytes */16');
  const reversed = await w.askRange('/tiles/a-123.pmtiles', 'bytes=5-2');
  assert.equal(reversed.status, 416);
  assert.equal(reversed.rangeHeader, 'bytes */16');
  assert.equal(w.stores.get('sheets-pmtiles-ranges-v1')?.size ?? 0, 0, 'nothing cached for an unsatisfiable range');
});

test('whole-file slices are trimmed from the range cache like 206 slices (#694 review)', async () => {
  // On a host that answers every range with 200 (Cloudflare Pages itself), every slice
  // arrives through the whole-file path; it must be bounded like the 206 path (600).
  const w = worker({ '/tiles/a-123.pmtiles': 'x'.repeat(1000) });
  for (let i = 0; i < 700; i++) await w.askRange('/tiles/a-123.pmtiles', `bytes=${i}-${i}`);
  const ranges = w.stores.get('sheets-pmtiles-ranges-v1');
  assert.ok(ranges && ranges.size <= 600, `range cache bounded at 600, holds ${ranges?.size}`);
});

test('the PMTiles archive manifest is available offline', async () => {
  const w = worker({ '/tiles/archives.json': 'saved' });
  await seed(w, ['/tiles/archives.json']);
  w.state.offline = true;
  assert.equal(await w.ask('/tiles/archives.json'), 'saved');
});
