// How often a route comes on a weekday, in a few words. `r` is a route (or one
// stretch of a route) with its tier and its weekday, midday and period headways.
// Pure, so the sheets, the search and the tests can read it.
//
// The midday interval leads when there is one. Without one, the words come from
// the periods the route actually runs in, at the least frequent of them, so a
// route that runs every 10 minutes at rush hour never reads "A few trips a day"
// just because one midday trip leaves its midday interval unmeasurable (#1210,
// MetroRide). Only a route with no interval anywhere gives its trip count.
export function freq(r) {
  if (r.tier === 'none' || r.tier === 'unknown') return 'No weekday service';
  if (r.wk) return `Every ${r.wk} min`;
  const runs = [['am', 'in the morning peak'], ['pm', 'in the afternoon peak'], ['eve', 'in the evening']]
    .filter(([key]) => r[`wk_${key}`] != null)
    .map(([key, label]) => ({ label, headway: r[`wk_${key}`] }));
  if (runs.length) {
    const worst = runs.reduce((a, b) => (b.headway > a.headway ? b : a));
    const bothRushes = r.wk_am != null && r.wk_pm != null;
    const label = bothRushes ? 'at rush hours' : runs.map((x) => x.label).join(' and ');
    return `Every ${worst.headway} min ${label}`;
  }
  if (r.wk_trips > 1) return `${r.wk_trips} trips a day`;
  return r.tier === 'peak' ? 'Rush hours only' : 'A few trips a day';
}
