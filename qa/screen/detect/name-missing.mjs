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
      if (m.box[0] < 0 || m.box[1] < 0 || m.box[0] + m.box[2] > rec.size.w || m.box[1] + m.box[3] > rec.size.h) continue;
      if (underShare(m.box, rec.controls) >= config.missing.markFree) continue;
      const st = stations[m.id] ?? {};
      const why = planned.has(m.id) ? 'the lettering plan names it in this drawing' : st.end || st.hub ? `it is ${st.hub ? 'a hub' : 'an end'} station` : null;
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
