import test from 'node:test';
import assert from 'node:assert/strict';
import { scheduleDue, whatChanged } from '../refresh/check.mjs';

const meta = {
  built: '2026-11-06T20:00:00Z',
  sources: {
    experience: { id: 'exp', modified: 1000 },
    webmap: { id: 'map', modified: 2000 },
    layers: {
      routes: { url: 'https://arcgis.example/FeatureServer/4', lastEditDate: 3000 },
      stops: { url: 'https://arcgis.example/FeatureServer/2', lastEditDate: 4000 },
    },
    gtfs: { url: 'https://rtd.example/gtfs.zip', sha256: 'aaaa1111aaaa1111' },
  },
};

// RTD as it is now, by URL.
const rtd = (overrides = {}) => ({
  getJson: async (url) => {
    const now = {
      'https://www.arcgis.com/sharing/rest/content/items/exp?f=json': { modified: 1000 },
      'https://www.arcgis.com/sharing/rest/content/items/map?f=json': { modified: 2000 },
      'https://arcgis.example/FeatureServer/4?f=json': { editingInfo: { lastEditDate: 3000 } },
      'https://arcgis.example/FeatureServer/2?f=json': { editingInfo: { lastEditDate: 4000 } },
      ...overrides,
    }[url];
    if (now instanceof Error) throw now;
    if (!now) throw new Error(`unexpected ${url}`);
    return now;
  },
  sha256: async () => overrides.gtfs ?? 'aaaa1111aaaa1111',
});

test('nothing changed: no rebuild', async () => {
  assert.deepEqual(await whatChanged(meta, rtd()), { changes: [], problems: [] });
});

test('an edited layer, a new GTFS file or a changed item each call for a rebuild', async () => {
  const edited = await whatChanged(meta, rtd({ 'https://arcgis.example/FeatureServer/2?f=json': { editingInfo: { lastEditDate: 4500 } } }));
  assert.equal(edited.changes.length, 1);
  assert.match(edited.changes[0], /^stops layer: edited /);
  const newFeed = await whatChanged(meta, rtd({ gtfs: 'bbbb2222bbbb2222' }));
  assert.deepEqual(newFeed.changes, ['GTFS: new file (bbbb2222bbbb…, was aaaa1111aaaa…)']);
  const republished = await whatChanged(meta, rtd({ 'https://www.arcgis.com/sharing/rest/content/items/exp?f=json': { modified: 1500 } }));
  assert.equal(republished.changes.length, 1);
  assert.match(republished.changes[0], /^experience: modified/);
});

test('a source that cannot be read is reported, not rebuilt on', async () => {
  const out = await whatChanged(meta, rtd({ 'https://arcgis.example/FeatureServer/4?f=json': new Error('HTTP 503') }));
  assert.deepEqual(out.changes, []);
  assert.deepEqual(out.problems, ['routes layer: could not check (HTTP 503)']);
});

// A feed that carries the next schedule early (as RTD's 2026-12-03 feed did
// for 2027-01-03), and the live site's departures index derived from it.
const twoPeriodIndex = {
  tz: 'America/Denver',
  services: {
    FR: { days: '0000100', from: '20260927', to: '20270102' },
    FR_3883: { days: '0000100', from: '20270103', to: '20270327' },
    MT: { days: '1111000', from: '20260927', to: '20270102' },
    MT_3883: { days: '1111000', from: '20270103', to: '20270327' },
    SA: { days: '0000010', from: '20260927', to: '20270102' },
    SA_3883: { days: '0000010', from: '20270103', to: '20270327' },
    SU: { days: '0000001', from: '20260927', to: '20270102' },
    SU_3883: { days: '0000001', from: '20270103', to: '20270327' },
    WK: { days: '1111100', from: '20260927', to: '20270102' },
    WK_3883: { days: '1111100', from: '20270103', to: '20270327' },
  },
};

test('a schedule already in the feed is due only once its start date arrives', () => {
  const meta = {
    built: '2026-12-09T18:46:26.755Z',
    dates: { weekday: '2026-12-09', saturday: '2026-12-12', sunday: '2026-12-13' },
  };
  // Before it takes effect the map is still current.
  assert.equal(scheduleDue(meta, twoPeriodIndex, new Date('2027-01-02T12:00:00Z')), null);
  // On the day it takes effect it is due, and stays due (a stable reason, so
  // the watcher alerts once).
  const due = scheduleDue(meta, twoPeriodIndex, new Date('2027-01-03T12:00:00Z'));
  assert.match(due, /2027-01-03/);
  assert.equal(due, scheduleDue(meta, twoPeriodIndex, new Date('2027-01-10T12:00:00Z')));
});

test('a rebuild in the last days of the old schedule is due on the new start date (#357)', () => {
  // A build on 2026-12-30 samples the old period for every kind of day
  // (Sunday 2026-12-27, weekday 2026-12-31, Saturday 2027-01-02), so the
  // 2027-01-03 period is the next start after the build: not due on Jan 2 in
  // Denver, due at Denver midnight on Jan 3.
  const meta = {
    built: '2026-12-30T18:00:00Z',
    dates: { weekday: '2026-12-31', saturday: '2027-01-02', sunday: '2026-12-27' },
  };
  assert.equal(scheduleDue(meta, twoPeriodIndex, new Date('2027-01-03T06:00:00Z')), null, 'still Jan 2 in Denver');
  assert.match(scheduleDue(meta, twoPeriodIndex, new Date('2027-01-03T07:00:00Z')), /starting 2027-01-03/, 'Denver midnight on Jan 3');
});

test('after a rebuild on the new schedule nothing is due again', () => {
  const meta = {
    built: '2027-01-04T18:00:00Z',
    dates: { weekday: '2027-01-04', saturday: '2027-01-09', sunday: '2027-01-10' },
  };
  assert.equal(scheduleDue(meta, twoPeriodIndex, new Date('2027-01-10T12:00:00Z')), null);
});

test('a second published schedule taking effect later is not masked by the first (#357)', () => {
  // The merged departures index can carry two starts after the build (an
  // extra feed's period, then the main January period). Each taking effect
  // must alert: the watcher dedups by this string, so reporting only the
  // first start would keep returning it after the second takes effect and
  // the second would never alert (unless a rebuild intervenes).
  const meta = { built: '2026-12-15T18:00:00Z', dates: { weekday: '2026-12-15' } };
  const index = {
    tz: 'America/Denver',
    services: {
      WK: { days: '1111100', from: '20260927', to: '20270102' },
      EARLY: { days: '1111100', from: '20261220', to: '20270102' },
      LATE: { days: '1111100', from: '20270103', to: '20270327' },
    },
  };
  const first = scheduleDue(meta, index, new Date('2026-12-20T12:00:00Z'));
  assert.match(first, /starting 2026-12-20/);
  assert.equal(scheduleDue(meta, index, new Date('2027-01-02T12:00:00Z')), first, 'stable until the next start');
  const second = scheduleDue(meta, index, new Date('2027-01-03T12:00:00Z'));
  assert.match(second, /starting 2027-01-03/, 'the later start alerts too');
  assert.notEqual(second, first);
});

test('a feed with a single service period is never due', () => {
  const meta = { built: '2026-12-09T18:00:00Z', dates: { weekday: '2026-12-09' } };
  const index = { services: { WK: { days: '1111100', from: '20260927', to: '20270327' } } };
  assert.equal(scheduleDue(meta, index, new Date('2027-01-03T12:00:00Z')), null);
});

test('a missing departures index or missing dates is not due', () => {
  assert.equal(scheduleDue({ built: '2026-12-09T18:00:00Z' }, {}, new Date('2027-01-03T12:00:00Z')), null);
  assert.equal(scheduleDue({}, twoPeriodIndex, new Date('2027-01-03T12:00:00Z')), null);
});

test('the schedule date is the feed timezone\u2019s date, not UTC\u2019s', () => {
  const meta = { built: '2026-12-09T18:46:26.755Z', dates: { weekday: '2026-12-09' } };
  // Jan 3 00:00 UTC is Jan 2 17:00 in Denver: not due yet. Jan 3 07:00 UTC is Denver midnight: due.
  assert.equal(scheduleDue(meta, twoPeriodIndex, new Date('2027-01-03T00:00:00Z')), null, 'still Jan 2 in Denver');
  assert.match(scheduleDue(meta, twoPeriodIndex, new Date('2027-01-03T07:00:00Z')), /2027-01-03/, 'Denver midnight on Jan 3');
  // DST season (MDT, UTC-6): Jul 5 05:00 UTC is Jul 4 23:00 MDT.
  const summer = { tz: 'America/Denver', services: { A: { from: '20260704', to: '20261231' }, B: { from: '20260901', to: '20261231' } } };
  assert.equal(scheduleDue({ built: '2026-07-01T00:00:00Z', dates: { w: '2026-07-01' } }, summer, new Date('2026-07-04T05:00:00Z')), null);
  assert.match(scheduleDue({ built: '2026-07-01T00:00:00Z', dates: { w: '2026-07-01' } }, summer, new Date('2026-07-04T06:00:00Z')), /2026-07-04/);
});
