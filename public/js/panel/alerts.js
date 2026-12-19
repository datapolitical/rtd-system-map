// Service alerts in a panel (#13, DESIGN.md "Tap anything and it explains itself": panels
// answer "is anything wrong?", and "The rest are in the panels" — the alerts the map does
// not draw still belong here). Pure: it takes the relay's in-effect alerts and the stops
// and routes a card is about, and returns the ones that apply and their HTML. It knows
// nothing of the map that shows it, so the zoomable map uses it as it is
// (test/panel-alerts.test.mjs).
//
// An alert applies to a card only where RTD names it: a stop it lists, or a route it lists
// (resolved through the same learned alias table the map's alert marks use). A trip- or
// stop-scoped alert on a route still names that route, so it shows on the route's card;
// a stop's card shows the alerts naming its stops and every route serving them. Nothing
// is inferred beyond what the feed names (Principle 1).

import { routeOf } from '../realtime.js';
import { safeHttps } from '../live-alerts.js';

const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);

/**
 * The in-effect alerts that name one of `stops` (ids) or one of `routes` (map routes).
 * `alerts` is the relay's list (a `{ list }` state is also taken). `aliases` is the build's
 * learned realtime-name table; `known(route)` says whether a route is on the map. Feed
 * order is kept, one entry per alert id (an alert without an id, by its words).
 */
export function alertsForPlace(alerts, { stops = [], routes = [] } = {}, { aliases = {}, known = () => false } = {}) {
  const stopSet = new Set([...stops].map(String));
  const routeSet = new Set([...routes].map(String));
  const seen = new Set();
  const out = [];
  for (const a of (Array.isArray(alerts) ? alerts : alerts?.list ?? [])) {
    if (!a) continue;
    const hitsStop = stopSet.size > 0 && (a.stops ?? []).some((s) => stopSet.has(String(s)));
    const hitsRoute = routeSet.size > 0 && (a.routes ?? []).some((raw) => {
      const route = routeOf(raw, aliases, known);
      return route !== null && routeSet.has(route);
    });
    if (!hitsStop && !hitsRoute) continue;
    const key = a.id || `${a.header ?? ''}|${a.description ?? ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(a);
  }
  return out;
}

/** The in-effect alerts naming one route: its card's alerts. */
export const alertsForRoute = (alerts, route, opts = {}) => alertsForPlace(alerts, { routes: [route] }, opts);

/** The alerts as HTML for a card, or '' when none apply. Only an https link is offered. */
export function panelAlertsHtml(list) {
  if (!list?.length) return '';
  const items = list.map((a) => {
    const link = safeHttps(a.url);
    return `<li><b>${esc(a.header || 'Service alert')}</b>`
      + (a.description ? `<p>${esc(a.description)}</p>` : '')
      + (link ? `<a class="link" href="${esc(link)}" target="_blank" rel="noopener">RTD alert<svg viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M8 4.5H4.5v11h11V12M11 4.5h4.5V9M15.5 4.5 9 11"/></svg><span class="sr"> (opens in a new tab)</span></a>` : '')
      + '</li>';
  }).join('');
  // The list scrolls when alerts are long; make it a named Tab stop so keyboard and screen
  // reader users can reach and scroll it (#974, scrollable-region-focusable).
  return `<div class="card-alerts"><span class="head" role="heading" aria-level="3">Alerts</span><ul tabindex="0" aria-label="Service alerts">${items}</ul></div>`;
}

/** What a screen reader hears: each alert's headline, under one word. */
export function panelAlertsSaid(list) {
  if (!list?.length) return '';
  return `Alerts: ${list.map((a) => a.header || 'Service alert').join('. ')}`;
}
