// The times the map can show (#11; DESIGN.md, "Other times of the week", #233): weekday
// daytime is the map's one usual time; weekday evening, Saturday and Sunday are secondary
// and reader-picked in the Key, never the current time on their own. Pure words and the
// list itself: the hours come from the build's measured windows (directory.json, `windows`;
// meta.json's `window` for midday), never from here, so a build that measured different
// hours is still said truly. The clock wording matches panel/route.js's (`span`, `time`).

/** The map's times, usual one first. */
export const MAP_TIMES = ['weekday', 'evening', 'saturday', 'sunday'];

export const isMapTime = (t) => MAP_TIMES.includes(t);

/** A clock time as riders say it: "19:00" -> "7pm", "09:30" -> "9:30am" (panel/route.js). */
const clock = (hhmm) => {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(hhmm ?? ''));
  if (!m) return '';
  const h = Number(m[1]) % 24;
  const hour = h % 12 === 0 ? 12 : h % 12;
  return `${hour}${m[2] === '00' ? '' : `:${m[2]}`}${h < 12 ? 'am' : 'pm'}`;
};
/** A window as riders say it: ["09:00", "15:00"] -> "9am to 3pm" (panel/route.js). */
const span = (window) => {
  const [from, to] = (window ?? []).map(clock);
  if (!from || !to) return '';
  return from.slice(-2) === to.slice(-2) ? `${from.slice(0, -2)} to ${to}` : `${from} to ${to}`;
};

const NAMES = {
  weekday: ['Weekday daytime', 'Weekdays'],
  evening: ['Weekday evenings', 'Weekday evenings'],
  saturday: ['Saturday', 'Saturday'],
  sunday: ['Sunday', 'Sunday'],
};

/** The chooser's short name for a time ("Saturday"); the usual time says what it is. */
export const timeName = (t) => NAMES[isMapTime(t) ? t : 'weekday'][0];

/**
 * The time in words, with the hours the build measured it in where the build gave them
 * (`windows`: midday, eve): "Weekdays, 9am to 3pm", "Sunday, 9am to 3pm". Saturday and
 * Sunday are measured in the midday hours, as the panel's rows say. An unknown time is
 * the usual one.
 */
export function timeLabel(t, windows = {}, holiday = false) {
  let [short, day] = NAMES[isMapTime(t) ? t : 'weekday'];
  // A holiday Sunday says so ("Sunday · holiday, 9am to 3pm"), so a rider who sees Sunday
  // frequencies on a weekday date knows why.
  if (holiday && t === 'sunday') { short = `${short} · holiday`; day = `${day} · holiday`; }
  const hours = span(t === 'evening' ? windows.eve : windows.midday);
  return hours ? `${day}, ${hours}` : short;
}

/**
 * The time the map opens on when the reader has not picked one (the 2026-12-24 decision;
 * not the clock-driven switch #233 rejected): `'sunday'` for the whole of a Denver date on
 * which RTD runs Sunday service on a day that is not a Sunday (Dec 25, Jan 1), else
 * `'weekday'`. Read from the feed's own calendar, the departures index (`services`:
 * `{ id: { days: '0000001' for Sunday only } }`, `exceptions`: `[[date, service, 1 added |
 * 2 removed]]`, `tz`), never a list of dates here. No index, a date outside it: weekday.
 */
export function holidayTime(index, now = new Date()) {
  try {
    if (!index?.services || !Array.isArray(index.exceptions)) return 'weekday';
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: index.tz || 'America/Denver', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
    const get = (type) => parts.find((p) => p.type === type).value;
    const date = `${get('year')}${get('month')}${get('day')}`;
    if (date < index.from || date > index.to) return 'weekday';
    const dow = new Date(Date.UTC(Number(get('year')), Number(get('month')) - 1, Number(get('day')))).getUTCDay();
    if (dow === 0) return 'weekday'; // an ordinary Sunday is not a holiday; the default stays as it is
    const sundayOnly = (id) => index.services[id]?.days === '0000001';
    return index.exceptions.some(([day, service, type]) => day === date && type === 1 && sundayOnly(service)) ? 'sunday' : 'weekday';
  } catch { return 'weekday'; }
}
