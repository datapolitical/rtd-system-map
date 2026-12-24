// The map opens on the Sunday drawing for the whole Denver date of a day RTD runs Sunday
// service on a weekday date (decided 2026-12-24; not the clock-driven switch #233 rejected).
// The dates come from the feed's calendar (the departures index), never a list in the page.
import test from 'node:test';
import assert from 'node:assert/strict';
import { holidayTime, timeLabel } from '../public/js/sheets/times.js';
import { readView, writeView, withMode, withTime, timeAsked } from '../public/js/sheets/address.js';
import { spanishStrings } from '../public/js/lang.js';

const index = {
  tz: 'America/Denver', from: '20250101', to: '20271231',
  services: { SU: { days: '0000001' }, WK: { days: '1111100' }, SA: { days: '0000010' }, 'hop:a': { days: '0000010' }, 'hop:b': { days: '0000001' } },
  exceptions: [['20261225', 'SU', 1], ['20261225', 'WK', 2], ['20270101', 'SU', 1], ['20261224', 'hop:a', 1], ['20261231', 'WK', 2]],
};
const at = (iso) => new Date(iso);

test('Dec 25 and Jan 1 open on Sunday for the whole Denver day, by the feed', () => {
  assert.equal(holidayTime(index, at('2026-12-25T00:00:01-07:00')), 'sunday');
  assert.equal(holidayTime(index, at('2026-12-25T23:59:59-07:00')), 'sunday');
  assert.equal(holidayTime(index, at('2027-01-01T12:00:00-07:00')), 'sunday');
});
test('the days around them, and an ordinary Sunday, keep the usual drawing', () => {
  for (const d of ['2026-12-24T12:00:00-07:00', '2026-12-26T00:00:01-07:00', '2027-01-02T12:00:00-07:00', '2026-12-31T12:00:00-07:00', '2026-12-27T12:00:00-07:00']) assert.equal(holidayTime(index, at(d)), 'weekday', d);
});
test('the date is Denver’s whatever the device’s zone: 10 pm Dec 24 in Denver is still Dec 24', () => {
  assert.equal(holidayTime(index, at('2026-12-25T05:00:00Z')), 'weekday'); // 10 pm Dec 24 Denver (already Dec 25 in Europe)
  assert.equal(holidayTime(index, at('2026-12-25T07:00:00Z')), 'sunday'); // midnight Dec 25 Denver
  assert.equal(holidayTime(index, at('2026-12-26T06:59:00Z')), 'sunday'); // 11:59 pm Dec 25 Denver
  assert.equal(holidayTime(index, at('2026-12-26T07:00:00Z')), 'weekday');
});
test('no calendar, or a date outside it, is the usual drawing', () => {
  assert.equal(holidayTime(null, at('2026-12-25T12:00:00-07:00')), 'weekday');
  assert.equal(holidayTime({ ...index, to: '20261201' }, at('2026-12-25T12:00:00-07:00')), 'weekday');
});
test('the Key says Sunday · holiday, in Spanish too', () => {
  assert.equal(timeLabel('sunday', { midday: ['09:00', '15:00'] }, true), 'Sunday · holiday, 9am to 3pm');
  assert.equal(timeLabel('sunday', {}, true), 'Sunday · holiday');
  assert.equal(timeLabel('saturday', { midday: ['09:00', '15:00'] }, true), 'Saturday, 9am to 3pm');
  assert.equal(timeLabel('sunday', { midday: ['09:00', '15:00'] }), 'Sunday, 9am to 3pm');
  assert.ok(spanishStrings);
});
test('a pick on a holiday stays in the address, so it survives a reload', () => {
  const view = { zoom: 12, center: [-104.98765, 39.74321] };
  assert.equal(writeView({ ...view, time: 'sunday', usual: 'sunday' }), '#12/39.74321/-104.98765');
  assert.equal(writeView({ ...view, time: 'weekday', usual: 'sunday' }), '#12/39.74321/-104.98765?time=weekday');
  assert.equal(timeAsked('#12/39.74321/-104.98765?time=weekday'), 'weekday');
  assert.equal(timeAsked('#12/39.74321/-104.98765'), null);
  assert.equal(withTime('#12/39.7/-105', 'weekday', 'sunday'), '#12/39.7/-105?time=weekday');
  assert.equal(withTime('#12/39.7/-105?time=weekday', 'sunday', 'sunday'), '#12/39.7/-105');
  assert.equal(withMode('#12/39.7/-105?time=weekday', 'live', 'sunday'), '#12/39.7/-105?mode=live&time=weekday');
  assert.equal(readView('#12/39.7/-105?time=weekday').time, 'weekday');
  assert.equal(withTime('#12/39.7/-105', 'sunday'), '#12/39.7/-105?time=sunday', 'an ordinary day is as before');
});
