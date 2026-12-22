// The route panel (DESIGN.md, "Tap anything and it explains itself", "Route panel wording"):
// where a route goes, how often it runs through the week, its first and last trips, and RTD's
// timetable. Pure: it takes the route's entry in RTD's built directory (data/directory.json) and
// the windows the build measured in, and returns words and HTML. It knows nothing of the map
// that shows it, so the zoomable map uses it as it is (test/panel-route.test.mjs).

const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);

/** A clock time as riders say it: "04:22" -> "4:22am", "15:00" -> "3pm", "24:15" (after midnight) -> "12:15am". */
export function time(hhmm) {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(hhmm ?? ''));
  if (!m) return '';
  const h = Number(m[1]) % 24;
  const hour = h % 12 === 0 ? 12 : h % 12;
  return `${hour}${m[2] === '00' ? '' : `:${m[2]}`}${h < 12 ? 'am' : 'pm'}`;
}
/** A window as riders say it: ["09:00", "15:00"] -> "9am to 3pm"; ["06:00", "09:00"] -> "6 to 9am". */
export function span(window) {
  const [from, to] = (window ?? []).map(time);
  if (!from || !to) return '';
  return from.slice(-2) === to.slice(-2) ? `${from.slice(0, -2)} to ${to}` : `${from} to ${to}`;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** A 'YYYYMMDD' date as a rider reads it: "March 27, 2027". Empty when it is not a date. */
export function dateText(ymd) {
  const m = /^(\d{4})(\d{2})(\d{2})$/.exec(String(ymd ?? ''));
  if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) return '';
  return `${MONTHS[Number(m[2]) - 1]} ${Number(m[3])}, ${m[1]}`;
}

/** An end as a panel says it: "Olde Town Arvada Station" -> "Olde Town Arvada"; Union Station keeps its name. */
const end = (name) => (/union/i.test(name) ? String(name) : String(name).replace(/\s+Station$/i, ''));

// How often, from a headway in minutes and how many trips there are when there is no headway.
function often(minutes, trips, none) {
  if (minutes) return `Every ${minutes} min`;
  if (trips === 0) return none;
  if (trips === 1) return '1 trip';
  return 'A few trips';
}

/**
 * The headline and the hours it is for. The midday interval, when there is one, is what a rider
 * plans around, so it leads. Without one, the route is described by the periods it actually
 * runs in (rush hours, the evening), at the least frequent of them: a figure that holds in each
 * period, and never "A few trips a day" for a route that runs every 10 minutes at rush hour.
 * Only a route with no measurable interval anywhere falls back to its trip count or tier.
 */
function headline(r, midday) {
  if (r.tier === 'none' || r.tier === 'unknown') return { figure: 'No weekday service', when: '' };
  if (r.wk) return { figure: `Every ${r.wk} min`, when: `weekdays${midday ? `, ${midday}` : ''}` };
  const runs = [['am', 'in the morning peak'], ['pm', 'in the afternoon peak'], ['eve', 'in the evening']]
    .filter(([key]) => r[`wk_${key}`] != null)
    .map(([key, label]) => ({ label, headway: r[`wk_${key}`] }));
  if (runs.length) {
    const worst = runs.reduce((a, b) => (b.headway > a.headway ? b : a));
    const bothRushes = r.wk_am != null && r.wk_pm != null;
    const label = bothRushes ? 'at rush hours' : runs.map((x) => x.label).join(' and ');
    return { figure: `Every ${worst.headway} min ${label}`, when: '' };
  }
  if (r.wk_trips > 1) return { figure: `${r.wk_trips} trips a day`, when: '' };
  return { figure: r.tier === 'peak' ? 'Rush hours only' : 'A few trips a day', when: '' };
}

/**
 * What the panel says about a route. `r` is its directory entry; `windows` the build's measuring
 * windows (directory.json, `windows`: midday, am, pm, eve, each ["HH:MM", "HH:MM"]), any of which
 * may be missing in data built before a row existed: its row is then left out, never guessed.
 *
 * Returns `{ title, goes, headline: { figure, when }, rows: [{ label, value }], trips,
 * link: { href, text } | null, stale }`. Every row says the hours its figure is for.
 * `today` ('YYYYMMDD') and `through` (the timetable's last date, 'YYYYMMDD') say when the
 * schedule has ended: `stale` is then that last date, and the card says it may be out of date.
 */
export function routePanel(r, windows = {}, { today = null, through = null } = {}) {
  const rail = r.mode === 'rail';
  const stale = today && through && today > through ? through : null;
  const midday = span(windows.midday);
  // The headline is the interval a rider can rely on, never a span of service. The midday figure
  // comes first, with the time it is measured in beside it; with no midday interval the headline
  // comes from the periods the route mainly runs, at the least frequent of them, so it never
  // understates a route that runs often in a rush hour just because one midday trip makes its
  // midday interval unmeasurable (#1210, MetroRide: 73 trips, "A few trips a day").
  const { figure, when } = headline(r, midday);
  const one = new Set(String(r.wk_one ?? '').split(' ').filter(Boolean));
  const weekday = [['am', 'wk_am'], ['pm', 'wk_pm'], ['eve', 'wk_eve']]
    .filter(([name, key]) => windows[name] && (key in r || `${key}_trips` in r))
    .map(([name, key]) => ({
      label: `Weekdays, ${span(windows[name])}`,
      value: `${often(r[key], r[`${key}_trips`] ?? (r[key] ? 2 : 0), 'No trips')}${r[key] && one.has(name) ? ', one direction' : ''}`,
    }));
  // Saturday and Sunday are measured in the same hours as the headline, and say so where they give a frequency.
  // A day the data does not carry at all is left out, never shown as "No service".
  const weekend = [['Saturday', 'sa', 'sa_trips'], ['Sunday', 'su', 'su_trips']]
    .filter(([, key, trips]) => key in r || trips in r)
    .map(([day, key, trips]) => ({ label: r[key] && midday ? `${day}, ${midday}` : day, value: often(r[key], r[trips] ?? 0, 'No service') }));
  return {
    title: rail ? `${r.route} Line` : String(r.name || `Route ${r.route}`),
    goes: (r.goes ?? []).map((g) => end(g.name)).join(' – '),
    headline: { figure, when },
    rows: [...(r.wk_trips ? weekday : []), ...weekend],
    trips: r.wk_trips && r.wk_first && r.wk_last ? `First trip ${time(r.wk_first)}, last ${time(r.wk_last)} on weekdays` : '',
    operator: r.operator ? `${r.agency ?? 'Another agency'} service, operated by ${r.operator} — not RTD` : '',
    link: /^https?:\/\//.test(r.url ?? '') ? { href: r.url, text: r.urlText || 'Timetable on RTD’s site' } : null,
    stale,
  };
}

/** The notice for a card whose schedule has ended: the date the timetable runs to. */
export const outOfDateHtml = (stale) => (stale ? `<p class="out-of-date">The schedule may be out of date: this map’s timetable runs through ${esc(dateText(stale))}. Check RTD’s site for current times.</p>` : '');

/** The panel's rows as HTML, for the page to put under the route's name. */
export function routePanelHtml(p) {
  const rows = p.rows.map((row) => `<dt>${esc(row.label)}</dt><dd>${esc(row.value)}</dd>`).join('');
  return `<p class="headline"><strong>${esc(p.headline.figure)}</strong>${p.headline.when ? ` <span>${esc(p.headline.when)}</span>` : ''}</p>`
    + `<dl class="week">${rows}</dl>`
    + (p.operator ? `<p class="operator">${esc(p.operator)}</p>` : '')
    + (p.trips ? `<p class="trips">${esc(p.trips)}</p>` : '')
    + (p.link ? `<a class="link" href="${esc(p.link.href)}" target="_blank" rel="noopener">${esc(p.link.text)}<svg viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M8 4.5H4.5v11h11V12M11 4.5h4.5V9M15.5 4.5 9 11"/></svg><span class="sr"> (opens in a new tab)</span></a>` : '');
}

/** What a screen reader hears when the panel opens: the rows as sentences. */
export function routePanelSaid(p) {
  const rows = p.rows.map((row) => `${row.label}: ${row.value}`);
  return [[p.headline.figure, p.headline.when].filter(Boolean).join(' '), ...rows, p.trips, p.stale ? `The schedule may be out of date: this map’s timetable runs through ${dateText(p.stale)}. Check RTD’s site for current times` : null].filter(Boolean).join('. ');
}
