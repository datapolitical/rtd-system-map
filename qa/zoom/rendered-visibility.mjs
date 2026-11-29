// Viewport-level rendered-symbol comparison. This answers only whether the
// named street appears in each queried viewport, not whether the same symbol
// instance persisted or where MapLibre placed its glyphs.
const normalize = (value) => String(value ?? '').replace(/\s+/g, ' ').trim().toLocaleLowerCase('en-US');

export function renderedStreetVisibility(frame, name) {
  const wanted = normalize(name);
  if (!wanted || !Array.isArray(frame?.features)) throw new Error('Expected a street name and rendered features');
  return frame.features.filter((feature) => {
    const layer = feature.layer ?? '', p = feature.properties ?? feature;
    if (/^(bus-street|picked-street)-/.test(layer)) return normalize(p.label) === wanted;
    if (/^(bus-number|picked-number)-/.test(layer)) return normalize(p.street) === wanted;
    return false;
  }).map((feature) => ({ layer: feature.layer, label: (feature.properties ?? feature).label,
    street: (feature.properties ?? feature).street }));
}

export function compareRenderedStreet(before, after, name) {
  if (!Number.isFinite(before?.zoom) || !Number.isFinite(after?.zoom) || after.zoom <= before.zoom
    || !Array.isArray(before.at) || !Array.isArray(after.at) || before.at.length !== 2 || after.at.length !== 2
    || before.at.some((v, i) => !Number.isFinite(v) || !Number.isFinite(after.at[i]) || Math.abs(v - after.at[i]) > 1e-5)) {
    throw new Error('Expected closer zooms at the same camera');
  }
  const first = renderedStreetVisibility(before, name);
  const second = renderedStreetVisibility(after, name);
  return { name, before: first.length, after: second.length,
    result: !first.length ? 'not-observed-before' : !second.length ? 'disappeared-from-viewport'
      : first.length > 1 || second.length > 1 ? 'ambiguous-instances' : 'visible-in-both' };
}

export function compareCapturedStreets(capture, cases) {
  if (!Array.isArray(capture?.symbols) || !Array.isArray(cases)) throw new Error('Expected symbol inventories and comparison cases');
  const frames = new Map(capture.symbols.map((frame) => [frame.id, frame]));
  if (frames.size !== capture.symbols.length) throw new Error('Duplicate capture IDs');
  return cases.map(({ name, before, after }) => {
    const a = frames.get(before), b = frames.get(after);
    if (!a || !b || before.split('-')[0] !== after.split('-')[0]) throw new Error(`Missing or mismatched theme for ${before}/${after}`);
    return { beforeCapture: before, afterCapture: after, ...compareRenderedStreet(a, b, name) };
  });
}
