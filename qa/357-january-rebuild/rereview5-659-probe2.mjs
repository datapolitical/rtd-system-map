import { representativeDates } from '../../scripts/lib/gtfs.mjs';
const HEAD = 'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date';
const cal = (...rows) => [HEAD, ...rows].join('\n');
const text = (calendar) => ({ 'calendar.txt': calendar, 'calendar_dates.txt': 'service_id,date,exception_type' });
function run(label, t, build) {
  try {
    const d = representativeDates(t, new Date(`${build}T12:00:00Z`));
    console.log(`${label} build=${build} => weekday=${d.weekday.date}[${d.weekday.services}] saturday=${d.saturday.date}[${d.saturday.services}] sunday=${d.sunday.date}[${d.sunday.services}]`);
  } catch (e) { console.log(`${label} build=${build} => THROWS ${e.message}`); }
}
const NEXT = [
  'NEXT_WK,1,1,1,1,1,0,0,20270103,20270327',
  'NEXT_SA,0,0,0,0,0,1,0,20270103,20270327',
  'NEXT_SU,0,0,0,0,0,0,1,20270103,20270327',
];
// E3: SU_LONG with cohort Dec13 (WK Jan02 + SU_LONG Mar27), SA carryover Sep27-Jan02
const e3 = text(cal(
  'SA_CARRY,0,0,0,0,0,1,0,20260927,20270102',
  'WK,1,1,1,1,1,0,0,20261213,20270102',
  'SU_LONG,0,0,0,0,0,0,1,20261213,20270327', ...NEXT));
for (const b of ['2026-12-13','2026-12-14','2026-12-20','2026-12-21','2026-12-27','2026-12-28','2026-12-30']) run('E3-with-cohort-modal-tie', e3, b);
// E3 control: SA also Dec13 cohort (SA_NEW) -> modal Jan02 2-1
const e3c = text(cal(
  'SA_NEW,0,0,0,0,0,1,0,20261213,20270102',
  'WK,1,1,1,1,1,0,0,20261213,20270102',
  'SU_LONG,0,0,0,0,0,0,1,20261213,20270327', ...NEXT));
for (const b of ['2026-12-14','2026-12-21','2026-12-28']) run('E3-control-SA-in-cohort', e3c, b);
// E1: diminished cohort (WK ends Dec18, SA ends Dec19) + sole SU_LONG Dec20-Mar27
const e1 = text(cal(
  'WK,1,1,1,1,1,0,0,20261213,20261218',
  'SA,0,0,0,0,0,1,0,20261213,20261219',
  'SU,0,0,0,0,0,0,1,20261213,20270102',
  'SU_LONG,0,0,0,0,0,0,1,20261220,20270327', ...NEXT));
for (const b of ['2026-12-14','2026-12-19','2026-12-20','2026-12-21','2026-12-27','2026-12-28']) run('E1-diminished+SU_LONG', e1, b);
// E1 control: WK/SA to Jan02 (intact cohort = R4 exact)
const e1c = text(cal(
  'WK,1,1,1,1,1,0,0,20261213,20270102',
  'SA,0,0,0,0,0,1,0,20261213,20270102',
  'SU,0,0,0,0,0,0,1,20261213,20270102',
  'SU_LONG,0,0,0,0,0,0,1,20261220,20270327', ...NEXT));
for (const b of ['2026-12-21','2026-12-28']) run('E1-control-intact', e1c, b);
// R3T: WK carryover Sep-Jan02, SA Dec13-Dec19, SU Dec13-Jan02, EXTRA_WK Dec20-27 sole late
const r3t = text(cal(
  'WK_CARRY,1,1,1,1,1,0,0,20260927,20270102',
  'SA,0,0,0,0,0,1,0,20261213,20261219',
  'SU,0,0,0,0,0,0,1,20261213,20270102',
  'EXTRA_WK,1,1,1,1,1,0,0,20261220,20261227', ...NEXT));
for (const b of ['2026-12-14','2026-12-20','2026-12-21','2026-12-22','2026-12-28']) run('R3T-tie-extra', r3t, b);
// R3T control: WK also Dec13 cohort (intact-ish: Dec13 group WK,SA,SU size3 at Dec14; at Dec21 SA ended so group WK+SU size2 > extra1)
const r3tc = text(cal(
  'WK,1,1,1,1,1,0,0,20261213,20270102',
  'SA,0,0,0,0,0,1,0,20261213,20261219',
  'SU,0,0,0,0,0,0,1,20261213,20270102',
  'EXTRA_WK,1,1,1,1,1,0,0,20261220,20261227', ...NEXT));
for (const b of ['2026-12-21','2026-12-22']) run('R3T-control-WK-Dec13', r3tc, b);
// Before-cohort spanning with diminished cohort: WK_OLD+SU_CARRY Sep27-Mar27 (group2), SU_NEW Dec13-Jan02 (group1), SA ended Dec19
const before = text(cal(
  'WK_OLD,1,1,1,1,1,0,0,20260927,20270327',
  'SU_CARRY,0,0,0,0,0,0,1,20260927,20270327',
  'SA,0,0,0,0,0,1,0,20261213,20261219',
  'SU_NEW,0,0,0,0,0,0,1,20261213,20270102', ...NEXT));
for (const b of ['2026-12-14','2026-12-21']) run('BEFORE-diminished-old-group2', before, b);
