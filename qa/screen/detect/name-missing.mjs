// A station whose mark is on screen has no name on screen, when the lettering plan names it in this drawing
// or it is an end or hub station. config.plan: { [drawingId]: [stationId] } from public/data/lettering-plan.json;
// config.stations: { [stationId]: { name, end, hub, lines } } from stations.geojson.
import { make } from './common.mjs';

/** The plan's station names per drawing: { drawing: Set of station ids }. */
export function planIndex(plan) {
  const out = {};
  for (const l of plan.labels ?? []) {
    if (l.kind !== 'station-name') continue;
    const id = Number(String(l.id).split(':')[1]);
    for (const s of l.stops ?? []) (out[s.sheet] ??= new Set()).add(id);
  }
  return out;
}
/** Stations by id from stations.geojson features. */
export function stationIndex(features) {
  const out = {};
  for (const f of features) out[f.properties.id] = { name: f.properties.name, end: !!f.properties.end, hub: !!f.properties.hub, lines: String(f.properties.lines ?? '') };
  return out;
}

const area = (b) => b[2] * b[3];
const gap = (a, b) => Math.hypot(Math.max(0, a[0] - (b[0] + b[2]), b[0] - (a[0] + a[2])), Math.max(0, a[1] - (b[1] + b[3]), b[1] - (a[1] + a[3])));
function underShare(box, controls) {
  let s = 0;
  for (const c of controls) {
    const w = Math.min(box[0] + box[2], c.box[0] + c.box[2]) - Math.max(box[0], c.box[0]), h = Math.min(box[1] + box[3], c.box[1] + c.box[3]) - Math.max(box[1], c.box[1]);
    if (w > 0 && h > 0) s += w * h;
  }
  return Math.min(1, s / area(box));
}

export function nameMissing(records, config) {
  const out = [], { plan = {}, stations = {} } = config;
  for (const rec of records) {
    const named = new Set(rec.labels.filter((l) => l.cls === 'name' && l.id != null).map((l) => l.id));
    const planned = plan[rec.drawing] ?? new Set();
    const done = new Set();
    for (const m of rec.marks) {
      if (m.cls !== 'station' || m.id == null || named.has(m.id) || done.has(m.id)) continue;
      // In clear view: far enough in from the edges for a name to sit beside it, and not next to a control a name could sit under.
      const e = config.missing;
      if (m.box[0] < e.edgeX || m.box[1] < e.edgeY || m.box[0] + m.box[2] > rec.size.w - e.edgeX || m.box[1] + m.box[3] > rec.size.h - e.edgeY) continue;
      const wide = (c) => [c.box[0] - e.controlMargin, c.box[1] - e.controlMargin, c.box[2] + 2 * e.controlMargin, c.box[3] + 2 * e.controlMargin];
      if (underShare(m.box, rec.controls.map((c) => ({ box: wide(c) }))) > 0) continue;
      // A name piece the page could not attribute to a station (no id) but that stands beside the mark is its name.
      if (rec.labels.some((l) => l.cls === 'name' && l.id == null && gap(l.box, m.box) <= e.nearPx)) continue;
      const st = stations[m.id] ?? {};
      // The lettering plan is the build's own word for a drawing it covers (#550): the whole-district
      // drawing names far ends only, and a far end beside the hub is left to the hub's name (#168), so
      // an end/hub mark the plan does not name there is a settled no-name, not a missing one. The
      // end/hub fallback stands only for a drawing the plan says nothing about.
      const hasPlan = rec.drawing in plan;
      const why = planned.has(m.id) ? 'the lettering plan names it in this drawing'
        : !hasPlan && (st.end || st.hub) ? `it is ${st.hub ? 'a hub' : 'an end'} station` : null;
      if (!why) continue;
      done.add(m.id);
      out.push(make(rec, config, {
        kind: 'name-missing', rule: 'ST-NAME', target: `station#${m.id}`,
        text: `The mark of ${st.name ?? `station ${m.id}`} is on screen with no name (${why}).`,
        measure: { planned: planned.has(m.id), end: !!st.end, hub: !!st.hub }, threshold: {}, box: m.box,
      }));
    }
  }
  return out;
}
