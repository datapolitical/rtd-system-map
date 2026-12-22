// The route line's words (public/js/often.js): how often a route comes, never
// understated when it runs often in one period but has no measurable midday
// interval (#1210, MetroRide). The Spanish wording is checked too.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { freq } from '../public/js/often.js';
import { translateString } from '../public/js/lang.js';

// MetroRide: 73 weekday trips, every 10 minutes at both rush hours, one midday
// trip, so no midday interval and the tier "infrequent".
const metroRide = { route: 'MetroRide', tier: 'infrequent', wk: null, wk_am: 10, wk_pm: 10, wk_eve_trips: 0, wk_trips: 73 };

test('the route line names the period it runs in, at its least frequent figure, instead of "A few trips a day"', () => {
  assert.equal(freq(metroRide), 'Every 10 min at rush hours');
  assert.equal(freq({ ...metroRide, wk_pm: null, wk_am: 12 }), 'Every 12 min in the morning peak');
  assert.equal(freq({ ...metroRide, wk_am: 10, wk_pm: 35 }), 'Every 35 min at rush hours');
  assert.equal(freq({ ...metroRide, wk_am: null, wk_pm: null, wk_eve: 20 }), 'Every 20 min in the evening');
});

test('the midday interval still leads, and a route with none anywhere gives its trip count', () => {
  assert.equal(freq({ tier: 'frequent', wk: 15 }), 'Every 15 min');
  assert.equal(freq({ ...metroRide, wk_am: null, wk_pm: null, wk_trips: 5 }), '5 trips a day');
  assert.equal(freq({ tier: 'none', wk_trips: 0 }), 'No weekday service');
});

test('the new words are in Spanish too', () => {
  assert.equal(translateString('es', 'Every 10 min at rush hours'), 'Cada 10 min en horas pico');
  assert.equal(translateString('es', 'Every 12 min in the morning peak'), 'Cada 12 min en hora pico de la mañana');
  assert.equal(translateString('es', '5 trips a day'), '5 viajes al día');
});
