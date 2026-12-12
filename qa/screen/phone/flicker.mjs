// flicker: something shown, then gone, then shown again as the rider zooms steadily one way (Dumont, Touya and Duchene: DTD17, DTD20,
// DTD23; survey faults 53 and 64). At one place the camera runs from the lowest to the highest zoom in steps; at each step the driver
// records which station names, route numbers and rail letters the page has placed (its rendered features, as the capture reads them).
//
// A thing is flickering when it is placed at one step, not placed at a later step although its place is still on the screen, and placed
// again at a step within `window` zoom of the first. A gap that covers every step of a whole drawing is not flicker: a thing gone for a
// drawing and back in the next is steady-presence's business. The kind is a note until a sample of its findings has been judged.
import { make } from '../detect/common.mjs';
import { toPx } from '../grid.mjs';
import { r2 } from './lib.mjs';

/** Is the position (lon, lat) inside the screen of `step` (its camera and the size), inset by `inset` css px? */
export function onScreen(step, size, lon, lat, inset = 12) {
  const [cx, cy] = toPx(step.lon, step.lat, step.zoom), [x, y] = toPx(lon, lat, step.zoom);
  const sx = x - cx + size.w / 2, sy = y - cy + size.h / 2;
  return sx >= inset && sx <= size.w - inset && sy >= inset && sy <= size.h - inset;
}

/** Shown-gone-shown runs in a series of steps. steps: [{zoom, drawing, lat, lon, items: [{key, cls, text, lon, lat}]}]. */
export function flickers(steps, size, { window = 1.0, inset = 12 } = {}) {
  const keys = new Map(); // key -> {item, at: [step indices present]}
  steps.forEach((s, i) => { for (const it of s.items) { const k = keys.get(it.key) ?? { item: it, at: [] }; k.at.push(i); k.item = it; keys.set(it.key, k); } });
  const drawingSteps = new Map();
  steps.forEach((s, i) => (drawingSteps.get(s.drawing) ?? drawingSteps.set(s.drawing, []).get(s.drawing)).push(i));
  const out = [];
  for (const [key, { item, at }] of keys) {
    const present = new Set(at);
    // For each pair of consecutive presences with a gap between, check the gap.
    for (let a = 0; a + 1 < at.length; a++) {
      const i = at[a], k = at[a + 1];
      if (k - i < 2) continue;
      if (steps[k].zoom - steps[i].zoom > window + 1e-9) continue;
      const gap = []; for (let g = i + 1; g < k; g++) gap.push(g);
      // Only steps where the thing's last place is still on the screen count as "gone".
      const seen = steps[i].items.find((x) => x.key === key) ?? item;
      const goneSteps = gap.filter((g) => !present.has(g) && onScreen(steps[g], size, seen.lon, seen.lat, inset));
      if (!goneSteps.length) continue;
      // A gap that takes in every step of some drawing is that drawing not having the thing.
      const wholeDrawing = [...drawingSteps].some(([, idx]) => idx.every((g) => goneSteps.includes(g)));
      if (wholeDrawing) continue;
      out.push({ key, cls: item.cls, text: item.text, from: steps[i].zoom, to: steps[k].zoom, goneAt: goneSteps.map((g) => steps[g].zoom), drawings: [...new Set([steps[i].drawing, ...gap.map((g) => steps[g].drawing), steps[k].drawing])] });
    }
  }
  return out;
}

export function flicker(records, config) {
  const W = config.phone.flicker.window, out = [];
  for (const rec of records) {
    const f = rec.phone?.flicker;
    if (!f) continue;
    for (const x of flickers(f.steps, rec.size, { window: W })) {
      out.push(make(rec, config, { kind: 'flicker', rule: 'DTD23', level: x.cls, target: `${f.place}:${x.key}:${x.from}`.slice(0, 100), severity: 'note',
        text: `${x.cls === 'name' ? 'The station name' : x.cls === 'letter' ? 'The rail letter' : 'The route number'} "${x.text}" is shown at zoom ${x.from}, gone at ${x.goneAt.map(r2).join(', ')} although its place is on screen, and shown again at ${x.to}.`,
        measure: { from: x.from, to: x.to, gone: x.goneAt.length }, threshold: { windowZoom: W }, extra: { place: f.place, drawings: x.drawings, goneAt: x.goneAt, item: x.text } }));
    }
  }
  return out;
}
