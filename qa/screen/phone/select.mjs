// select-fit: after a rider picks a line or route, is the drawn route wholly inside the clear part of the screen?
// (Nivala, Brewster and Sarjakoski 2008, NBS08 pp.135-136: results should be shown at a scale where the whole route is seen; survey faults 91 to 93.)
//
// The page lets a rider pick a route by searching for it (public/js/search, public/js/sheets/main.js: `frame` fits the route's box between
// the search bar and the card). The driver picks, waits until the camera is still, and records the camera, the page's controls and the
// route's own geometry from the build (routes.geojson). Here: project the route's points with that camera and count those off the screen
// or under a control. The clear part is the screen minus every visible control's box.
import { make } from '../detect/common.mjs';
import { toPx } from '../grid.mjs';
import { r1, r3 } from './lib.mjs';

/** Points [lon, lat] of a route sampled at most `every` metres apart along each line. */
export function samplePoints(lines, every = 120) {
  const out = [], m = 111320;
  for (const line of lines) for (let i = 0; i < line.length; i++) {
    out.push(line[i]);
    if (i + 1 < line.length) {
      const dx = (line[i + 1][0] - line[i][0]) * Math.cos((line[i][1] * Math.PI) / 180) * m, dy = (line[i + 1][1] - line[i][1]) * m, n = Math.floor(Math.hypot(dx, dy) / every);
      for (let k = 1; k <= n; k++) out.push([line[i][0] + ((line[i + 1][0] - line[i][0]) * k) / (n + 1), line[i][1] + ((line[i + 1][1] - line[i][1]) * k) / (n + 1)]);
    }
  }
  return out;
}

/** Where the route's points fall: { total, off, under, worst: {x, y, why} }. controls: [{sel, box}] in css px. */
export function fitOf({ points, camera, size, controls, margin = 2 }) {
  const [cx, cy] = toPx(camera.lon, camera.lat, camera.zoom);
  let off = 0, under = 0, worst = null;
  const hidingBy = {};
  for (const [lon, lat] of points) {
    const [x, y] = toPx(lon, lat, camera.zoom), sx = x - cx + size.w / 2, sy = y - cy + size.h / 2;
    if (sx < margin || sy < margin || sx > size.w - margin || sy > size.h - margin) { off++; continue; }
    const c = controls.find((k) => sx >= k.box[0] && sx <= k.box[0] + k.box[2] && sy >= k.box[1] && sy <= k.box[1] + k.box[3]);
    if (c) { under++; hidingBy[c.sel] = (hidingBy[c.sel] ?? 0) + 1; worst ??= { x: r1(sx), y: r1(sy), why: c.sel }; }
  }
  return { total: points.length, off, under, share: points.length ? r3((off + under) / points.length) : 0, hidingBy, worst };
}

export function selectFit(records, config) {
  const out = [];
  for (const rec of records) {
    const s = rec.phone?.select;
    if (!s || !s.fit) continue;
    const { off, under, total } = s.fit;
    if (!off && !under) continue;
    out.push(make(rec, config, { kind: 'select-fit', rule: 'NBS08 route in view', level: off ? 'off-screen' : 'under-control', target: `${s.mode}:${s.route}`, severity: 'note',
      text: `After picking ${s.mode === 'rail' ? `the ${s.route} line` : `route ${s.route}`}, ${off} of ${total} sampled points of its drawn route are off the screen${under ? ` and ${under} are under ${Object.keys(s.fit.hidingBy).join(', ')}` : ''} (zoom ${s.zoomAfter}${s.zoomAtMin ? ', the lowest the page allows' : ''}).`,
      measure: { off, under, total, share: s.fit.share }, threshold: { share: 0 } }));
  }
  return out;
}
