// What a screen run actually measured, and what is left: one coverage record per drawing and theme
// (share of stations, labels and pins measured; cells never yet measured; the seed), so rotating
// seeds can be added up, and measured-vs-drawn denominators by kind for the summary. Pure: records
// and build data in, numbers out. No whole-network claim is made from a sample.
import { VIEWPORTS, bands, bandZooms, tiles, contentPoints, cellAt } from './grid.mjs';

const round = (v) => Math.round(v * 1000) / 1000;
const share = (a, b) => (b ? round(a / b) : null);
const camKey = (c) => `${c.zoom}|${c.lat}|${c.lon}`;

/** The lattice zoom name (bottom, middle, top) a zoom is nearest, within `tol`, or null (a pin's own zoom). */
export function latticeName(bz, drawing, zoom, tol = 0.12) {
  const b = bz.find((x) => String(x.id) === String(drawing));
  if (!b) return null;
  const list = [['bottom', b.bottom], ['middle', b.middle], ['top', b.top]];
  const best = list.reduce((a, c) => (Math.abs(c[1] - zoom) < Math.abs(a[1] - zoom) ? c : a));
  return Math.abs(best[1] - zoom) <= tol ? best[0] : null;
}

const entriesOf = (r) => (Array.isArray(r) ? r.flatMap(entriesOf) : r?.drawings ?? (r?.key ? [r] : []));

/**
 * The coverage record of a run. `records` are its measured record.json objects; `sheets`, `zooms`,
 * `stations` (stations.geojson), `pins` (pins.json's pins) and `history` (earlier coverage records,
 * any number of seeds) are the build's data. Cells are the grid's lattice at each band's three zooms.
 */
export function coverageFromRun({ records = [], sheets = {}, zooms, stations = { features: [] }, plan = null, pins = [], seed, viewport = 'phone-bars', history = [], made = new Date().toISOString() }) {
  const vp = VIEWPORTS[viewport], bz = zooms?.zooms ? bandZooms(bands(zooms, zooms.max ?? 16.6)) : [];
  // The whole lattice per drawing and zoom name.
  const lattice = {};
  for (const b of bz) {
    const sheet = sheets[b.id];
    if (!sheet) continue;
    const pts = contentPoints(sheet);
    lattice[b.id] = {};
    for (const [name, zoom] of [['bottom', b.bottom], ['middle', b.middle], ['top', b.top]]) lattice[b.id][name] = new Set(tiles(pts, zoom, vp).map((c) => `${c.i},${c.j}`));
  }
  // The build's own label stops per drawing, for a district-wide label denominator (not just what a view drew).
  const planStops = {};
  for (const l of plan?.labels ?? []) for (const s of l.stops ?? []) {
    if (!s.anchor || s.zoom == null) continue;
    (planStops[s.sheet] ??= []).push({ id: l.id, kind: l.kind, zoom: s.zoom, lon: s.anchor[0], lat: s.anchor[1] });
  }
  const stationTotal = new Set((stations.features ?? []).map((f) => String(f.properties?.id)).filter((x) => x !== 'undefined')).size;
  // A pin is measured in a theme when a record of that theme is its own view or its camera.
  const measuredPins = new Set(), pinThemes = new Map();
  for (const p of pins) {
    if (!p.view) continue;
    for (const r of records) {
      if (r.id !== `pin-${p.id}` && !(r.camera && camKey(r.camera.actual ?? r.camera.requested) === camKey(p.view))) continue;
      measuredPins.add(String(p.id));
      (pinThemes.get(String(p.id)) ?? pinThemes.set(String(p.id), new Set()).get(String(p.id))).add(r.theme ?? 'dark');
    }
  }
  const by = new Map();
  for (const r of records) {
    const theme = r.theme ?? 'dark', key = `${r.drawing}|${theme}`;
    const e = by.get(key) ?? by.set(key, {
      key, drawing: r.drawing, theme, seed, viewport, views: 0,
      cellSet: new Set(), zoomSets: { bottom: new Set(), middle: new Set(), top: new Set() },
      stationSet: new Set(), pinSet: new Set(),
      labels: { drawn: 0, measured: 0, byKind: {} },
    }).get(key);
    e.views++;
    const zoom = r.camera?.actual?.zoom ?? r.camera?.requested?.zoom;
    const name = zoom == null ? null : latticeName(bz, r.drawing, zoom);
    if (name && lattice[r.drawing]?.[name]) {
      const c = cellAt(r.camera?.actual?.lon ?? r.camera?.requested?.lon, r.camera?.actual?.lat ?? r.camera?.requested?.lat, zoom, vp), k = `${c.i},${c.j}`;
      if (lattice[r.drawing][name].has(k)) { e.cellSet.add(`${name}|${k}`); e.zoomSets[name].add(k); }
    }
    for (const m of r.marks ?? []) if (m.cls === 'station' && m.id != null) e.stationSet.add(String(m.id));
    for (const l of r.labels ?? []) {
      const k = l.cls ?? 'label', b = (e.labels.byKind[k] ??= { drawn: 0, measured: 0 });
      e.labels.drawn++; b.drawn++;
      if (l.stable !== false) { e.labels.measured++; b.measured++; }
    }
  }
  // Every drawing and theme gets a record, measured or not: a drawing the budget did not reach
  // has all its cells never measured, and dropping it would hide that from the cumulative count.
  for (const b of bz) for (const theme of [...new Set(records.map((r) => r.theme ?? 'dark'))].sort()) {
    const key = `${b.id}|${theme}`;
    if (!by.has(key)) by.set(key, { key, drawing: b.id, theme, seed, viewport, views: 0, cellSet: new Set(), zoomSets: { bottom: new Set(), middle: new Set(), top: new Set() }, stationSet: new Set(), pinSet: new Set(), labels: { drawn: 0, measured: 0, byKind: {} } });
  }
  const drawings = [...by.values()].sort((a, b) => Number(a.drawing) - Number(b.drawing) || String(a.theme).localeCompare(String(b.theme))).map((e) => {
    const total = Object.values(lattice[e.drawing] ?? {}).reduce((n, s) => n + s.size, 0);
    const pinTotal = pins.filter((p) => p.drawing != null && String(p.drawing) === String(e.drawing)).length;
    for (const p of pins) if (String(p.drawing) === String(e.drawing) && pinThemes.get(String(p.id))?.has(e.theme)) e.pinSet.add(String(p.id));
    const zoomsOut = {};
    for (const name of ['bottom', 'middle', 'top']) { const t = lattice[e.drawing]?.[name]?.size ?? 0, m = e.zoomSets[name].size; zoomsOut[name] = { total: t, measured: m, share: share(m, t) }; }
    // The plan's label stops this drawing covers, and how many fell in a measured cell.
    const stops = planStops[e.drawing] ?? [], band = bz.find((x) => String(x.id) === String(e.drawing));
    let measuredPlanned = 0;
    for (const s of stops) {
      const name = band ? latticeName(bz, e.drawing, s.zoom, 0.75) : null;
      if (!name) continue;
      const z = name === 'bottom' ? band.bottom : name === 'middle' ? band.middle : band.top;
      const c = cellAt(s.lon, s.lat, z, vp);
      if (e.zoomSets[name].has(`${c.i},${c.j}`)) measuredPlanned++;
    }
    return {
      key: e.key, drawing: e.drawing, theme: e.theme, seed: e.seed, viewport: e.viewport, views: e.views,
      cells: { total, measured: e.cellSet.size, share: share(e.cellSet.size, total), never: total - e.cellSet.size },
      stations: { total: stationTotal, measured: e.stationSet.size, share: share(e.stationSet.size, stationTotal) },
      labels: { planned: stops.length, measuredPlanned, share: stops.length ? share(measuredPlanned, stops.length) : share(e.labels.measured, e.labels.drawn), drawn: e.labels.drawn, measured: e.labels.measured, drawnShare: share(e.labels.measured, e.labels.drawn), byKind: e.labels.byKind },
      pins: { total: pinTotal, measured: e.pinSet.size, share: share(e.pinSet.size, pinTotal) },
      zooms: zoomsOut,
      measuredCells: [...e.cellSet].sort(), stationsMeasured: [...e.stationSet].sort(), pinsMeasured: [...e.pinSet].sort(),
    };
  });
  const doc = { version: 1, made, seed, viewport, drawings, pins: { total: pins.length, measured: measuredPins.size, share: share(measuredPins.size, pins.length) } };
  const merged = mergeCoverage([...history, doc]);
  for (const e of doc.drawings) {
    const m = merged.find((x) => x.key === e.key);
    if (m) { e.cells.cumulative = m.cells.measured; e.cells.never = m.cells.never; e.cells.cumulativeShare = m.cells.share; }
  }
  return doc;
}

/** Add coverage records (any seeds) up: measured cells, stations and pins are unions; labels add. */
export function mergeCoverage(records) {
  const by = new Map();
  for (const r of records) for (const e of entriesOf(r)) {
    const key = e.key ?? `${e.drawing}|${e.theme}`;
    const m = by.get(key) ?? by.set(key, { key, drawing: e.drawing, theme: e.theme, seeds: new Set(), cellSet: new Set(), stationSet: new Set(), pinSet: new Set(), views: 0, total: 0, stationTotal: 0, pinTotal: 0, labelsDrawn: 0, labelsMeasured: 0, labelsPlanned: 0, labelsMeasuredPlanned: 0 }).get(key);
    for (const s of e.seeds ?? [e.seed]) m.seeds.add(s);
    for (const c of e.measuredCells ?? []) m.cellSet.add(c);
    for (const s of e.stationsMeasured ?? []) m.stationSet.add(s);
    for (const p of e.pinsMeasured ?? []) m.pinSet.add(p);
    m.views += e.views ?? 0;
    m.total = Math.max(m.total, e.cells?.total ?? 0);
    m.stationTotal = Math.max(m.stationTotal, e.stations?.total ?? 0);
    m.pinTotal = Math.max(m.pinTotal, e.pins?.total ?? 0);
    m.labelsDrawn += e.labels?.drawn ?? 0; m.labelsMeasured += e.labels?.measured ?? 0;
    m.labelsPlanned += e.labels?.planned ?? 0; m.labelsMeasuredPlanned += e.labels?.measuredPlanned ?? 0;
  }
  return [...by.values()].map((m) => ({
    key: m.key, drawing: m.drawing, theme: m.theme, seeds: [...m.seeds].sort(), views: m.views,
    cells: { total: m.total, measured: m.cellSet.size, share: share(m.cellSet.size, m.total), never: m.total - m.cellSet.size },
    stations: { total: m.stationTotal, measured: m.stationSet.size, share: share(m.stationSet.size, m.stationTotal) },
    pins: { total: m.pinTotal, measured: m.pinSet.size, share: share(m.pinSet.size, m.pinTotal) },
    labels: { planned: m.labelsPlanned, measuredPlanned: m.labelsMeasuredPlanned, share: m.labelsPlanned ? share(m.labelsMeasuredPlanned, m.labelsPlanned) : share(m.labelsMeasured, m.labelsDrawn), drawn: m.labelsDrawn, measured: m.labelsMeasured, drawnShare: share(m.labelsMeasured, m.labelsDrawn) },
    measuredCells: [...m.cellSet].sort(), stationsMeasured: [...m.stationSet].sort(), pinsMeasured: [...m.pinSet].sort(),
  }));
}

/**
 * Measured-vs-drawn denominators by kind for the summary: labels by class, marks by class, lines by
 * class, over the records of this run. The totals are what these views drew, never the network.
 */
export function scopeFromRecords(records) {
  const labels = {}, marks = {}, lines = {};
  const bump = (o, k, measured) => { const b = (o[k] ??= { drawn: 0, measured: 0 }); b.drawn++; if (measured) b.measured++; };
  for (const r of records) {
    for (const l of r.labels ?? []) bump(labels, l.cls ?? 'label', l.stable !== false);
    for (const m of r.marks ?? []) bump(marks, m.cls ?? 'mark', true);
    for (const l of r.lines ?? []) bump(lines, l.cls ?? 'line', true);
  }
  return { views: records.length, drawings: new Set(records.map((r) => r.drawing)).size, themes: [...new Set(records.map((r) => r.theme))].sort(), labels, marks, lines, wholeNetwork: false, note: "Measured in this run's views only: a sample of the district, not the whole network." };
}

/** One line per drawing and theme, for the console: cells, stations, labels and pins measured. */
export function coverageLines(doc) {
  const pct = (v) => (v == null ? '-' : `${Math.round(v * 100)}%`);
  const labels = (e) => (e.labels.planned ? `${e.labels.measuredPlanned}/${e.labels.planned} planned (${pct(e.labels.share)}), ${e.labels.measured}/${e.labels.drawn} drawn` : `${e.labels.measured}/${e.labels.drawn} drawn (${pct(e.labels.drawnShare)})`);
  return doc.drawings.map((e) => `coverage d${e.drawing} ${e.theme} (seed ${e.seed}): cells ${e.cells.measured}/${e.cells.total} (${pct(e.cells.share)}), never ${e.cells.never}; stations ${e.stations.measured}/${e.stations.total} (${pct(e.stations.share)}), labels ${labels(e)}, pins ${e.pins.measured}/${e.pins.total} (${pct(e.pins.share)})`);
}

/** The scope as console lines: per kind, measured of drawn. */
export function scopeLines(s) {
  const one = (name, o) => Object.entries(o).sort((a, b) => a[0].localeCompare(b[0])).map(([k, b]) => `${name} ${k}: ${b.measured}/${b.drawn}`).join(', ');
  return [
    `measured this run (${s.views} views, drawings ${s.drawings}, ${s.themes.join(' and ')}): ${one('label', s.labels)}${Object.keys(s.marks).length ? `; ${one('mark', s.marks)}` : ''}${Object.keys(s.lines).length ? `; ${one('line', s.lines)}` : ''}`,
    s.note,
  ];
}
