import { representativeDates } from '../../scripts/lib/gtfs.mjs';

const HEAD = 'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date';
const cal = (...rows) => [HEAD, ...rows].join('\n');
const text = (calendar, dates = '') => ({
  'calendar.txt': calendar,
  'calendar_dates.txt': dates ? `service_id,date,exception_type\n${dates}` : 'service_id,date,exception_type',
});
function run(label, t, build) {
  try {
    const d = representativeDates(t, new Date(`${build}T12:00:00Z`));
    console.log(`${label} build=${build} => weekday=${d.weekday.date}[${d.weekday.services}] saturday=${d.saturday.date}[${d.saturday.services}] sunday=${d.sunday.date}[${d.sunday.services}]`);
  } catch (e) {
    console.log(`${label} build=${build} => THROWS ${e.message}`);
  }
}

// --- Standard disjoint (prior re-review section 2) ---
const std = text(cal(
  'NOW_WK,1,1,1,1,1,0,0,20260927,20270102',
  'NOW_SA,0,0,0,0,0,1,0,20260927,20270102',
  'NOW_SU,0,0,0,0,0,0,1,20260927,20270102',
  'NEXT_WK,1,1,1,1,1,0,0,20270103,20270327',
  'NEXT_SA,0,0,0,0,0,1,0,20270103,20270327',
  'NEXT_SU,0,0,0,0,0,0,1,20270103,20270327',
));
for (const b of ['2026-12-08','2026-12-14','2026-12-27','2026-12-28','2026-12-30','2027-01-01','2027-01-02','2027-01-03','2027-01-04']) run('STD', std, b);

// --- F1 exact: NOW_SU ends 2026-12-20 ---
const f1 = text(cal(
  'NOW_WK,1,1,1,1,1,0,0,20260927,20270102',
  'NOW_SA,0,0,0,0,0,1,0,20260927,20270102',
  'NOW_SU,0,0,0,0,0,0,1,20260927,20261220',
  'NEXT_WK,1,1,1,1,1,0,0,20270103,20270327',
  'NEXT_SA,0,0,0,0,0,1,0,20270103,20270327',
  'NEXT_SU,0,0,0,0,0,0,1,20270103,20270327',
));
for (const b of ['2026-12-14','2026-12-20','2026-12-21','2026-12-27','2026-12-28','2026-12-30','2027-01-02','2027-01-03']) run('F1', f1, b);

// --- F1 variant: no Sunday in current period at all, OLD_SU before it ---
const f1b = text(cal(
  'OLD_SU,0,0,0,0,0,0,1,20260927,20261128',
  'NOW_WK,1,1,1,1,1,0,0,20261129,20270102',
  'NOW_SA,0,0,0,0,0,1,0,20261129,20270102',
  'NEXT_WK,1,1,1,1,1,0,0,20270103,20270327',
  'NEXT_SA,0,0,0,0,0,1,0,20270103,20270327',
  'NEXT_SU,0,0,0,0,0,0,1,20270103,20270327',
));
for (const b of ['2026-12-06','2026-12-07','2026-12-08','2026-12-27','2026-12-28']) run('F1-noSU-in-period+OLD', f1b, b);

// --- F1 variant: no Sunday before build at all in feed ---
const f1c = text(cal(
  'NOW_WK,1,1,1,1,1,0,0,20261129,20270102',
  'NOW_SA,0,0,0,0,0,1,0,20261129,20270102',
  'NEXT_WK,1,1,1,1,1,0,0,20270103,20270327',
  'NEXT_SA,0,0,0,0,0,1,0,20270103,20270327',
  'NEXT_SU,0,0,0,0,0,0,1,20270103,20270327',
));
for (const b of ['2026-12-06','2026-12-08']) run('F1-noSU-ever-before', f1c, b);

// --- F1/F2 long-ended missing Sunday (>56d before build) ---
const longEnded = text(cal(
  'NOW_WK,1,1,1,1,1,0,0,20260927,20270102',
  'NOW_SA,0,0,0,0,0,1,0,20260927,20270102',
  'NOW_SU,0,0,0,0,0,0,1,20260927,20261018',
  'NEXT_WK,1,1,1,1,1,0,0,20270103,20270327',
  'NEXT_SA,0,0,0,0,0,1,0,20270103,20270327',
  'NEXT_SU,0,0,0,0,0,0,1,20270103,20270327',
));
for (const b of ['2026-11-02','2026-12-14','2026-12-28']) run('LONG-ENDED-SU(2026-10-18)', longEnded, b);

// --- F2 exact ---
const f2 = text(cal(
  'SU_CARRY,0,0,0,0,0,0,1,20260927,20270327',
  'SU_OLD,0,0,0,0,0,0,1,20260927,20261219',
  'SU_NEW,0,0,0,0,0,0,1,20261220,20270102',
  'WK_OLD,1,1,1,1,1,0,0,20260927,20261219',
  'SA_OLD,0,0,0,0,0,1,0,20260927,20261219',
  'WK_NEW,1,1,1,1,1,0,0,20261220,20270102',
  'SA_NEW,0,0,0,0,0,1,0,20261220,20270102',
  'NEXT_WK,1,1,1,1,1,0,0,20270103,20270327',
  'NEXT_SA,0,0,0,0,0,1,0,20270103,20270327',
  'NEXT_SU,0,0,0,0,0,0,1,20270103,20270327',
));
for (const b of ['2026-12-20','2026-12-21','2026-12-27','2026-12-28','2026-12-30','2027-01-02','2027-01-03']) run('F2', f2, b);

// F2 variant: build on Sunday after period change, Sunday forward missing (period ends before next Sunday, SU_NEW ended)
// (covered by build 2026-12-27 above: forward Sunday is that day itself)

// --- Within-kind 1: weekday truncation (author test calendar) ---
const wkExtra = text(cal(
  'WK,1,1,1,1,1,0,0,20261213,20270327',
  'SA,0,0,0,0,0,1,0,20261213,20270327',
  'SU,0,0,0,0,0,0,1,20261213,20270327',
  'EXTRA_WK,1,1,1,1,1,0,0,20261213,20261216',
));
run('WK-trunc', wkExtra, '2026-12-14');

// --- Within-kind 2: Saturday wrong pick ---
const saExtra = text(cal(
  'WK,1,1,1,1,1,0,0,20261213,20270327',
  'SA,0,0,0,0,0,1,0,20261213,20270327',
  'SU,0,0,0,0,0,0,1,20261213,20270327',
  'EXTRA_SA,0,0,0,0,0,1,0,20261206,20261216',
));
run('SA-wrongpick', saExtra, '2026-12-14');

// --- Within-kind 3: Sunday abort variant ---
const suExtra = text(cal(
  'WK,1,1,1,1,1,0,0,20261213,20270327',
  'SA,0,0,0,0,0,1,0,20261213,20270327',
  'SU,0,0,0,0,0,0,1,20261213,20270327',
  'EXTRA_SU,0,0,0,0,0,0,1,20261213,20261216',
), 'SU,20261213,2');
run('SU-abort', suExtra, '2026-12-14');

// --- Probe: lone LATE-start short EXTRA_WK (starts after main period start) ---
const lateShort = text(cal(
  'WK,1,1,1,1,1,0,0,20261213,20270102',
  'SA,0,0,0,0,0,1,0,20261213,20270102',
  'SU,0,0,0,0,0,0,1,20261213,20270102',
  'EXTRA_WK,1,1,1,1,1,0,0,20261220,20261227',
  'NEXT_WK,1,1,1,1,1,0,0,20270103,20270327',
  'NEXT_SA,0,0,0,0,0,1,0,20270103,20270327',
  'NEXT_SU,0,0,0,0,0,0,1,20270103,20270327',
));
for (const b of ['2026-12-14','2026-12-21','2026-12-22']) run('LATE-SHORT-EXTRA_WK(Dec20-27)', lateShort, b);

// --- Probe: lone LATE-start LONG Sunday spanning into next period ---
const lateLong = text(cal(
  'WK,1,1,1,1,1,0,0,20261213,20270102',
  'SA,0,0,0,0,0,1,0,20261213,20270102',
  'SU,0,0,0,0,0,0,1,20261213,20270102',
  'SU_LONG,0,0,0,0,0,0,1,20261220,20270327',
  'NEXT_WK,1,1,1,1,1,0,0,20270103,20270327',
  'NEXT_SA,0,0,0,0,0,1,0,20270103,20270327',
  'NEXT_SU,0,0,0,0,0,0,1,20270103,20270327',
));
for (const b of ['2026-12-14','2026-12-21','2026-12-28']) run('LATE-LONG-SU_LONG(Dec20-Mar27)', lateLong, b);

// --- Probe: modal tie / period-start cohort with a spanning Sunday (majority Jan02) ---
const cohortSpan = text(cal(
  'WK_OLD,1,1,1,1,1,0,0,20260927,20261219',
  'SA_OLD,0,0,0,0,0,1,0,20260927,20261219',
  'WK_NEW,1,1,1,1,1,0,0,20261220,20270102',
  'SA_NEW,0,0,0,0,0,1,0,20261220,20270102',
  'SU_LONG,0,0,0,0,0,0,1,20261220,20270327',
  'NEXT_WK,1,1,1,1,1,0,0,20270103,20270327',
  'NEXT_SA,0,0,0,0,0,1,0,20270103,20270327',
  'NEXT_SU,0,0,0,0,0,0,1,20270103,20270327',
));
for (const b of ['2026-12-21','2026-12-30']) run('COHORT-SPAN-SU_LONG(cohort-majority-Jan02)', cohortSpan, b);

// --- F3 pre-existing: NEXT_SU overlaps NOW from Dec20 ---
const f3 = text(cal(
  'NOW_WK,1,1,1,1,1,0,0,20260927,20270102',
  'NOW_SA,0,0,0,0,0,1,0,20260927,20270102',
  'NOW_SU,0,0,0,0,0,0,1,20260927,20270102',
  'NEXT_WK,1,1,1,1,1,0,0,20270103,20270327',
  'NEXT_SA,0,0,0,0,0,1,0,20270103,20270327',
  'NEXT_SU,0,0,0,0,0,0,1,20261220,20270327',
));
for (const b of ['2026-12-08','2026-12-14']) run('F3-overlapNEXT_SU(Dec20-)', f3, b);

// --- F4 gap ---
const f4gap = text(cal(
  'NOW_WK,1,1,1,1,1,0,0,20260927,20270102',
  'NOW_SA,0,0,0,0,0,1,0,20260927,20270102',
  'NOW_SU,0,0,0,0,0,0,1,20260927,20270102',
  'NEXT_WK,1,1,1,1,1,0,0,20270110,20270327',
  'NEXT_SA,0,0,0,0,0,1,0,20270110,20270327',
  'NEXT_SU,0,0,0,0,0,0,1,20270110,20270327',
));
run('F4-gap', f4gap, '2027-01-05');

// --- F4 before feedStart / after feedEnd ---
const feedJan = text(cal(
  'NEXT_WK,1,1,1,1,1,0,0,20270103,20270327',
  'NEXT_SA,0,0,0,0,0,1,0,20270103,20270327',
  'NEXT_SU,0,0,0,0,0,0,1,20270103,20270327',
));
run('F4-before-feedStart', feedJan, '2026-12-08');
const feedEndsJan02 = text(cal(
  'NOW_WK,1,1,1,1,1,0,0,20260927,20270102',
  'NOW_SA,0,0,0,0,0,1,0,20260927,20270102',
  'NOW_SU,0,0,0,0,0,0,1,20260927,20270102',
));
run('F4-after-feedEnd', feedEndsJan02, '2027-01-10');

// --- Probe: missing Saturday, build ON Saturday ---
const f1sat = text(cal(
  'NOW_WK,1,1,1,1,1,0,0,20260927,20270102',
  'NOW_SA,0,0,0,0,0,1,0,20260927,20261219',
  'NOW_SU,0,0,0,0,0,0,1,20260927,20270102',
  'NEXT_WK,1,1,1,1,1,0,0,20270103,20270327',
  'NEXT_SA,0,0,0,0,0,1,0,20270103,20270327',
  'NEXT_SU,0,0,0,0,0,0,1,20270103,20270327',
));
for (const b of ['2026-12-19','2026-12-20','2026-12-26','2026-12-27','2026-12-28']) run('F1-SAT-ended(Dec19)', f1sat, b);

// --- Probe: missing weekday, build Mon-Fri after WK ended ---
const f1wk = text(cal(
  'NOW_WK,1,1,1,1,1,0,0,20260927,20261218',
  'NOW_SA,0,0,0,0,0,1,0,20260927,20270102',
  'NOW_SU,0,0,0,0,0,0,1,20260927,20270102',
  'NEXT_WK,1,1,1,1,1,0,0,20270103,20270327',
  'NEXT_SA,0,0,0,0,0,1,0,20270103,20270327',
  'NEXT_SU,0,0,0,0,0,0,1,20270103,20270327',
));
for (const b of ['2026-12-21','2026-12-22','2026-12-26','2026-12-27','2026-12-28']) run('F1-WK-ended(Dec18)', f1wk, b);

// Control: F1 calendar, build Sunday 2026-12-27 with that date an exception (forward skips it, no empty note)
const f1Exc = text(cal(
  'NOW_WK,1,1,1,1,1,0,0,20260927,20270102',
  'NOW_SA,0,0,0,0,0,1,0,20260927,20270102',
  'NOW_SU,0,0,0,0,0,0,1,20260927,20261220',
  'NEXT_WK,1,1,1,1,1,0,0,20270103,20270327',
  'NEXT_SA,0,0,0,0,0,1,0,20270103,20270327',
  'NEXT_SU,0,0,0,0,0,0,1,20270103,20270327',
), 'NOW_SU,20261227,2');
run('F1-control-exception-on-anchor-Sunday', f1Exc, '2026-12-27');
