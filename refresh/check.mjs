// Has RTD changed anything since the live site was built? (DESIGN.md, "Zero
// maintenance", Rule 2.) The live site's meta.json records the version of
// every source its build used; this asks RTD for each one's current version
// and reports what differs. Pure: the fetching is passed in, so it runs in
// the hourly check (watch.mjs) and in tests alike.

const itemUrl = (portal, id) => `${portal.replace(/\/$/, '')}/sharing/rest/content/items/${id}?f=json`;

/**
 * `meta` is the live site's meta.json. `getJson(url)` fetches JSON and
 * `sha256(url)` downloads a file and returns its SHA-256 hex. Returns the
 * reasons to rebuild, in plain words, empty if nothing changed. A source that
 * can't be read counts as unchanged: a rebuild would fail on it too.
 */
export async function whatChanged(meta, { getJson, sha256, portal = 'https://www.arcgis.com' }) {
  const reasons = [];
  const quietly = async (what, check) => {
    try {
      const reason = await check();
      if (reason) reasons.push(`${what}: ${reason}`);
    } catch (err) {
      reasons.push(`${what}: could not check (${err.message ?? err})`);
    }
  };
  const { experience, webmap, layers, gtfs } = meta.sources;
  await Promise.all([
    quietly('experience', async () => {
      const now = await getJson(itemUrl(portal, experience.id));
      return now.modified !== experience.modified ? `modified ${when(experience.modified)} -> ${when(now.modified)}` : null;
    }),
    quietly('web map', async () => {
      const now = await getJson(itemUrl(portal, webmap.id));
      return now.modified !== webmap.modified ? `modified ${when(webmap.modified)} -> ${when(now.modified)}` : null;
    }),
    ...Object.entries(layers).map(([role, layer]) =>
      quietly(`${role} layer`, async () => {
        const now = await getJson(`${layer.url}?f=json`);
        const edited = now.editingInfo?.lastEditDate ?? null;
        return edited !== layer.lastEditDate ? `edited ${when(layer.lastEditDate)} -> ${when(edited)}` : null;
      }),
    ),
    quietly('GTFS', async () => {
      const hash = await sha256(gtfs.url);
      return hash !== gtfs.sha256 ? `new file (${hash.slice(0, 12)}…, was ${gtfs.sha256.slice(0, 12)}…)` : null;
    }),
  ]);
  // Reading problems alone are not a reason to rebuild.
  const changes = reasons.filter((r) => !r.includes('could not check'));
  return { changes, problems: reasons.filter((r) => r.includes('could not check')) };
}

const when = (ms) => (ms ? new Date(ms).toISOString().slice(0, 16).replace('T', ' ') : 'none');

// A day as YYYYMMDD from an ISO date/time string, a YYYY-MM-DD string, a
// YYYYMMDD string, or a Date; '' for nothing.
const day8 = (d) => {
  if (!d) return '';
  const s = d instanceof Date ? d.toISOString() : String(d);
  return s.slice(0, 10).replaceAll('-', '');
};
const iso = (s) => `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;

/**
 * Whether a service period the live build's feed already carried has now
 * taken effect. RTD publishes its next schedule weeks early, and the build
 * samples the schedule in effect at build time (scripts/lib/gtfs.mjs), so a
 * feed can carry a period that starts after the build's sampled day; on that
 * start date the live map is out of date even though the feed bytes are
 * unchanged. `meta` is the live site's meta.json and `index` its departures
 * index (`/data/departures/index.json`), which holds every service's start and
 * end date from the feed's own calendar. `now` is the current date (passed in
 * so tests control it). Returns a reason to rebuild, or null. Nothing about
 * the change date is hardcoded: the dates come from the feed.
 */
// Today's YYYYMMDD in the feed's own timezone (the departures index carries
// it): a period starting Jan 3 takes effect at Denver midnight, not UTC
// midnight seven hours earlier.
function dayInTz(d, tz) {
  if (!tz) return day8(d);
  try {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(d);
    const get = (t) => parts.find((x) => x.type === t)?.value;
    return `${get('year')}${get('month')}${get('day')}`;
  } catch { return day8(d); }
}

export function scheduleDue(meta, index, now = new Date()) {
  const built = Object.values(meta.dates ?? {}).map(day8).filter(Boolean).sort()[0] ?? day8(meta.built);
  if (!built) return null;
  const today = dayInTz(now, index?.tz);
  const starts = [...new Set(Object.values(index?.services ?? {}).map((s) => s?.from).filter(Boolean))].sort();
  // The latest start that has taken effect: the merged index can carry two
  // starts after the build (an extra feed's, then the main period's), and
  // reporting only the first would keep returning it after the second took
  // effect, so the watcher's dedup would never alert for the second. The
  // string stays stable between starts, so each taking effect alerts once.
  const due = starts.filter((from) => from > built && from <= today).at(-1);
  if (!due) return null;
  return `a service period starting ${iso(due)} is now in effect (map built ${iso(built)})`;
}
