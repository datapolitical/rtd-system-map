// The hourly check (DESIGN.md, "Zero maintenance", Rule 2). It asks RTD
// whether any source has changed since the live site's data was built, and
// whether a schedule the feed already carried has now taken effect. The
// basemap is the site's own (scripts/basemap.mjs), refreshed by hand, so a new
// tile build elsewhere changes nothing here. It rebuilds nothing: a change sends one phone alert, and we rebuild
// on our own machine with `npm run build:data`, check the result, and commit.
// The same change alerts once; a further change alerts again.
//
//   node refresh/watch.mjs            check, alert on something new
//   node refresh/watch.mjs --dry-run  check and print; no alert, nothing saved
//
// It runs from a systemd user timer (refresh/systemd/). The Pushover keys come
// from the environment (PUSHOVER_USER_KEY, PUSHOVER_APP_TOKEN); without them it
// only prints. Where it remembers what it sent: RTD_WATCH_STATE, or
// ~/.local/state/rtd-map-watch/sent.json.
import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { scheduleDue, whatChanged } from './check.mjs';
import { checkSite, markersFromIndexHtml, siteTransition } from './site-check.mjs';

const SITE = (process.env.RTD_SITE_URL ?? 'https://rtd-system-map.pages.dev').replace(/\/$/, '');
const PUBLIC_URL = (process.env.RTD_PUBLIC_URL ?? 'https://map.chrisfnicholson.com/').replace(/\/?$/, '/');
const STATE = process.env.RTD_WATCH_STATE ?? path.join(homedir(), '.local', 'state', 'rtd-map-watch', 'sent.json');
const dryRun = process.argv.includes('--dry-run');

const fresh = { headers: { 'cache-control': 'no-cache' }, signal: AbortSignal.timeout(60_000) };

async function getJson(url) {
  const res = await fetch(url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json = await res.json();
  if (json.error) throw new Error(json.error.message ?? 'ArcGIS error');
  return json;
}

async function sha256(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(300_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return createHash('sha256').update(Buffer.from(await res.arrayBuffer())).digest('hex');
}

async function alert(title, message) {
  const { PUSHOVER_USER_KEY: user, PUSHOVER_APP_TOKEN: token } = process.env;
  if (!user || !token) {
    console.log('no Pushover keys in the environment; not sent');
    return false;
  }
  const res = await fetch('https://api.pushover.net/1/messages.json', {
    method: 'POST',
    body: new URLSearchParams({ token, user, title, message, url: SITE, url_title: 'The live map' }),
    signal: AbortSignal.timeout(30_000),
  });
  console.log(`alert: ${res.status}`);
  return res.ok;
}

// The public address answers, and serves the map (issue #189): a DNS,
// certificate or deploy failure there is invisible to the data checks below.
// Markers come from the built index.html beside this script, so a changed
// page changes the check with no code edit. State lives in the same sent.json
// as the data-change alert, under `site`, and only advances once an alert is
// sent (or there is nothing to send), so a transition alerts exactly once.
async function saveState(patch) {
  const cur = JSON.parse(await readFile(STATE, 'utf8').catch(() => 'null'));
  await mkdir(path.dirname(STATE), { recursive: true });
  await writeFile(`${STATE}.next`, JSON.stringify({ ...(cur ?? {}), ...patch }, null, 2));
  await rename(`${STATE}.next`, STATE);
}

let markers = [];
try {
  markers = markersFromIndexHtml(await readFile(new URL('../public/index.html', import.meta.url), 'utf8'));
} catch {
  console.log('site: no built index.html beside watch.mjs; checking status only');
}
const site = await checkSite({ url: PUBLIC_URL, markers });
const prior = JSON.parse(await readFile(STATE, 'utf8').catch(() => 'null'));
const transition = siteTransition(prior?.site?.down, site.up);
if (!site.up) console.log(`site: DOWN at ${PUBLIC_URL} (${site.reason})`);
if (transition === 'down') {
  console.log(`site: alerting once that ${PUBLIC_URL} stopped answering`);
  if (!dryRun && (await alert('RTD map: public address is down', `${PUBLIC_URL} stopped answering: ${site.reason}.\nThe hourly check will alert once more when it recovers.`))) {
    await saveState({ site: { down: true, at: new Date().toISOString(), reason: site.reason } });
  }
} else if (transition === 'recovered') {
  console.log(`site: alerting once that ${PUBLIC_URL} is answering again`);
  if (!dryRun && (await alert('RTD map: public address recovered', `${PUBLIC_URL} is answering again and serves the map.`))) {
    await saveState({ site: { down: false, at: new Date().toISOString() } });
  }
} else if (site.up && prior?.site?.down === false && prior?.site) {
  // Already recorded up; nothing to persist.
} else if (site.up && !prior?.site && !dryRun) {
  // First sighting, answering: record up so a later recovery alerts once.
  await saveState({ site: { down: false, at: new Date().toISOString() } });
}

const res = await fetch(`${SITE}/data/meta.json`, fresh);
if (!res.ok) {
  console.log(`no meta.json on ${SITE} (${res.status}); nothing to compare`);
  process.exit(0);
}
const meta = await res.json();
const { changes, problems } = await whatChanged(meta, { getJson, sha256 });
const sourceChanges = [...changes];
for (const p of problems) console.log(p);

// A schedule RTD published early can take effect without the feed changing:
// read the live map's own calendar and report the day a service period that
// starts after this build has now begun. Best-effort: a failure here only
// skips this check, it never raises an alert on its own.
let schedule = null;
try {
  const index = await getJson(`${SITE}/data/departures/index.json`);
  schedule = scheduleDue(meta, index);
} catch (err) {
  console.log(`schedule: could not check (${err.message ?? err})`);
}
if (schedule) changes.push(schedule);

if (!changes.length) {
  console.log(`unchanged since ${meta.built}`);
  process.exit(0);
}

const key = createHash('sha256').update(changes.join('\n')).digest('hex');
const sent = JSON.parse(await readFile(STATE, 'utf8').catch(() => 'null'));
console.log(`changed since ${meta.built}:\n  ${changes.join('\n  ')}`);
if (dryRun) process.exit(0);
if (sent?.key === key) {
  console.log(`already alerted ${sent.at}`);
  process.exit(0);
}

const message = [`The map is out of date (built ${meta.built.slice(0, 10)}):`, ...changes.map((c) => `• ${c}`), '', 'Nothing was rebuilt. When ready: npm run build:data, check it, commit.'].join('\n');
const title = sourceChanges.length === 0 ? 'RTD map: a schedule takes effect' : schedule ? 'RTD map: new data and a schedule takes effect' : 'RTD map: new RTD data';
if (await alert(title, message)) {
  // Merge, not replace: the same file also holds the public-address state.
  await saveState({ key, at: new Date().toISOString(), built: meta.built, changes });
}
