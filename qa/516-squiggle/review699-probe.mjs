import { buildStreets } from '../../scripts/lib/streets.mjs';
const KM = 1 / 111.32;
const at = ([x, y]) => [x * KM, y * KM];
const NORTH = 110540 / 111320;
const m = (x, y) => [x / 1000, y / 1000 / NORTH];
const spot = (x, y) => at(m(x, y));
const route = (name, path, wk = 15, tier = 'frequent') => ({
  type: 'Feature',
  geometry: { type: 'LineString', coordinates: path.map(at) },
  properties: { route: name, mode: 'bus', tier, wk },
});
const metres = (f) => f.geometry.coordinates.map(([x, y]) => [x * 111320, y * 110540]);
const withRoutes = (out, list) => out.filter((f) => f.properties.routes === list);
const reaches = (list, x, y, within = 2) => list.some((f) => metres(f).some((p) => Math.hypot(p[0] - x, p[1] - y) <= within));
const base = [[500, 0], [500, 100], [600, 100], [600, 160]];
const run = (label, features, opts = {}) => {
  const one = withRoutes(buildStreets(features, new Map(), { precision: 6, ...opts }).streets, '1');
  const pts = one.flatMap((f) => metres(f).map(([x, y]) => `${Math.round(x)},${Math.round(y)}`));
  console.log(`${label}: n=${one.length} reaches600,100=${reaches(one, 600, 100)} reaches600,160=${reaches(one, 600, 160)} reaches500,0=${reaches(one, 500, 0)} pts=[${pts.join(' ')}]`);
};
const F = (path, wk = 30, place = [600, 110], extra = {}) => [[route('2', [m(0, 0), m(2000, 0)]), route('1', path.map(([x, y]) => m(x, y)), wk)], { places: [spot(...place)], ...extra }];
run('base wk30 place600,110', ...F(base));
run('wk60 same', ...F(base, 60));
run('wk31 same', ...F(base, 31));
run('wk20 frequent mild', ...F(base, 20));
run('wk15 frequent mild (old curl gate 1.38<1.6)', ...F(base, 15));
run('reversed wk30', ...F([...base].reverse()));
run('long len400 place600,110', ...F([[500, 0], [500, 100], [600, 100], [600, 300]]));
run('place70m from interior node (600,170)', ...F(base, 30, [600, 170]));
run('stop at tip 600,160 + place', ...F(base, 30, [600, 110], { stops: [spot(600, 160)] }));
run('isolated both-loose (no junction route)', [route('1', base.map(([x, y]) => m(x, y)), 30)], { places: [spot(600, 110)] });
run('straight spur, place at terminal 500,190', ...F([[500, 0], [500, 100], [500, 200]], 30, [500, 190]));
run('place within 60 of segment, >60 from nodes (560,180)', ...F([[500, 0], [500, 120], [620, 120], [620, 160]], 30, [560, 180]));
run('tier peak wk30', [route('2', [m(0, 0), m(2000, 0)]), route('1', base.map(([x, y]) => m(x, y)), 30, 'peak')], { places: [spot(600, 110)] });
run('wk null', [route('2', [m(0, 0), m(2000, 0)]), route('1', base.map(([x, y]) => m(x, y)), null)], { places: [spot(600, 110)] });
