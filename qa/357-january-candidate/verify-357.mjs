// #357 verification against the built data on disk (public/data).
// Run: node qa/357-january-candidate/verify-357.mjs
// Exits nonzero if any check fails. No network, no rebuild.
//
// It checks three things on the real Dec 2026 build:
//  1. The build's own metadata: sampled dates are in December (the schedule
//     in effect at build time), and the feed/index already carries the next
//     period starting 2027-01-03.
//  2. refresh/check.mjs scheduleDue(): with this build's meta.json it stays
//     silent until Denver midnight on the next period's start date, then
//     reports that period as due (stable string, so watch.mjs alerts once).
//  3. scripts/lib/gtfs.mjs representativeDates(), driven by a calendar
//     reconstructed from the built departures index (service days Mon-Sun
//     per scripts/lib/departures.mjs WEEK, plus its holiday exceptions):
//     a build before the next period starts picks only old-period services
//     for every kind of day; a build on/after the start picks only
//     new-period services. Cross-checked against scheduleDue() for every
//     build day 2026-12-01..2027-01-31: due at the start date iff the
//     build was before it, never due at build time, never due after a
//     rebuild on the new schedule.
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

// --- 1. Current build metadata -------------------------------------------
console.log('== built data on disk ==');
console.log(`meta.built        ${meta.built}`);
console.log(`meta.dates        ${JSON.stringify(meta.dates)}`);
console.log(`gtfs.version      ${meta.sources.gtfs.version}`);
console.log(`gtfs.start..end   ${meta.sources.gtfs.start}..${meta.sources.gtfs.end}`);
console.log(`gtfs.sha256       ${meta.sources.gtfs.sha256.slice(0, 16)}... (${meta.sources.gtfs.bytes} bytes)`);
console.log(`index.tz          ${index.tz}`);
console.log(`index.from..to    ${index.from}..${index.to}`);
const periods = [...new Set(Object.values(index.services).map((s) => `${s.from}..${s.to}`))].sort();
console.log(`service periods   ${periods.join(', ')}`);
for (const [id, s] of Object.entries(index.services).sort()) console.log(`  ${id} ${s.from}..${s.to} days=${s.days}`);

check('sampled dates are all in the period in effect at build time (Dec 2026)',
  Object.values(meta.dates).every((d) => d >= '2026-12-01' && d <= '2026-12-31'),
  JSON.stringify(meta.dates));
check('feed/index already carries a period starting 2027-01-03',
  periods.some((p) => p.startsWith('20270103..')), periods.join(', '));
check('gtfs feed spans both periods', meta.sources.gtfs.start <= '20260927' && meta.sources.gtfs.end >= '20270327',
  `${meta.sources.gtfs.start}..${meta.sources.gtfs.end}`);

// --- 2. scheduleDue with the current meta ---------------------------------
console.log('\n== scheduleDue(current meta, real index) ==');
// Denver is MST (UTC-7) in January: 2027-01-03T07:00Z is Denver midnight.
const timeline = [
  ['2026-12-15T12:00:00Z', null],
  ['2027-01-02T12:00:00Z', null],
  ['2027-01-03T06:59:00Z', null],
  ['2027-01-03T07:00:00Z', /starting 2027-01-03/],
  ['2027-01-03T12:00:00Z', /starting 2027-01-03/],
  ['2027-01-10T12:00:00Z', /starting 2027-01-03/],
];
let dueString = null;
for (const [when, want] of timeline) {
  const got = scheduleDue(meta, index, new Date(when));
  const ok = want === null ? got === null : want.test(got ?? '');
  console.log(`  ${when} -> ${got ?? 'null'}`);
  check(`scheduleDue at ${when}`, ok);
  if (got) dueString ??= got;
}
check('due string is stable (watcher alerts once, dedup by hash of changes)',
  dueString !== null && scheduleDue(meta, index, new Date('2027-01-20T12:00:00Z')) === dueString, dueString ?? '');

// --- 3. representativeDates on the reconstructed real calendar ------------
console.log('\n== representativeDates(reconstructed calendar) ==');
const WEEK_MON_FIRST = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
const SUN_FIRST = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const calRows = Object.entries(index.services).map(([service_id, s]) => {
  const byDay = Object.fromEntries(WEEK_MON_FIRST.map((d, i) => [d, s.days[i]]));
  return [service_id, ...SUN_FIRST.map((d) => byDay[d]), s.from, s.to].join(',');
});
const calendarTxt = `service_id,${SUN_FIRST.join(',')},start_date,end_date\n${calRows.join('\n')}\n`;
const excRows = (index.exceptions ?? []).map(([date, service, type]) => `${date},${service},${type}`);
const calDatesTxt = `date,service_id,exception_type\n${excRows.join('\n')}\n`;
const text = { 'calendar.txt': calendarTxt, 'calendar_dates.txt': calDatesTxt };
const NEW_START = '20270103';
const isNew = (svc) => /_3883$/.test(svc);

const dayMs = 864e5;
const fmt = (ms) => new Date(ms).toISOString().slice(0, 10);
let crossFailures = 0;
console.log('build day -> picked dates/services; due@build, due@Jan3DenverMidnight');
for (let ms = Date.UTC(2026, 11, 1); ms <= Date.UTC(2027, 0, 31); ms += dayMs) {
  const buildDay = fmt(ms);
  const picked = representativeDates(text, new Date(`${buildDay}T12:00:00Z`));
  const pickedText = Object.entries(picked).map(([k, v]) => `${k}:${v.date}(${v.services.join('+')})`).join(' ');
  const expectNew = buildDay >= '2027-01-03';
  const periodOk = Object.values(picked).every((v) => v.services.every((s) => isNew(s) === expectNew));
  const simMeta = { built: `${buildDay}T18:00:00Z`, dates: Object.fromEntries(Object.entries(picked).map(([k, v]) => [k, v.date])) };
  const dueAtBuild = scheduleDue(simMeta, index, new Date(`${buildDay}T19:00:00Z`));
  const dueJan3 = scheduleDue(simMeta, index, new Date('2027-01-03T07:00:00Z'));
  const dueJan20 = scheduleDue(simMeta, index, new Date('2027-01-20T12:00:00Z'));
  const schedOk = dueAtBuild === null && (expectNew ? dueJan3 === null && dueJan20 === null : /2027-01-03/.test(dueJan3 ?? '') && dueJan20 === dueJan3);
  if (!periodOk || !schedOk) crossFailures++;
  if (['2026-12-14', '2026-12-27', '2026-12-30', '2027-01-01', '2027-01-02', '2027-01-03', '2027-01-04', '2027-01-10'].includes(buildDay) || !periodOk || !schedOk) {
    console.log(`  ${buildDay} ${pickedText} | due@build=${dueAtBuild ?? 'null'} due@Jan3=${dueJan3 ?? 'null'} ${periodOk && schedOk ? '' : '<<< MISMATCH'}`);
  }
}
check('every build day 2026-12-01..2027-01-31 picks services from its own period', crossFailures === 0,
  crossFailures ? `${crossFailures} mismatching days (see lines above)` : '62/62 days');
check('a rebuilt-on-January meta is never due again (spot: build 2027-01-04)',
  scheduleDue({ built: '2027-01-04T18:00:00Z', dates: { weekday: '2027-01-04', saturday: '2027-01-09', sunday: '2027-01-03' } }, index, new Date('2027-01-20T12:00:00Z')) === null);

console.log(failures ? `\n${failures} FAILURE(S)` : '\nALL CHECKS PASS');
process.exit(failures ? 1 : 0);
