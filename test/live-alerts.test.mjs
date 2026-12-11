import assert from 'node:assert/strict';
import { test } from 'node:test';
import { attemptSend, initialAlertState, needsWrite, pushoverSender, recordCycle } from '../live/src/alerts.mjs';
import { SourceError, chooseVehicles, makeBackoff } from '../live/src/graphql.mjs';

const T0 = Date.UTC(2026, 11, 9, 16, 0, 0); // 9:00 AM Denver
const fail = (detail = 'HTTP 500 (tile aurora)', reason = 'graphql-failed') => ({ source: 'public', reason, detail });
const ok = { source: 'graphql', reason: null, detail: null };
const fakeSender = (res = { ok: true, status: 200 }) => {
  const sent = [];
  const sender = async (p) => { sent.push(p); return res; };
  return { sent, sender };
};
async function drive(state, outcomes, sender, { step = 10_000, timeoutMs, start = T0 } = {}) {
  let now = start;
  const logs = [];
  for (const o of outcomes) {
    recordCycle(state, o, now);
    await attemptSend(state, { sender, now, log: (l) => logs.push(l), timeoutMs });
    now += step;
  }
  return { logs, end: now };
}

test('1: one failure, and scattered failures, send nothing', async () => {
  const { sent, sender } = fakeSender();
  const state = initialAlertState();
  await drive(state, [fail()], sender);
  assert.equal(sent.length, 0);
  const scattered = Array.from({ length: 29 }, (_, i) => (i % 3 === 0 ? fail() : ok));
  await drive(state, scattered, sender);
  assert.equal(sent.length, 0, '23 of 30 would alert; scattered here stays below 24 in any window check');
});

test('2: 24 failures in 30 cycles alert exactly once, and 100 more failures stay silent', async () => {
  const { sent, sender } = fakeSender();
  const state = initialAlertState();
  const first30 = [...Array(24).fill(fail()), ...Array(6).fill(ok)];
  assert.equal(first30.length, 30);
  await drive(state, first30, sender);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].title, 'RTD map: live vehicles on backup feed');
  assert.match(sent[0].message, /^24 of the last 30 vehicle cycles fell back/);
  await drive(state, Array(100).fill(fail()), sender);
  assert.equal(sent.length, 1);
});

test('3: 30 GraphQL in a row recover once, and a new outage alerts again', async () => {
  const { sent, sender } = fakeSender();
  const state = initialAlertState();
  await drive(state, Array(24).fill(fail()), sender);
  assert.equal(sent.length, 1);
  await drive(state, Array(29).fill(ok), sender);
  assert.equal(sent.length, 1, 'no recovery before 30 in a row');
  await drive(state, [ok], sender);
  assert.equal(sent.length, 2);
  assert.equal(sent[1].title, 'RTD map: live vehicles back on GraphQL');
  assert.match(sent[1].message, /backup feed for \d+ (min|h)/);
  await drive(state, Array(24).fill(fail()), sender);
  assert.equal(sent.length, 3);
  assert.equal(sent[2].title, 'RTD map: live vehicles on backup feed');
});

test('4: a gap of more than 10 minutes clears the window', async () => {
  const { sent, sender } = fakeSender();
  const state = initialAlertState();
  await drive(state, Array(20).fill(fail()), sender);
  // >10 min with no polling: the next cycles start a fresh window.
  recordCycle(state, fail(), T0 + 20 * 10_000 + 11 * 60_000);
  await attemptSend(state, { sender, now: T0 + 20 * 10_000 + 11 * 60_000, log() {} });
  assert.equal(state.window.length, 1);
  assert.equal(sent.length, 0);
  const tGap = T0 + 20 * 10_000 + 11 * 60_000;
  await drive(state, Array(22).fill(fail()), sender, { start: tGap + 10_000 });
  assert.equal(sent.length, 0, 'old 20 must not combine with the new blip (23 total in fresh window)');
  await drive(state, [fail()], sender, { start: tGap + 23 * 10_000 });
  assert.equal(sent.length, 1, '24 in the fresh window alerts');
});

test('4b: a >10 min gap keeps alerted state: recovery still pushes, and a still-broken feed does not re-alert', async () => {
  // Recovery after a quiet gap
  const { sent, sender } = fakeSender();
  const state = initialAlertState();
  await drive(state, Array(24).fill(fail()), sender);
  assert.equal(sent.length, 1);
  assert.equal(state.alerted, true);
  const gapAt = T0 + 24 * 10_000 + 11 * 60_000;
  await drive(state, Array(29).fill(ok), sender, { start: gapAt });
  assert.equal(sent.length, 1, 'no recovery before 30 in a row after the gap');
  await drive(state, [ok], sender, { start: gapAt + 29 * 10_000 });
  assert.equal(sent.length, 2);
  assert.equal(sent[1].title, 'RTD map: live vehicles back on GraphQL');
  // Still broken after a quiet gap: no second alert
  const second = fakeSender();
  const state2 = initialAlertState();
  await drive(state2, Array(24).fill(fail()), second.sender);
  assert.equal(second.sent.length, 1);
  await drive(state2, Array(40).fill(fail()), second.sender, { start: T0 + 24 * 10_000 + 60 * 60_000 });
  assert.equal(second.sent.length, 1, 'no repeat alert after the gap');
});

test('5: message text for HTTP 403 (key rotation), no-key (missing secret), and truncated tile', async () => {
  for (const [outcome, check] of [
    [fail('HTTP 403 (tile aurora)'), (m) => { assert.match(m, /The GraphQL key may have been rotated\./); assert.match(m, /HTTP 403 \(tile aurora\)/); }],
    [fail('no-key', 'no-key'), (m) => assert.match(m, /The RTD_GRAPHQL_API_KEY secret is missing\./)],
    [fail('truncated (tile aurora)'), (m) => { assert.match(m, /truncated \(tile aurora\)/); assert.doesNotMatch(m, /key may have been rotated/); }],
  ]) {
    const { sent, sender } = fakeSender();
    const state = initialAlertState();
    await drive(state, Array(24).fill(outcome), sender);
    assert.equal(sent.length, 1);
    check(sent[0].message);
    assert.match(sent[0].message, /The map keeps working on the public feed\./);
    assert.match(sent[0].message, /Denver time/);
    assert.match(sent[0].message, /starting Dec 9, 9:00 AM/);
  }
});

test('6: missing Pushover secrets: no send attempted; with secrets, token/user only in the form body', async () => {
  assert.equal(pushoverSender({ token: '', user: 'u' }), null);
  assert.equal(pushoverSender({ token: 't', user: undefined }), null);
  const state = initialAlertState();
  for (let i = 0; i < 24; i++) recordCycle(state, fail(), T0 + i * 10_000);
  assert.equal(await attemptSend(state, { sender: null, now: T0 + 24 * 10_000, log() {} }), false);
  assert.ok(state.pending, 'pending stays, but nothing was attempted');
  // A real sender with fake fetch: body carries token/user/priority, URL does not.
  let seen;
  const sender = pushoverSender({ token: 'tok', user: 'usr', fetchImpl: async (url, init) => { seen = { url, init }; return { ok: true, status: 200 }; } });
  await sender({ title: 'T', message: 'M' });
  assert.equal(seen.url, 'https://api.pushover.net/1/messages.json');
  assert.ok(!seen.url.includes('tok') && !seen.url.includes('usr'));
  const body = new URLSearchParams(seen.init.body);
  assert.equal(body.get('token'), 'tok');
  assert.equal(body.get('user'), 'usr');
  assert.equal(body.get('priority'), '0');
});

test('6b: a failed send logs status= and retries at most once a minute, then succeeds once', async () => {
  const logs = [];
  const state = initialAlertState();
  let now = T0;
  for (let i = 0; i < 24; i++) { recordCycle(state, fail(), now); now += 10_000; }
  let attempts = 0;
  const flaky = async () => (++attempts === 1 ? { ok: false, status: 503 } : { ok: true, status: 200 });
  await attemptSend(state, { sender: flaky, now, log: (l) => logs.push(l) });
  assert.deepEqual(logs, ['live alert: send failed status=503']);
  recordCycle(state, fail(), now + 10_000);
  await attemptSend(state, { sender: flaky, now: now + 10_000, log: (l) => logs.push(l) });
  assert.equal(attempts, 1, 'no retry within a minute');
  recordCycle(state, fail(), now + 60_000);
  await attemptSend(state, { sender: flaky, now: now + 60_000, log: (l) => logs.push(l) });
  assert.equal(attempts, 2);
  assert.deepEqual(logs, ['live alert: send failed status=503', 'live alert: sent kind=alert']);
});

test('7: a sender that throws or hangs does not block the cycle (time-boxed)', async () => {
  for (const sender of [
    async () => { throw new Error('boom'); },
    () => new Promise(() => {}), // hangs forever
  ]) {
    const state = initialAlertState();
    let now = T0;
    const started = Date.now();
    for (let i = 0; i < 24; i++) {
      recordCycle(state, fail(), now);
      await attemptSend(state, { sender, now, log() {}, timeoutMs: 30 });
      now += 10_000;
    }
    assert.ok(Date.now() - started < 2000, 'attempts return promptly despite the bad sender');
    assert.ok(state.pending, 'push still pending for a later retry, cycle outcomes kept recording');
    assert.equal(state.window.length, 24);
  }
});

test('chooseVehicles reports its outcome without changing its result', async () => {
  const outcomes = [];
  const pub = { at: 1, list: [] };
  const got = await chooseVehicles({ key: 'k', fetchGraphql: async () => { throw new Error('x'); }, fetchPublic: async () => pub, log() {}, onOutcome: (o) => outcomes.push(o) });
  assert.equal(got, pub);
  assert.deepEqual(outcomes, [{ source: 'public', reason: 'graphql-failed', detail: 'unexpected error' }]);
});

test('8: a pending alert that cannot be sent is dropped once GraphQL has been back for 30 cycles, and no stale push follows', async () => {
  const bad = fakeSender({ ok: false, status: 500 });
  const state = initialAlertState();
  await drive(state, Array(24).fill(fail()), bad.sender);
  assert.equal(state.pending?.kind, 'alert', 'the send is failing, so the alert stays pending');
  const good = fakeSender();
  await drive(state, Array(29).fill(ok), bad.sender, { start: T0 + 300_000 });
  assert.equal(state.pending?.kind, 'alert', 'not yet recovered');
  await drive(state, [ok], bad.sender, { start: T0 + 600_000 });
  assert.equal(state.pending, null, 'dropped on recovery');
  assert.equal(state.alerted, false);
  await drive(state, Array(40).fill(ok), good.sender, { start: T0 + 700_000 });
  assert.equal(good.sent.length, 0, 'no alert and no recovery push for an outage the owner was never told about');
  await drive(state, Array(24).fill(fail()), good.sender, { start: T0 + 1_200_000 });
  assert.equal(good.sent.length, 1, 'a new outage still alerts');
});

test('9: state is written only when it changed: a healthy hour is a handful of writes, a settled outage too', async () => {
  const { sender } = fakeSender();
  const state = initialAlertState();
  let saved = null;
  let writes = 0;
  let now = T0;
  const cycle = async (o) => {
    recordCycle(state, o, now);
    await attemptSend(state, { sender, now, log() {} });
    const w = needsWrite(state, saved);
    if (w) { writes++; saved = w; }
    now += 10_000;
  };
  for (let i = 0; i < 360; i++) await cycle(ok); // an hour, healthy
  assert.ok(writes <= 14, `healthy hour wrote ${writes}`);
  const before = writes;
  for (let i = 0; i < 60; i++) await cycle(fail()); // outage, alert goes out and the window settles
  const during = writes - before;
  assert.ok(during >= 2, 'the crossing and the alert are written');
  const settled = writes;
  for (let i = 0; i < 360; i++) await cycle(fail()); // an hour, settled outage
  assert.ok(writes - settled <= 14, `settled hour wrote ${writes - settled}`);
  assert.equal(needsWrite(state, null) !== null, true, 'with nothing saved yet, it writes');
});

test('10: a back-off cycle still counts as a fallback for the alert, with the failure that caused it', async () => {
  const state = initialAlertState();
  const backoff = makeBackoff(() => 0);
  const base = { key: 'k', backoff, log() {}, fetchPublic: async () => ({ at: 1, list: [] }), onOutcome: (o) => recordCycle(state, o, 0) };
  await chooseVehicles({ ...base, fetchGraphql: async () => { throw new SourceError('HTTP 401', 'aurora', 401); } });
  await chooseVehicles({ ...base, fetchGraphql: async () => assert.fail('skipped during back-off') });
  assert.deepEqual(state.window.map((o) => o.source), ['public', 'public']);
  assert.equal(state.window[1].detail, 'HTTP 401 (tile aurora)');
});
