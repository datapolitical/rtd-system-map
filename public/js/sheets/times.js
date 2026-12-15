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
export function timeLabel(t, windows = {}) {
  const [short, day] = NAMES[isMapTime(t) ? t : 'weekday'];
  const hours = span(t === 'evening' ? windows.eve : windows.midday);
  return hours ? `${day}, ${hours}` : short;
}
