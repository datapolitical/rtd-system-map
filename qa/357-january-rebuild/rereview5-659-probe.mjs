import { representativeDates } from '../../scripts/lib/gtfs.mjs';

const HEAD = 'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date';
const cal = (...rows) => [HEAD, ...rows].join('\n');
const text = (calendar, dates = '') => ({
  'calendar.txt': calendar,
  'calendar_dates.txt': dates ? `service_id,date,exception_type\n${dates}` : 'service_id,date,exception_type',
});
let fails = 0;
function run(label, t, build, expect = {}) {
  let d;
  try {
    d = representativeDates(t, new Date(`${build}T12:00:00Z`));
  } catch (e) {
    console.log(`FAIL-THROW ${label} build=${build} => THROWS ${e.message} (expect ${JSON.stringify(expect)})`);
    fails++;
    return null;
  }
  const line = `${label} build=${build} => weekday=${d.weekday.date}[${d.weekday.services}] saturday=${d.saturday.date}[${d.saturday.services}] sunday=${d.sunday.date}[${d.sunday.services}]`;
  let bad = '';
  for (const [k, v] of Object.entries(expect)) {
    // v = [date, servicesCsv] exact check, or {maxDate, notServices, servicesDateLe}
    if (Array.isArray(v)) {
      if (d[k].date !== v[0] || d[k].services.join(',') !== v[1]) bad += ` ${k}!=[${v[0]}|${v[1]}]`;
    } else if (typeof v === 'object') {
      if (v.maxDate && d[k].date > v.maxDate) bad += ` ${k}.date>${v.maxDate}`;
      if (v.minDate && d[k].date < v.minDate) bad += ` ${k}.date<${v.minDate}`;
      if (v.services && d[k].services.join(',') !== v.services) bad += ` ${k}.svc!=${v.services}`;
      if (v.notServices && d[k].services.join(',') === v.notServices) bad += ` ${k}.svc==${v.notServices}`;
      if (v.notContains && d[k].services.includes(v.notContains)) bad += ` ${k}.svc contains ${v.notContains}`;
    }
  }
  if (bad) { console.log(`FAIL ${line} ::${bad}`); fails++; } else console.log(`ok   ${line}`);
  return d;
}
const NEXT = [
  'NEXT_WK,1,1,1,1,1,0,0,20270103,20270327',
  'NEXT_SA,0,0,0,0,0,1,0,20270103,20270327',
  'NEXT_SU,0,0,0,0,0,0,1,20270103,20270327',
];

// ---------- R1: build on EVERY weekday for each missing kind ----------
// Missing Sunday (NOW_SU ends Sun Dec20): builds Mon21..Mon28 (all 7 weekdays covered)
const missSU = text(cal(
  'NOW_WK,1,1,1,1,1,0,0,20260927,20270102',
  'NOW_SA,0,0,0,0,0,1,0,20260927,20270102',
  'NOW_SU,0,0,0,0,0,0,1,20260927,20261220', ...NEXT));
for (const b of ['2026-12-20','2026-12-21','2026-12-22','2026-12-23','2026-12-24','2026-12-25','2026-12-26','2026-12-27','2026-12-28','2026-12-31','2027-01-02'])
  run('R1-missSU(endsDec20)', missSU, b, {});
// assert sunday always Dec20 NOW_SU via explicit:
for (const b of ['2026-12-21','2026-12-22','2026-12-23','2026-12-24','2026-12-25','2026-12-26','2026-12-27','2026-12-28'])
  run('R1-missSU-exact', missSU, b, { sunday: ['2026-12-20', 'NOW_SU'] });

const missSA = text(cal(
  'NOW_WK,1,1,1,1,1,0,0,20260927,20270102',
  'NOW_SA,0,0,0,0,0,1,0,20260927,20261219',
  'NOW_SU,0,0,0,0,0,0,1,20260927,20270102', ...NEXT));
for (const b of ['2026-12-19','2026-12-20','2026-12-21','2026-12-22','2026-12-23','2026-12-24','2026-12-25','2026-12-26','2026-12-27','2027-01-02'])
  run('R1-missSA-exact', missSA, b, { saturday: ['2026-12-19', 'NOW_SA'] });

const missWK = text(cal(
  'NOW_WK,1,1,1,1,1,0,0,20260927,20261218',
  'NOW_SA,0,0,0,0,0,1,0,20260927,20270102',
  'NOW_SU,0,0,0,0,0,0,1,20260927,20270102', ...NEXT));
for (const b of ['2026-12-18','2026-12-19','2026-12-20','2026-12-21','2026-12-22','2026-12-23','2026-12-24','2026-12-25','2026-12-26','2026-12-27','2026-12-28','2027-01-02'])
  run('R1-missWK-exact', missWK, b, { weekday: ['2026-12-18', 'NOW_WK'] });

// missing kind + build on its weekday when that day is an exception date (other service)
run('R1-missSU-exc', text(cal(
  'NOW_WK,1,1,1,1,1,0,0,20260927,20270102',
  'NOW_SA,0,0,0,0,0,1,0,20260927,20270102',
  'NOW_SU,0,0,0,0,0,0,1,20260927,20261220', ...NEXT), 'NOW_SU,20261227,2'),
  '2026-12-27', { sunday: ['2026-12-20', 'NOW_SU'] });

// ---------- R2: ended >56d before build ----------
const longSU = (end) => text(cal(
  'NOW_WK,1,1,1,1,1,0,0,20260927,20270102',
  'NOW_SA,0,0,0,0,0,1,0,20260927,20270102',
  `NOW_SU,0,0,0,0,0,0,1,20260927,${end}`, ...NEXT));
run('R2-SUendsOct18', longSU('20261018'), '2026-12-14', { sunday: ['2026-10-18', 'NOW_SU'] });
run('R2-SUendsOct18', longSU('20261018'), '2026-12-27', { sunday: ['2026-10-18', 'NOW_SU'] }); // Sunday build too
run('R2-SUendsOct18', longSU('20261018'), '2027-01-02', { sunday: ['2026-10-18', 'NOW_SU'] });
run('R2-SUendsOct04', longSU('20261004'), '2026-12-27', { sunday: ['2026-10-04', 'NOW_SU'] });
run('R2-SUendsSep27(feedStartSun)', longSU('20260927'), '2027-01-02', { sunday: ['2026-09-27', 'NOW_SU'] });
// Saturday analogue: ends Sat Oct17, build Sat Dec26
run('R2-SAendsOct17', text(cal(
  'NOW_WK,1,1,1,1,1,0,0,20260927,20270102',
  'NOW_SA,0,0,0,0,0,1,0,20260927,20261017',
  'NOW_SU,0,0,0,0,0,0,1,20260927,20270102', ...NEXT)),
  '2026-12-26', { saturday: ['2026-10-17', 'NOW_SA'] });
// Weekday analogue: ends Fri Oct16, build Mon Dec21 and Fri Dec25
run('R2-WKendsOct16', text(cal(
  'NOW_WK,1,1,1,1,1,0,0,20260927,20261016',
  'NOW_SA,0,0,0,0,0,1,0,20260927,20270102',
  'NOW_SU,0,0,0,0,0,0,1,20260927,20270102', ...NEXT)),
  '2026-12-21', { weekday: ['2026-10-16', 'NOW_WK'] });
run('R2-WKendsOct16', text(cal(
  'NOW_WK,1,1,1,1,1,0,0,20260927,20261016',
  'NOW_SA,0,0,0,0,0,1,0,20260927,20270102',
  'NOW_SU,0,0,0,0,0,0,1,20260927,20270102', ...NEXT)),
  '2026-12-25', { weekday: ['2026-10-16', 'NOW_WK'] });

// ---------- R3: sole late short extra, starting at various dates (all end Dec27) ----------
const base3 = [
  'WK,1,1,1,1,1,0,0,20261213,20270102',
  'SA,0,0,0,0,0,1,0,20261213,20270102',
  'SU,0,0,0,0,0,0,1,20261213,20270102', ...NEXT];
for (const start of ['20261206', '20261213', '20261214', '20261220', '20261221', '20261223', '20261227']) {
  const t = text(cal(...base3, `EXTRA_WK,1,1,1,1,1,0,0,${start},20261227`));
  for (const b of ['2026-12-14', '2026-12-21', '2026-12-22', '2026-12-28'])
    run(`R3-EXTRA_WK(${start}-Dec27) build`, t, b, {});
}
// extra ending Jan02 (covers rest of period from Dec20)
run('R3-EXTRA_WK(Dec20-Jan02)', text(cal(...base3, 'EXTRA_WK,1,1,1,1,1,0,0,20261220,20270102')), '2026-12-21', {});
// extra Sunday sole late short: EXTRA_SU Dec20-27, builds Dec21/Dec28
for (const b of ['2026-12-21', '2026-12-27', '2026-12-28'])
  run('R3-EXTRA_SU(Dec20-27)', text(cal(...base3, 'EXTRA_SU,0,0,0,0,0,0,1,20261220,20261227')), b, { sunday: { maxDate: '2027-01-02', notContains: 'NEXT_SU' } });
// extra Saturday sole late short
for (const b of ['2026-12-21', '2026-12-26'])
  run('R3-EXTRA_SA(Dec20-27)', text(cal(...base3, 'EXTRA_SA,0,0,0,0,0,1,0,20261220,20261227')), b, { saturday: { maxDate: '2027-01-02', notContains: 'NEXT_SA' } });

// ---------- R4: sole late spanning Sunday, starting before/with/after cohort ----------
for (const start of ['20260927', '20261206', '20261213', '20261220', '20261227', '20261228']) {
  const t = text(cal(...base3, `SU_LONG,0,0,0,0,0,0,1,${start},20270327`));
  for (const b of ['2026-12-14', '2026-12-21', '2026-12-28', '2026-12-30'])
    run(`R4-SU_LONG(start${start})`, t, b, { sunday: { maxDate: '2027-01-02', notContains: 'NEXT_SU' } });
}
// spanning Saturday sole late Dec20-Mar27
for (const b of ['2026-12-14', '2026-12-21', '2026-12-28'])
  run('R4-SA_LONG(Dec20-Mar27)', text(cal(...base3, 'SA_LONG,0,0,0,0,0,1,0,20261220,20270327')), b, { saturday: { maxDate: '2027-01-02', notContains: 'NEXT_SA' } });
// spanning weekday sole late Dec20-Mar27
for (const b of ['2026-12-14', '2026-12-21', '2026-12-28'])
  run('R4-WK_LONG(Dec20-Mar27)', text(cal(...base3, 'WK_LONG,1,1,1,1,1,0,0,20261220,20270327')), b, { weekday: { maxDate: '2027-01-02', notContains: 'NEXT_WK' } });
// spanning Sunday starting before cohort but cohort starts Dec20 (F2-ish): SU_CARRY Sep-Mar + WK/SA/SU Dec20-Jan02
const carry = text(cal(
  'SU_CARRY,0,0,0,0,0,0,1,20260927,20270327',
  'WK_NEW,1,1,1,1,1,0,0,20261220,20270102',
  'SA_NEW,0,0,0,0,0,1,0,20261220,20270102',
  'SU_NEW,0,0,0,0,0,0,1,20261220,20270102', ...NEXT));
for (const b of ['2026-12-21', '2026-12-28', '2026-12-30'])
  run('R4-SU_CARRY(before,cohortDec20)', carry, b, { sunday: { maxDate: '2027-01-02', notContains: 'NEXT_SU' } });
// spanning Sunday WITH cohort Dec20, WK/SA also Dec20 (COHORT-SPAN) builds Dec21/28/30
const cohortSpan = text(cal(
  'WK_NEW,1,1,1,1,1,0,0,20261220,20270102',
  'SA_NEW,0,0,0,0,0,1,0,20261220,20270102',
  'SU_LONG,0,0,0,0,0,0,1,20261220,20270327', ...NEXT));
for (const b of ['2026-12-21', '2026-12-28', '2026-12-30'])
  run('R4-SU_LONG(with-cohortDec20)', cohortSpan, b, { sunday: { maxDate: '2027-01-02', notContains: 'NEXT_SU' } });

// ---------- Exploratory adversarial combos (reported, not asserted as fails unless next-period) ----------
console.log('--- exploratory ---');
// E1: cohort diminished: WK ends Dec18, SA ends Dec19, SU base Dec13-Jan02 + sole SU_LONG Dec20-Mar27. Build Dec21.
run('E1-diminished-cohort+SU_LONG', text(cal(
  'WK,1,1,1,1,1,0,0,20261213,20261218',
  'SA,0,0,0,0,0,1,0,20261213,20261219',
  'SU,0,0,0,0,0,0,1,20261213,20270102',
  'SU_LONG,0,0,0,0,0,0,1,20261220,20270327', ...NEXT)), '2026-12-21', {});
// E2: two late spanning services Dec20 (SA_LONG+SU_LONG), WK/SA/SU base: SA ends Dec19, SU ends Dec20, WK to Jan02
run('E2-two-late-spanning', text(cal(
  'WK,1,1,1,1,1,0,0,20261213,20270102',
  'SA,0,0,0,0,0,1,0,20261213,20261219',
  'SU,0,0,0,0,0,0,1,20261213,20261220',
  'SU_LONG,0,0,0,0,0,0,1,20261220,20270327',
  'SA_LONG,0,0,0,0,0,1,0,20261220,20270327', ...NEXT)), '2026-12-21', {});
// E3: cohort Dec13 = WK(Jan02)+SU_LONG(Mar27) only; SA carryover Sep27-Jan02. Modal tie in cohort.
run('E3-cohort-modal-tie', text(cal(
  'SA_CARRY,0,0,0,0,0,1,0,20260927,20270102',
  'WK,1,1,1,1,1,0,0,20261213,20270102',
  'SU_LONG,0,0,0,0,0,0,1,20261213,20270327', ...NEXT)), '2026-12-21', {});
// E4: extra starting after cohort AND after build but running forward majority: EXTRA_WK Dec28-Jan02, build Dec21
run('E4-EXTRA_WK(Dec28-Jan02)buildDec21', text(cal(...base3, 'EXTRA_WK,1,1,1,1,1,0,0,20261228,20270102')), '2026-12-21', {});
// E5: sole late extra group ties cohort: main Dec13 WK+SA in effect (SU missing ended Dec20), EXTRA_WK+EXTRA_SA both Dec20-27 (2 lates = cohort 2)
run('E5-two-late-extras-tie', text(cal(
  'WK,1,1,1,1,1,0,0,20261213,20270102',
  'SA,0,0,0,0,0,1,0,20261213,20270102',
  'SU,0,0,0,0,0,0,1,20261213,20261220',
  'EXTRA_WK,1,1,1,1,1,0,0,20261220,20261227',
  'EXTRA_SA,0,0,0,0,0,1,0,20261220,20261227', ...NEXT)), '2026-12-21', {});
// E6: older larger cohort still in effect: 4 services Sep27-Mar27 (WK_OLD,SA_OLD,SU_OLD,SU_OLD2) + Dec13 cohort WK/SA/SU Jan02 (overlapping kinds)
run('E6-old-larger-cohort', text(cal(
  'WK_OLD,1,1,1,1,1,0,0,20260927,20270327',
  'SA_OLD,0,0,0,0,0,1,0,20260927,20270327',
  'SU_OLD,0,0,0,0,0,0,1,20260927,20270327',
  'SU_OLD2,0,0,0,0,0,0,1,20260927,20270327',
  'WK,1,1,1,1,1,0,0,20261213,20270102',
  'SA,0,0,0,0,0,1,0,20261213,20270102',
  'SU,0,0,0,0,0,0,1,20261213,20270102', ...NEXT)), '2026-12-21', {});
// E7: F3/F4 re-check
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

console.log(`\nASSERTED FAILURES: ${fails}`);
