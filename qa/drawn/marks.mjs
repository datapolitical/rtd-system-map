// Mark faults (issue #44): two marks for one station, a stop with no line of
// its route anywhere near it, and a translucent fill lying over the network.
//
// Stops sit at the curb, not on the centreline: the map's median stop is
// about 20 px from its line at z17, so "touches" cannot be the rule. A stop
// is a fault here only when no line of any route it carries comes within
// `maxStray` px — a stop that belongs to no drawn route at all.

const inside = (p, b) => p[0] >= b[0] && p[0] <= b[2] && p[1] >= b[1] && p[1] <= b[3];

const distToSeg = ([px, py], a, b) => {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const L = dx * dx + dy * dy;
  const t = L ? Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / L)) : 0;
  return Math.hypot(px - a[0] - t * dx, py - a[1] - t * dy);
};

const routesOf = (v) => String(v ?? '').split(/\s+/).filter(Boolean);

/**
 * The stop half of the mark faults: a stop whose routes are drawn, but none of
 * their lines come near it.
 * @param {{marks: Array, lines: Array}} frame
 * @param {{maxStray?: number}} opts px from any line of the stop's routes
 */
export function stopFaults(frame, { maxStray = 50 } = {}) {
  const faults = [];
  const routeLines = frame.lines.filter((l) => l.route != null || routesOf(l.properties?.routes).length);
  for (const m of frame.marks) {
    if (m.layer !== 'stops') continue;
    // A station gate or platform is inside the station, not a street stop.
    if (/\b(Gate|Track|Platform|Bay)\b/i.test(m.properties?.name ?? '')) continue;
    const mine = new Set(routesOf(m.properties?.lines));
    if (!mine.size) continue;
    let best = Infinity, matched = false;
    for (const line of routeLines) {
      if (!routesOf(line.route ?? line.properties?.routes).some((r) => mine.has(r))) continue;
      matched = true;
      for (const part of line.parts ?? []) {
        for (let i = 1; i < part.length; i++) {
          const d = distToSeg(m.at, part[i - 1], part[i]);
          if (d < best) best = d;
        }
      }
    }
    if (matched && best > maxStray) {
      faults.push({ kind: 'stray-stop', layer: m.layer, id: m.properties?.id, px: m.at, msg: `stop "${m.properties?.name}" is ${best.toFixed(0)} px from every line it rides` });
    }
  }
  return faults;
}

/**
 * The stops a whole-district pass should report: flagged at both z16 and z17.
 * A stop really off its line keeps the same ground distance at every zoom, so
 * it clears the 50 px rule at both. One only just over the rule at z17 (a curb
 * or bay offset, 23-45 m) does not, and a pass that reported it would be a
 * flood of marginal findings rather than a fault list.
 * @param {Array<{z: number, frame: {marks: Array, lines: Array}}>} layers
 * @returns {Array} stop faults tagged with the zoom they are reported at
 */
export function consistentStops(layers, opts) {
  const byZoom = new Map(layers.map(({ z, frame }) => [z, new Map(stopFaults(frame, opts).filter((f) => f.id != null).map((f) => [String(f.id), f]))]));
  const a = byZoom.get(16), b = byZoom.get(17);
  if (!a || !b) return [];
  return [...b.values()].filter((f) => a.has(String(f.id))).map((f) => ({ ...f, zoom: 17 }));
}

/**
 * @param {{marks: Array, lines: Array, areas: Array}} frame
 * @param {{maxStray?: number}} opts px from any line of the stop's routes
 */
export function markFaults(frame, { maxStray = 50 } = {}) {
  const faults = [];

  // One mark per station: two station marks for the same id. They are a fault
  // when they are drawn from two different source features (a station feature
  // repeated in the data, which at z16/z17 can sit tens of px apart), and also
  // when one feature is drawn twice at the same place by two layers.
  const byId = new Map();
  for (const m of frame.marks) {
    if (!/^stations/.test(m.layer)) continue;
    const id = m.properties?.id;
    if (id == null) continue;
    if (!byId.has(id)) byId.set(id, []);
    byId.get(id).push(m);
  }
  for (const [id, list] of byId) {
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i], b = list[j];
        const apart = Math.hypot(b.at[0] - a.at[0], b.at[1] - a.at[1]);
        const sameFeature = a.source === b.source && a.index === b.index;
        if (apart < 3 || !sameFeature) {
          faults.push({ kind: 'duplicate', layer: b.layer, id, px: b.at, msg: `station ${id} is drawn twice (${a.layer} and ${b.layer}${sameFeature ? '' : ', from two source features'})` });
        }
      }
    }
  }

  // A stop whose routes are drawn, but none of their lines come near it.
  faults.push(...stopFaults(frame, { maxStray }));

  // A translucent fill over the network: a lead, not a fault.
  for (const area of frame.areas) {
    if (!(area.opacity > 0 && area.opacity < 1)) continue;
    const xs = [], ys = [];
    for (const part of area.parts ?? []) for (const p of part) { xs.push(p[0]); ys.push(p[1]); }
    if (!xs.length) continue;
    const box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    const under = frame.marks.some((m) => inside(m.at, box))
      || frame.lines.some((l) => (l.parts ?? []).some((part) => part.some((p) => inside(p, box))));
    if (under) faults.push({ kind: 'translucent', layer: area.layer, px: [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2], msg: `${area.layer} lies over lines or marks (lead)` });
  }
  return faults;
}
