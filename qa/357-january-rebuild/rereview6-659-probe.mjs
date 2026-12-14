import { representativeDates } from '../../scripts/lib/gtfs.mjs';

const HEAD = 'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date';
const cal = (...rows) => [HEAD, ...rows].join('\n');
const text = (calendar, dates = '') => ({
  'calendar.txt': calendar,
  'calendar_dates.txt': dates ? `service_id,date,exception_type\n${dates}` : 'service_id,date,exception_type',
});
let tier = 'EXACT';
const failsByTier = {};
function run(label, t, build, expect = {}) {
  let d;
  try {
    d = representativeDates(t, new Date(`${build}T12:00:00Z`));
  } catch (e) {
    console.log(`FAIL-THROW [${tier}] ${label} build=${build} => THROWS ${e.message} (expect ${JSON.stringify(expect)})`);
    failsByTier[tier] = (failsByTier[tier] ?? 0) + 1;
    return null;
  }
  const line = `${label} build=${build} => weekday=${d.weekday.date}[${d.weekday.services}] saturday=${d.saturday.date}[${d.saturday.services}] sunday=${d.sunday.date}[${d.sunday.services}]`;
  let bad = '';
  for (const [k, v] of Object.entries(expect)) {
    if (Array.isArray(v)) {
      if (d[k].date !== v[0] || d[k].services.join(',') !== v[1]) bad += ` ${k}!=[${v[0]}|${v[1]}]`;
    } else {
      if (v.maxDate && d[k].date > v.maxDate) bad += ` ${k}.date>${v.maxDate}`;
      if (v.minDate && d[k].date < v.minDate) bad += ` ${k}.date<${v.minDate}`;
      if (v.services && d[k].services.join(',') !== v.services) bad += ` ${k}.svc!=${v.services}`;
      if (v.notContains && d[k].services.includes(v.notContains)) bad += ` ${k}.svc contains ${v.notContains}`;
      if (v.contains && !d[k].services.includes(v.contains)) bad += ` ${k}.svc lacks ${v.contains}`;
    }
  }
  if (bad) { console.log(`FAIL [${tier}] ${line} ::${bad}`); failsByTier[tier] = (failsByTier[tier] ?? 0) + 1; }
  else console.log(`ok   [${tier}] ${line}`);
  return d;
}
const NEXT = [
  'NEXT_WK,1,1,1,1,1,0,0,20270103,20270327',
  'NEXT_SA,0,0,0,0,0,1,0,20270103,20270327',
  'NEXT_SU,0,0,0,0,0,0,1,20270103,20270327',
];
const NO_NEXT_SU = { maxDate: '2027-01-02', notContains: 'NEXT_SU' };

// ---------- EXACT: probe2 calendars verbatim (rereview5-659-probe2.mjs) ----------
tier = 'EXACT';
const e3 = text(cal(
  'SA_CARRY,0,0,0,0,0,1,0,20260927,20270102',
  'WK,1,1,1,1,1,0,0,20261213,20270102',
  'SU_LONG,0,0,0,0,0,0,1,20261213,20270327', ...NEXT));
for (const b of ['2026-12-13','2026-12-14','2026-12-20','2026-12-21','2026-12-27','2026-12-28','2026-12-30'])
  run('E3-with-cohort-modal-tie', e3, b, { sunday: { ...NO_NEXT_SU, services: 'SU_LONG' } });

const e1 = text(cal(
  'WK,1,1,1,1,1,0,0,20261213,20261218',
  'SA,0,0,0,0,0,1,0,20261213,20261219',
  'SU,0,0,0,0,0,0,1,20261213,20270102',
  'SU_LONG,0,0,0,0,0,0,1,20261220,20270327', ...NEXT));
// builds 12-20..12-28 are the rereview5-flagged E1 builds; 12-14/12-19 were in period at 1963bffc
run('E1-diminished+SU_LONG', e1, '2026-12-14', { sunday: ['2026-12-20', 'SU,SU_LONG'], saturday: ['2026-12-19', 'SA'], weekday: ['2026-12-14', 'WK'] });
run('E1-diminished+SU_LONG', e1, '2026-12-19', { sunday: ['2026-12-20', 'SU,SU_LONG'], saturday: ['2026-12-19', 'SA'], weekday: ['2026-12-18', 'WK'] });
for (const b of ['2026-12-20','2026-12-21','2026-12-27','2026-12-28'])
  run('E1-diminished+SU_LONG', e1, b, { sunday: { ...NO_NEXT_SU, services: 'SU,SU_LONG' }, saturday: ['2026-12-19', 'SA'], weekday: ['2026-12-18', 'WK'] });

const r3t = text(cal(
  'WK_CARRY,1,1,1,1,1,0,0,20260927,20270102',
  'SA,0,0,0,0,0,1,0,20261213,20261219',
  'SU,0,0,0,0,0,0,1,20261213,20270102',
  'EXTRA_WK,1,1,1,1,1,0,0,20261220,20261227', ...NEXT));
for (const b of ['2026-12-20','2026-12-21','2026-12-22'])
  run('R3T-tie-extra', r3t, b, { weekday: ['2026-12-28', 'WK_CARRY'] });
run('R3T-tie-extra', r3t, '2026-12-14', { weekday: ['2026-12-14', 'WK_CARRY'] });

// ---------- STD: standard disjoint periods (real-feed shape: 5 services/period) ----------
tier = 'STD';
const std = text(cal(
  'FR,0,0,0,0,1,0,0,20260927,20270102',
  'MT,1,1,1,1,0,0,0,20260927,20270102',
  'SA,0,0,0,0,0,1,0,20260927,20270102',
  'SU,0,0,0,0,0,0,1,20260927,20270102',
  'WK,1,1,1,1,1,0,0,20260927,20270102',
  'FR_3883,0,0,0,0,1,0,0,20270103,20270327',
  'MT_3883,1,1,1,1,0,0,0,20270103,20270327',
  'SA_3883,0,0,0,0,0,1,0,20270103,20270327',
  'SU_3883,0,0,0,0,0,0,1,20270103,20270327',
  'WK_3883,1,1,1,1,1,0,0,20270103,20270327'));
for (const b of ['2026-12-14','2026-12-28','2026-12-30','2027-01-02'])
  run('STD-disjoint-Dec', std, b, { weekday: { maxDate: '2027-01-02', notContains: 'WK_3883' }, saturday: { maxDate: '2027-01-02', notContains: 'SA_3883' }, sunday: { maxDate: '2027-01-02', notContains: 'SU_3883' } });
for (const b of ['2027-01-03','2027-01-04'])
  run('STD-disjoint-Jan', std, b, { weekday: { minDate: '2027-01-03', contains: 'WK_3883' }, saturday: { minDate: '2027-01-03', contains: 'SA_3883' }, sunday: { minDate: '2027-01-03', contains: 'SU_3883' } });

// ---------- TIER1: plausible staggered variants (Jan02 strict majority, or Jan02-vs-Mar27 tie) ----------
tier = 'TIER1';
// E1 with only WK missing (SA to Jan02): Jan02 modal 2-1 at Dec14 and Dec21
run('V-E1-onlyWKmiss', text(cal(
  'WK,1,1,1,1,1,0,0,20261213,20261218',
  'SA,0,0,0,0,0,1,0,20261213,20270102',
  'SU,0,0,0,0,0,0,1,20261213,20270102',
  'SU_LONG,0,0,0,0,0,0,1,20261220,20270327', ...NEXT)), '2026-12-14',
  { sunday: ['2026-12-20', 'SU,SU_LONG'], weekday: { services: 'WK' } });
run('V-E1-onlyWKmiss', text(cal(
  'WK,1,1,1,1,1,0,0,20261213,20261218',
  'SA,0,0,0,0,0,1,0,20261213,20270102',
  'SU,0,0,0,0,0,0,1,20261213,20270102',
  'SU_LONG,0,0,0,0,0,0,1,20261220,20270327', ...NEXT)), '2026-12-21',
  { sunday: { ...NO_NEXT_SU, services: 'SU,SU_LONG' }, weekday: ['2026-12-18', 'WK'] });
// E1 with only SA missing (WK to Jan02)
run('V-E1-onlySAmiss', text(cal(
  'WK,1,1,1,1,1,0,0,20261213,20270102',
  'SA,0,0,0,0,0,1,0,20261213,20261219',
  'SU,0,0,0,0,0,0,1,20261213,20270102',
  'SU_LONG,0,0,0,0,0,0,1,20261220,20270327', ...NEXT)), '2026-12-21',
  { sunday: { ...NO_NEXT_SU, services: 'SU,SU_LONG' }, saturday: ['2026-12-19', 'SA'] });
// E3 with SA carryover ended (SA missing at Dec21 build): in-effect WK Jan02 + SU_LONG Mar27 tie -> earliest Jan02
const e3missSA = text(cal(
  'SA_CARRY,0,0,0,0,0,1,0,20260927,20261219',
  'WK,1,1,1,1,1,0,0,20261213,20270102',
  'SU_LONG,0,0,0,0,0,0,1,20261213,20270327', ...NEXT));
for (const b of ['2026-12-14','2026-12-21','2026-12-28'])
  run('V-E3-SAmissing', e3missSA, b, { sunday: { ...NO_NEXT_SU, services: 'SU_LONG' } });
// spanning Sunday starts Sep27/Dec06/Dec13/Dec20/Dec27/Dec28, intact cohort Dec13-Jan02 (probe1 R4 matrix)
const base3 = [
  'WK,1,1,1,1,1,0,0,20261213,20270102',
  'SA,0,0,0,0,0,1,0,20261213,20270102',
  'SU,0,0,0,0,0,0,1,20261213,20270102', ...NEXT];
for (const start of ['20260927','20261206','20261213','20261220','20261227','20261228']) {
  const t = text(cal(...base3, `SU_LONG,0,0,0,0,0,0,1,${start},20270327`));
  for (const b of ['2026-12-14','2026-12-21','2026-12-28'])
    run(`V-R4-SU_LONG(start${start})`, t, b, { sunday: NO_NEXT_SU });
}
// R3T with only SU missing (WK_CARRY+SA Jan02 modal 2-1 vs EXTRA Dec27)
run('V-R3T-onlySUmiss', text(cal(
  'WK_CARRY,1,1,1,1,1,0,0,20260927,20270102',
  'SA,0,0,0,0,0,1,0,20261213,20270102',
  'SU,0,0,0,0,0,0,1,20261213,20261220',
  'EXTRA_WK,1,1,1,1,1,0,0,20261220,20261227', ...NEXT)), '2026-12-21',
  { weekday: ['2026-12-28', 'WK_CARRY'] });
// R3T extra starting Dec14 / Dec23 (SA missing, SU+WK_CARRY Jan02 modal 2-1)
for (const start of ['20261214','20261223']) {
  const t = text(cal(
    'WK_CARRY,1,1,1,1,1,0,0,20260927,20270102',
    'SA,0,0,0,0,0,1,0,20261213,20261219',
    'SU,0,0,0,0,0,0,1,20261213,20270102',
    `EXTRA_WK,1,1,1,1,1,0,0,${start},20261227`, ...NEXT));
  for (const b of ['2026-12-21','2026-12-22'])
    run(`V-R3T-extraStart${start}`, t, b, { weekday: { maxDate: '2027-01-02', services: 'WK_CARRY' } });
}
// sole late spanning Saturday / weekday with the other kind missing (Jan02 modal 2-1 at Dec21)
run('V-SA_LONG+WK/SU-Jan02', text(cal(
  'WK,1,1,1,1,1,0,0,20261213,20270102',
  'SA,0,0,0,0,0,1,0,20261213,20261219',
  'SU,0,0,0,0,0,0,1,20261213,20270102',
  'SA_LONG,0,0,0,0,0,1,0,20261220,20270327', ...NEXT)), '2026-12-21',
  { saturday: { maxDate: '2027-01-02', notContains: 'NEXT_SA', contains: 'SA_LONG' } });
run('V-WK_LONG+SA/SU(diminishedSA)', text(cal(
  'WK,1,1,1,1,1,0,0,20261213,20270102',
  'SA,0,0,0,0,0,1,0,20261213,20261219',
  'SU,0,0,0,0,0,0,1,20261213,20270102',
  'WK_LONG,1,1,1,1,1,0,0,20261220,20270327', ...NEXT)), '2026-12-21',
  { weekday: { maxDate: '2027-01-02', notContains: 'NEXT_WK', contains: 'WK_LONG' } });

// ---------- TIER2: diminished-tie / majority-spanning variants (correct-period expectation asserted) ----------
tier = 'TIER2';
// A: R3T with BOTH other kinds missing at build: in-effect WK_CARRY Jan02 vs EXTRA_WK Dec27 tie 1-1 -> earliest Dec27
const aR3T = text(cal(
  'WK_CARRY,1,1,1,1,1,0,0,20260927,20270102',
  'SA,0,0,0,0,0,1,0,20261213,20261219',
  'SU,0,0,0,0,0,0,1,20261213,20261220',
  'EXTRA_WK,1,1,1,1,1,0,0,20261220,20261227', ...NEXT));
for (const b of ['2026-12-21','2026-12-22'])
  run('T2-A-R3T-bothSA+SUmiss', aR3T, b, { weekday: { maxDate: '2027-01-02', services: 'WK_CARRY' } });
// A2: two late extras tie Jan02 2-2 (probe1 E5): earliest Dec27 truncates both kinds
run('T2-A2-two-extras-tie2-2', text(cal(
  'WK,1,1,1,1,1,0,0,20261213,20270102',
  'SA,0,0,0,0,0,1,0,20261213,20270102',
  'SU,0,0,0,0,0,0,1,20261213,20261220',
  'EXTRA_WK,1,1,1,1,1,0,0,20261220,20261227',
  'EXTRA_SA,0,0,0,0,0,1,0,20261220,20261227', ...NEXT)), '2026-12-21',
  { weekday: { maxDate: '2027-01-02', services: 'WK' }, saturday: { maxDate: '2027-01-02', services: 'SA' } });
// B: BEFORE-diminished-old-group2 (probe2 verbatim): WK_OLD+SU_CARRY Mar27 modal 2-1 over SU_NEW Jan02 at Dec21
const before = text(cal(
  'WK_OLD,1,1,1,1,1,0,0,20260927,20270327',
  'SU_CARRY,0,0,0,0,0,0,1,20260927,20270327',
  'SA,0,0,0,0,0,1,0,20261213,20261219',
  'SU_NEW,0,0,0,0,0,0,1,20261213,20270102', ...NEXT));
for (const b of ['2026-12-14','2026-12-21'])
  run('T2-B-BEFORE-oldgroup2', before, b, { weekday: { maxDate: '2027-01-02', notContains: 'NEXT_WK' }, sunday: { ...NO_NEXT_SU } });
// B2: E2 two late spanning (probe1 exploratory): WK Jan02 vs SA_LONG+SU_LONG Mar27 modal Mar27
run('T2-B2-E2-two-late-spanning', text(cal(
  'WK,1,1,1,1,1,0,0,20261213,20270102',
  'SA,0,0,0,0,0,1,0,20261213,20261219',
  'SU,0,0,0,0,0,0,1,20261213,20261220',
  'SU_LONG,0,0,0,0,0,0,1,20261220,20270327',
  'SA_LONG,0,0,0,0,0,1,0,20261220,20270327', ...NEXT)), '2026-12-21',
  { saturday: { maxDate: '2027-01-02', notContains: 'NEXT_SA' }, sunday: { ...NO_NEXT_SU } });
// B3: E6 old larger cohort (probe1 exploratory): 4x Mar27 vs 3x Jan02 in effect
run('T2-B3-E6-old-larger-cohort', text(cal(
  'WK_OLD,1,1,1,1,1,0,0,20260927,20270327',
  'SA_OLD,0,0,0,0,0,1,0,20260927,20270327',
  'SU_OLD,0,0,0,0,0,0,1,20260927,20270327',
  'SU_OLD2,0,0,0,0,0,0,1,20260927,20270327',
  'WK,1,1,1,1,1,0,0,20261213,20270102',
  'SA,0,0,0,0,0,1,0,20261213,20270102',
  'SU,0,0,0,0,0,0,1,20261213,20270102', ...NEXT)), '2026-12-21',
  { weekday: { maxDate: '2027-01-02', notContains: 'NEXT_WK' }, saturday: { maxDate: '2027-01-02', notContains: 'NEXT_SA' }, sunday: { ...NO_NEXT_SU } });
// C: E1 shape with long (Sep27) history instead of Dec13 stub start: same tie at Dec14 (WK Dec18/SA Dec19/SU Jan02 all 1)
// -> periodEnd Dec18 truncates Sat/Sun forward search; backward picks stale Dec12 SA / Dec13 SU instead of Dec19/Dec20.
const e1long = text(cal(
  'WK,1,1,1,1,1,0,0,20260927,20261218',
  'SA,0,0,0,0,0,1,0,20260927,20261219',
  'SU,0,0,0,0,0,0,1,20260927,20270102',
  'SU_LONG,0,0,0,0,0,0,1,20261220,20270327', ...NEXT));
run('T2-C-E1-longhistory-Dec14', e1long, '2026-12-14', { sunday: ['2026-12-20', 'SU,SU_LONG'], saturday: ['2026-12-19', 'SA'] });
run('T2-C-E1-longhistory-Dec19', e1long, '2026-12-19', { sunday: ['2026-12-20', 'SU,SU_LONG'] });

// ---------- NOTE ONLY: F3/F4 pre-existing (unasserted) ----------
tier = 'NOTE';
console.log('--- note-only F3/F4 (unasserted) ---');
run('F3-overlapNEXT_SU', text(cal(
  'NOW_WK,1,1,1,1,1,0,0,20260927,20270102',
  'NOW_SA,0,0,0,0,0,1,0,20260927,20270102',
  'NOW_SU,0,0,0,0,0,0,1,20260927,20270102',
  'NEXT_WK,1,1,1,1,1,0,0,20270103,20270327',
  'NEXT_SA,0,0,0,0,0,1,0,20270103,20270327',
  'NEXT_SU,0,0,0,0,0,0,1,20261220,20270327')), '2026-12-08', {});
run('F4-gap', text(cal(
  'NOW_WK,1,1,1,1,1,0,0,20260927,20270102',
  'NOW_SA,0,0,0,0,0,1,0,20260927,20270102',
  'NOW_SU,0,0,0,0,0,0,1,20260927,20270102',
  'NEXT_WK,1,1,1,1,1,0,0,20270110,20270327',
  'NEXT_SA,0,0,0,0,0,1,0,20270110,20270327',
  'NEXT_SU,0,0,0,0,0,0,1,20270110,20270327')), '2027-01-05', {});
run('STD-next-period-build-Jan10 (not after feedEnd; std feed runs to Mar27)', std, '2027-01-10', {});

console.log('\nFAILURES BY TIER:', JSON.stringify(failsByTier));
