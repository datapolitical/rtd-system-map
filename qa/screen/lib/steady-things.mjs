// What is on each drawing, as sets of things by identity, for steady-presence (pure; no files).
//
//   route   a bus route: its name in the `routes` list of a bus feature (a merged corridor line lists all its routes)
//   rail    a rail line: the `route` of a rail feature
//   station a station: the `id` of a station feature
//   name    a station's name: the station id in the plan's key `station-name:<station id>:<n>`, present at a drawing
//           when the plan gives that name a stop on that sheet (whether it survives collision on a real screen is
//           for the browser stages, not this one)
//   number  a route number: a route name set as a label, read from a bus-label's `routes` list when it has one (one
//           label "83" stands for routes 83D and 83L: matched through the list, never by the text) and else from
//           the label's text; only names that some drawn bus line lists count, so a merged text no line names is
//           not a number. A rail line's letter counts too (a `letter` feature).
//
// Returns { order, things: { cls: Map(id -> { label, present: Set(drawing), place: [lon, lat] | null }) } }.
const tokens = (s) => String(s ?? '').split(/[\s,]+/).filter(Boolean);
const first = (g) => (g?.type === 'Point' ? g.coordinates : g?.type === 'LineString' ? g.coordinates[0] : g?.type === 'MultiLineString' ? g.coordinates[0]?.[0] : null) ?? null;

/** sheets: [{ id, features }] in drawing order (coarsest first); plan: lettering-plan.json or null. */
export function thingsOf({ sheets, plan = null }) {
  const order = sheets.map((s) => String(s.id));
  const things = { route: new Map(), rail: new Map(), station: new Map(), name: new Map(), number: new Map() };
  const labels = [];
  const add = (cls, id, drawing, place = null, label = id) => {
    const m = things[cls];
    if (!m.has(id)) m.set(id, { label, present: new Set(), place: null });
    const t = m.get(id);
    t.present.add(drawing);
    if (!t.place && place) t.place = place;
  };
  for (const { id, features } of sheets) {
    const d = String(id);
    for (const f of features) {
      const p = f.properties ?? {};
      if (p.kind === 'bus') for (const r of tokens(p.routes)) add('route', r, d, first(f.geometry));
      else if (p.kind === 'rail') add('rail', String(p.route), d, first(f.geometry));
      else if (p.kind === 'station') add('station', String(p.id), d, first(f.geometry), p.name ?? String(p.id));
      else if (p.kind === 'bus-label' || p.kind === 'bus-stack') labels.push([d, tokens(p.routes ?? p.label), first(f.geometry)]);
      else if (p.kind === 'letter' && p.route) add('number', String(p.route), d, first(f.geometry));
    }
  }
  for (const [d, names, place] of labels) for (const r of names) if (things.route.has(r)) add('number', r, d, place);
  if (plan) {
    const known = new Set(order);
    for (const l of plan.labels ?? []) {
      const sheetsOf = (l.stops ?? []).map((s) => String(s.sheet)).filter((s) => known.has(s));
      if (l.kind === 'station-name') {
        const id = String(l.key).split(':')[1];
        for (const s of sheetsOf) add('name', id, s, null, l.text);
      }
    }
  }
  return { order, things };
}
