// #437 readiness verification against the built data on disk (public/data).
// Run: node qa/437-january-ready/verify-437.mjs
// Exits nonzero if any check fails. No network, no rebuild.
//
// Adapted from qa/357-january-candidate/verify-357.mjs for the current build,
// whose departures index also carries the Boulder HOP feed's services
// (prefixed `hop:`, calendar 2025..2027). The production build picks RTD's
// representative days from RTD's feed alone and the HOP's from its own, so
// the reconstruction below uses RTD services only; scheduleDue is still
// checked against the full index the watcher actually reads.
//
// Checks:
//  1. Build metadata: sampled dates are in the December period, the feed and
//     index already carry the period starting 2027-01-03.
//  2. refresh/check.mjs scheduleDue() with the current meta: silent until
//     Denver midnight on 2027-01-03, then due with a stable string.
//  3. scripts/lib/gtfs.mjs representativeDates() on RTD's calendar
//     reconstructed from the departures index: every build day
//     2026-12-01..2027-01-31 picks only its own period's RTD services, and
//     scheduleDue agrees (due at the start date iff built before it, never
//     due again after a rebuild on the new schedule).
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
console.log(`index.tz          ${index.tz}`);
const rtdServices = Object.fromEntries(Object.entries(index.services).filter(([id]) => !id.includes(':')));
const periods = [...new Set(Object.values(rtdServices).map((s) => `${s.from}..${s.to}`))].sort();
console.log(`RTD service periods ${periods.join(', ')}`);
for (const [id, s] of Object.entries(rtdServices).sort()) console.log(`  ${id} ${s.from}..${s.to} days=${s.days}`);
console.log(`extra-feed services in index: ${Object.keys(index.services).length - Object.keys(rtdServices).length} (hop:..., excluded from the RTD reconstruction)`);

check('sampled dates are all in the period in effect at build time (Dec 2026)',
  Object.values(meta.dates).every((d) => d >= '2026-12-01' && d <= '2026-12-31'),
  JSON.stringify(meta.dates));
check('index already carries an RTD period starting 2027-01-03',
  periods.some((p) => p.startsWith('20270103..')), periods.join(', '));
check('gtfs feed spans both periods', meta.sources.gtfs.start <= '20260927' && meta.sources.gtfs.end >= '20270327',
  `${meta.sources.gtfs.start}..${meta.sources.gtfs.end}`);

// --- 2. scheduleDue with the current meta (full index, as watch.mjs reads) -
console.log('\n== scheduleDue(current meta, full index) ==');
// Denver is MST (UTC-7) in January: 2027-01-03T07:00Z is Denver midnight.
const timeline = [
  ['2026-12-15T12:00:00Z', null],
  ['2026-12-31T12:00:00Z', null],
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

// --- 3. representativeDates on RTD's reconstructed calendar ---------------
console.log('\n== representativeDates(reconstructed RTD calendar) ==');
const WEEK_MON_FIRST = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
const SUN_FIRST = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const calRows = Object.entries(rtdServices).map(([service_id, s]) => {
  const byDay = Object.fromEntries(WEEK_MON_FIRST.map((d, i) => [d, s.days[i]]));
  return [service_id, ...SUN_FIRST.map((d) => byDay[d]), s.from, s.to].join(',');
});
const calendarTxt = `service_id,${SUN_FIRST.join(',')},start_date,end_date\n${calRows.join('\n')}\n`;
const excRows = (index.exceptions ?? []).filter(([, svc]) => !String(svc).includes(':')).map(([date, service, type]) => `${date},${service},${type}`);
const calDatesTxt = `date,service_id,exception_type\n${excRows.join('\n')}\n`;
const text = { 'calendar.txt': calendarTxt, 'calendar_dates.txt': calDatesTxt };
// The January period's services are the ones starting 2027-01-03 (derived
// from the index periods above, not their names).
const newServices = new Set(Object.entries(rtdServices).filter(([, s]) => s.from === '20270103').map(([id]) => id));
const isNew = (svc) => newServices.has(svc);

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
  if (['2026-12-15', '2026-12-27', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03', '2027-01-04', '2027-01-10'].includes(buildDay) || !periodOk || !schedOk) {
    console.log(`  ${buildDay} ${pickedText} | due@build=${dueAtBuild ?? 'null'} due@Jan3=${dueJan3 ?? 'null'} ${periodOk && schedOk ? '' : '<<< MISMATCH'}`);
  }
}
check('every build day 2026-12-01..2027-01-31 picks services from its own period', crossFailures === 0,
  crossFailures ? `${crossFailures} mismatching days (see lines above)` : '62/62 days');
check('a rebuilt-on-January meta is never due again (spot: build 2027-01-04)',
  scheduleDue({ built: '2027-01-04T18:00:00Z', dates: { weekday: '2027-01-04', saturday: '2027-01-09', sunday: '2027-01-03' } }, index, new Date('2027-01-20T12:00:00Z')) === null);

// The real build's own sampled dates must be reproducible from its calendar.
const reproduced = representativeDates(text, new Date(`${meta.dates.weekday}T12:00:00Z`));
check('simulated build on the real sampled weekday reproduces meta.dates services period',
  Object.values(reproduced).every((v) => v.services.every((s) => !isNew(s))),
  Object.entries(reproduced).map(([k, v]) => `${k}:${v.date}`).join(' '));

console.log(failures ? `\n${failures} FAILURE(S)` : '\nALL CHECKS PASS');
process.exit(failures ? 1 : 0);
