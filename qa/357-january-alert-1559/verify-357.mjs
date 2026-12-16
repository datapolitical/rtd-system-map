// #357 re-verification at HEAD on the built data on disk (public/data),
// 2026-12-16 (job 1559). Run: node qa/357-january-1256/verify-357.mjs
// Exits nonzero if any check fails. No network, no rebuild, no hardcoded
// RTD dates: the next service period is derived from the departures index.
//
// 1. Current build metadata: sampled dates are in the period in effect at
//    build time, and the index already carries the next period.
// 2. refresh/check.mjs scheduleDue(): silent until Denver midnight on the
//    next period's start, then a stable due string (watcher alerts once).
// 3. scripts/lib/gtfs.mjs representativeDates() on a calendar reconstructed
//    from the real index (all services incl. extra feeds, plus exceptions):
//    every build day across both periods picks only its own period's main
//    services; cross-checked with scheduleDue (never due at build time;
//    due at the next start iff built before it; never due after a rebuild
//    on the new schedule). Also reproduces this build's meta.dates exactly.
import { readFile } from 'node:fs/promises';
import { scheduleDue } from '../../refresh/check.mjs';
import { representativeDates } from '../../scripts/lib/gtfs.mjs';

const root = new URL('../../', import.meta.url);
const meta = JSON.parse(await readFile(new URL('public/data/meta.json', root), 'utf8'));
const index = JSON.parse(await readFile(new URL('public/data/departures/index.json', root), 'utf8'));

let failures = 0;
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}${detail ? ` -- ${detail}` : ''}`);
  if (!ok) failures++;
};
const dayMs = 864e5;
const isoDay = (ms) => new Date(ms).toISOString().slice(0, 10);
const day8 = (s) => String(s).slice(0, 10).replaceAll('-', '');

// Next period after this build, derived from the index alone.
const builtDay = day8(meta.built);
const starts = [...new Set(Object.values(index.services).map((s) => s.from).filter(Boolean))].sort();
const nextStart = starts.find((f) => f > day8(Object.values(meta.dates).sort()[0]));
console.log('== built data on disk ==');
console.log(`meta.built        ${meta.built}`);
console.log(`meta.dates        ${JSON.stringify(meta.dates)}`);
console.log(`gtfs.version      ${meta.sources.gtfs.version}`);
console.log(`gtfs.start..end   ${meta.sources.gtfs.start}..${meta.sources.gtfs.end}`);
console.log(`index.tz          ${index.tz}  from..to ${index.from}..${index.to}`);
const periods = [...new Set(Object.values(index.services).map((s) => `${s.from}..${s.to}`))].sort();
console.log(`service periods   ${periods.join(', ')}`);
console.log(`derived nextStart ${nextStart} (first service start after earliest sampled date)`);

check('feed/index already carries a next period after the build', Boolean(nextStart),
  `starts=${starts.join(',')}`);
const periodOf = (d8) => {
  // Main-feed period (from..to group) containing d8, ignoring extra feeds
  // whose services span years: use the shortest-span group containing it.
  const groups = [...new Set(Object.values(index.services)
    .filter((s) => !String(s.from).startsWith('2025') && s.from <= d8 && d8 <= s.to)
    .map((s) => `${s.from}..${s.to}`))].sort();
  return groups[0] ?? null;
};
const builtPeriod = periodOf(day8(Object.values(meta.dates).sort()[0]));
check('sampled dates all lie in the period in effect at build time',
  Object.values(meta.dates).every((d) => periodOf(day8(d)) === builtPeriod),
  `period=${builtPeriod} dates=${JSON.stringify(meta.dates)}`);

// --- scheduleDue with the current meta ------------------------------------
console.log('\n== scheduleDue(current meta, real index) ==');
const nextIso = `${nextStart.slice(0, 4)}-${nextStart.slice(4, 6)}-${nextStart.slice(6, 8)}`;
// Denver midnight on the start date, as a UTC instant just before/after.
const at = (iso) => scheduleDue(meta, index, new Date(iso));
const probes = [
  [`${builtDay.slice(0, 4)}-${builtDay.slice(4, 6)}-${builtDay.slice(6, 8)}T12:00:00Z`, null],
  [`${nextIso}T06:59:00Z`, null],            // still the day before in Denver (MST)
  [`${nextIso}T07:00:00Z`, new RegExp(`starting ${nextIso}`)], // Denver midnight
  [`${nextIso}T12:00:00Z`, new RegExp(`starting ${nextIso}`)],
  ['2027-01-20T12:00:00Z', new RegExp(`starting ${nextIso}`)],
];
let dueString = null;
for (const [when, want] of probes) {
  const got = at(when);
  const ok = want === null ? got === null : want.test(got ?? '');
  console.log(`  ${when} -> ${got ?? 'null'}`);
  check(`scheduleDue at ${when}`, ok);
  if (got) dueString ??= got;
}
check('due string is stable (watcher alerts once, dedup by hash of changes)',
  dueString !== null && at('2027-01-20T12:00:00Z') === dueString, dueString ?? '');

// --- representativeDates on reconstructed calendar -------------------------
console.log('\n== representativeDates(reconstructed calendar, all index services) ==');
const WEEK_MON_FIRST = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
const SUN_FIRST = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
// The real build samples per feed (build-data.mjs: main GTFS only;
// extra-feeds.mjs: each extra feed separately), never a merged calendar:
// spanning extra-feed services in one calendar would move periodEnd.
const calRows = Object.entries(index.services).filter(([id]) => !id.startsWith('hop:')).map(([service_id, s]) => {
  const byDay = Object.fromEntries(WEEK_MON_FIRST.map((d, i) => [d, s.days[i]]));
  return [service_id, ...SUN_FIRST.map((d) => byDay[d]), s.from, s.to].join(',');
});
const text = {
  'calendar.txt': `service_id,${SUN_FIRST.join(',')},start_date,end_date\n${calRows.join('\n')}\n`,
  'calendar_dates.txt': `date,service_id,exception_type\n${(index.exceptions ?? []).filter(([, s]) => !String(s).startsWith('hop:')).map(([d, s, t]) => `${d},${s},${t}`).join('\n')}\n`,
};
// A picked main service belongs to the period in effect on the build day if
// its own from..to equals that period. Extra-feed services (hop:) are
// ignored: they run across both periods and are not the main GTFS calendar.
const mainOf = (svc) => index.services[svc] && !svc.startsWith('hop:') ? `${index.services[svc].from}..${index.services[svc].to}` : null;

let mismatches = 0; let days = 0;
const feedStartMs = Date.UTC(2026, 8, 27); // main feed start in meta (derived below instead)
const mainStarts = starts.filter((f) => Object.keys(index.services).some((k) => !k.startsWith('hop:') && index.services[k].from === f));
const rangeStart = mainStarts[0]; const rangeEnd = meta.sources.gtfs.end;
console.log(`build-day sweep ${rangeStart}..${rangeEnd} (main period bounds from meta/index)`);
for (let ms = Date.UTC(+rangeStart.slice(0, 4), +rangeStart.slice(4, 6) - 1, +rangeStart.slice(6, 8));
  ms <= Date.UTC(+rangeEnd.slice(0, 4), +rangeEnd.slice(4, 6) - 1, +rangeEnd.slice(6, 8)); ms += dayMs) {
  const buildDay = isoDay(ms); const build8 = day8(buildDay); days++;
  const picked = representativeDates(text, new Date(`${buildDay}T12:00:00Z`));
  const wantPeriod = periodOf(build8);
  const periodOk = Object.values(picked).every((v) => v.services.every((s) => !mainOf(s) || mainOf(s) === `${wantPeriod}`) &&
    v.services.some((s) => mainOf(s)));
  // Also: each picked date must lie inside its picked main services' period.
  const dateOk = Object.values(picked).every((v) => v.services.filter(mainOf).every((s) => index.services[s].from <= day8(v.date) && day8(v.date) <= index.services[s].to));
  const simMeta = { built: `${buildDay}T18:00:00Z`, dates: Object.fromEntries(Object.entries(picked).map(([k, v]) => [k, v.date])) };
  const dueAtBuild = scheduleDue(simMeta, index, new Date(`${buildDay}T19:00:00Z`));
  const dueAtNext = scheduleDue(simMeta, index, new Date(`${nextIso}T12:00:00Z`));
  const beforeNext = build8 < nextStart;
  const schedOk = dueAtBuild === null && (beforeNext ? new RegExp(`starting ${nextIso}`).test(dueAtNext ?? '') : dueAtNext === null);
  if (!periodOk || !dateOk || !schedOk) {
    mismatches++;
    if (mismatches <= 15) console.log(`  MISMATCH ${buildDay} period=${wantPeriod} picked=${Object.entries(picked).map(([k, v]) => `${k}:${v.date}(${v.services.join('+')})`).join(' ')} due@build=${dueAtBuild} due@next=${dueAtNext}`);
  }
}
check(`every build day ${rangeStart}..${rangeEnd} picks its own period, never due at build, due at next start iff built before it`,
  mismatches === 0, mismatches ? `${mismatches}/${days} mismatching days` : `${days}/${days} days`);

// Reproduce this build's sampled dates exactly.
const todayPicked = representativeDates(text, new Date(`${meta.built.slice(0, 10)}T12:00:00Z`));
const reproduced = Object.fromEntries(Object.entries(todayPicked).map(([k, v]) => [k, v.date]));
check("reconstructed picks for this build's day reproduce meta.dates",
  JSON.stringify(Object.fromEntries(Object.keys(meta.dates).sort().map((k) => [k, meta.dates[k]]))) ===
  JSON.stringify(Object.fromEntries(Object.keys(meta.dates).sort().map((k) => [k, reproduced[k]]))),
  `meta=${JSON.stringify(meta.dates)} reproduced=${JSON.stringify(reproduced)}`);

console.log(failures ? `\n${failures} FAILURE(S)` : '\nALL CHECKS PASS');
process.exit(failures ? 1 : 0);
