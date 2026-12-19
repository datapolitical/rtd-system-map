// Alerts in panels (#13): which in-effect alerts belong on a stop's, a station's or a
// route's card, and how they are worded (public/js/panel/alerts.js). The map draws only
// the service-changing subset as marks; the panel shows every alert that names the place,
// because that is where "the rest" belong (DESIGN.md, "2. Live", "Alerts").
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { alertsForPlace, alertsForRoute, panelAlertsHtml, panelAlertsSaid } from '../public/js/panel/alerts.js';

const known = (r) => ['15', '9', 'E'].includes(r);
const aliases = { '101E': 'E' };
const opts = { aliases, known };
const alert = (over = {}) => ({ id: 'a1', routes: [], stops: [], trips: [], header: '', description: '', url: '', effect: null, ...over });

test('a stop card shows the alerts naming its stops, and the routes serving it', () => {
  const list = [
    alert({ id: 'stop', stops: ['100'], header: 'Stop closed' }),
    alert({ id: 'route', routes: ['15'], header: 'Delays on 15' }),
    alert({ id: 'other-stop', stops: ['200'], header: 'Elsewhere' }),
    alert({ id: 'other-route', routes: ['9'], header: 'On the 9' }),
    alert({ id: 'neither', header: 'Systemwide note' }),
  ];
  assert.deepEqual(alertsForPlace(list, { stops: ['100'], routes: ['15'] }, opts).map((a) => a.id), ['stop', 'route']);
  assert.deepEqual(alertsForPlace(list, { stops: [100] }, opts).map((a) => a.id), ['stop'], 'stop ids compare as strings');
  assert.deepEqual(alertsForPlace(list, {}, opts), [], 'about nothing, nothing shows');
});

test('a route card shows the alerts naming its route, under its realtime name', () => {
  const list = [
    alert({ id: 'rail', routes: ['101E'], header: 'E Line delays' }),
    alert({ id: 'alias-unknown', routes: ['999X'], header: 'Off the map' }),
    alert({ id: 'stop-only', stops: ['100'], header: 'A closed stop' }),
    alert({ id: 'trip', routes: ['E'], trips: ['t1'], header: 'One train' }),
  ];
  assert.deepEqual(alertsForRoute(list, 'E', opts).map((a) => a.id), ['rail', 'trip']);
  assert.deepEqual(alertsForRoute(list, '15', opts), []);
  assert.deepEqual(alertsForRoute({ list }, 'E', opts).map((a) => a.id), ['rail', 'trip'], 'a { list } state is taken too');
});

test('each alert shows once, in feed order', () => {
  const dup = alert({ id: 'x', stops: ['100'], routes: ['15'], header: 'Twice named' });
  const list = [dup, { ...dup }, alert({ id: 'y', stops: ['100'], header: 'Second' })];
  assert.deepEqual(alertsForPlace(list, { stops: ['100'], routes: ['15'] }, opts).map((a) => a.id), ['x', 'y']);
});

test('the HTML words the alerts and offers only an https link', () => {
  const html = panelAlertsHtml([
    alert({ header: 'Detour <b>here</b>', description: 'Buses use Pearl St.', url: 'https://www.rtd-denver.com/alerts/x' }),
    alert({ id: 'b', header: 'No link offered', url: 'http://example.test/x' }),
    alert({ id: 'c', header: 'Evil link', url: 'javascript:alert(1)' }),
  ]);
  assert.match(html, /<span class="head" role="heading" aria-level="3">Alerts<\/span><ul tabindex="0" aria-label="Service alerts"><li><b>Detour &lt;b&gt;here&lt;\/b&gt;<\/b><p>Buses use Pearl St\.<\/p><a class="link" href="https:\/\/www\.rtd-denver\.com\/alerts\/x"/);
  assert.match(html, /RTD alert<svg/);
  assert.equal((html.match(/<a /g) ?? []).length, 1, 'the http and javascript links are not offered');
  assert.equal(panelAlertsHtml([]), '');
  assert.equal(panelAlertsHtml(null), '');
  assert.equal(panelAlertsSaid([alert({ header: 'One' }), alert({ id: 'z', header: 'Two' })]), 'Alerts: One. Two');
  assert.equal(panelAlertsSaid([]), '');
});

// Chris, 2026-11-27: each panel is its own module that never reads sheet state, so the zoomable
// map uses it unchanged.
test('the alerts panel reads nothing of the sheets', () => {
  const code = readFileSync(new URL('../public/js/panel/alerts.js', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
  assert.doesNotMatch(code, /sheet|step/i);
  assert.doesNotMatch(code, /maplibre|document\.|window\.|\.getLayer/);
  for (const [, from] of code.matchAll(/from\s+['"]([^'"]+)['"]/g)) assert.ok(['../realtime.js', '../live-alerts.js'].includes(from), from);
});
