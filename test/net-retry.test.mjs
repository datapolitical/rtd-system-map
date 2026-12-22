// #1141: a tile read that fails because the network is away must wait and
// retry (backoff, the online event, or another read's success), not reject
// its tile into MapLibre's never-retried errored state; and while it waits,
// the page says so in one short line.
import test from 'node:test';
import assert from 'node:assert/strict';
import { retrying, waitForRetry, createPulse, createNetNotice, RETRY_DELAYS_MS } from '../public/js/sheets/net-retry.js';
import { RangeCache, warmedFetchSource } from '../public/js/sheets/pmtiles.js';

test('a read retries a network failure with backoff until it answers', async () => {
  const delays = [];
  let tries = 0;
  const value = await retrying(async () => {
    if (++tries < 3) throw new TypeError('Failed to fetch');
    return 'bytes';
  }, { wait: async (ms) => { delays.push(ms); } });
  assert.equal(value, 'bytes');
  assert.equal(tries, 3);
  assert.deepEqual(delays, [RETRY_DELAYS_MS[0], RETRY_DELAYS_MS[1]]);
});

test('the backoff has a ceiling', async () => {
  const delays = [];
  let tries = 0;
  await retrying(async () => {
    if (++tries < 7) throw new TypeError('Failed to fetch');
  }, { wait: async (ms) => { delays.push(ms); } });
  assert.deepEqual(delays, [500, 1000, 2000, 4000, 4000, 4000]);
});

test('a failure retrying cannot help is not retried', async () => {
  let tries = 0;
  await assert.rejects(() => retrying(async () => {
    tries++;
    const error = new Error('Bad response code: 404');
    throw error;
  }), /404/);
  assert.equal(tries, 1);
});

test('an aborted read stops instead of retrying', async () => {
  const controller = new AbortController();
  let tries = 0;
  const done = retrying(async () => {
    tries++;
    controller.abort();
    throw new AbortErrorLike();
  }, { signal: controller.signal, wait: async () => {} });
  await assert.rejects(() => done);
  assert.equal(tries, 1);
});
class AbortErrorLike extends Error { constructor() { super('aborted'); this.name = 'AbortError'; } }

test('the online event wakes a waiting retry before its delay', async () => {
  const events = new EventTarget();
  const started = Date.now();
  const waiting = waitForRetry(60_000, { events });
  setTimeout(() => events.dispatchEvent(new Event('online')), 5);
  await waiting;
  assert.ok(Date.now() - started < 5000, 'woke on online, not after the full delay');
});

test('an abort wakes a waiting retry at once', async () => {
  const controller = new AbortController();
  const waiting = waitForRetry(60_000, { signal: controller.signal });
  controller.abort();
  await waiting;
});

test('a successful read wakes the other waiting reads', () => {
  const pulse = createPulse();
  const woke = [];
  pulse.add(() => woke.push('a'));
  pulse.add(() => woke.push('b'));
  pulse.beat();
  assert.deepEqual(woke, ['a', 'b']);
});

test('the notice explains a blocked map, and goes when the reads answer', () => {
  const el = { textContent: '', hidden: true };
  let online = false;
  const events = new EventTarget();
  const notice = createNetNotice(el, { online: () => online, events });
  assert.equal(el.hidden, true);
  notice.trouble();
  assert.equal(el.hidden, false);
  assert.match(el.textContent, /offline/i);
  online = true;
  events.dispatchEvent(new Event('online'));
  assert.match(el.textContent, /retrying/i);
  notice.trouble();
  notice.fine();
  assert.equal(el.hidden, false, 'one read still waiting keeps it up');
  notice.fine();
  assert.equal(el.hidden, true);
  assert.equal(el.textContent, '');
});

test('a tile range read survives a dropped network', async () => {
  const realFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    if (++calls === 1) throw new TypeError('Failed to fetch');
    return new Response(new Uint8Array([1, 2, 3, 4]), { status: 206 });
  };
  try {
    const source = warmedFetchSource('https://example.test/tiles/g.pmtiles', new Map(), new RangeCache(), { wait: async () => {} });
    const got = await source.getBytes(0, 4);
    assert.deepEqual([...new Uint8Array(got.data)], [1, 2, 3, 4]);
    assert.equal(calls, 2, 'the failed read was tried again, not rejected');
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('a temporary server answer is retried; a missing range is not', async () => {
  const realFetch = globalThis.fetch;
  const statuses = [503, 404];
  let calls = 0;
  globalThis.fetch = async () => new Response(null, { status: statuses[Math.min(calls++, statuses.length - 1)] });
  try {
    const source = warmedFetchSource('https://example.test/tiles/g.pmtiles', new Map(), new RangeCache(), { wait: async () => {} });
    await assert.rejects(() => source.getBytes(0, 4), /404/);
    assert.equal(calls, 2, '503 retried once, 404 rejected');
  } finally {
    globalThis.fetch = realFetch;
  }
});
