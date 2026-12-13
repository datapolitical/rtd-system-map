// Shared by the detectors: finding shape, label keys, positions. Pure.
import { toPx, fromPx } from '../grid.mjs';

export const squash = (t) => String(t ?? '').replace(/\s+/g, ' ').trim();

/** The geographic position of a css-px point of a record's view. */
export function geoOf(rec, x, y) {
  const c = rec.camera?.actual ?? rec.camera?.requested;
  if (!c) return null;
  const [cx, cy] = toPx(c.lon, c.lat, c.zoom);
  const [lon, lat] = fromPx(cx + (x - rec.size.w / 2), cy + (y - rec.size.h / 2), c.zoom);
  return { lat, lon };
}

/** A label's stable target: its station id or its text, with a coarse position when it has neither or is not unique. */
export function targetOf(rec, lab) {
  const t = squash(lab.text);
  if (lab.id != null) return `${t || lab.cls}#${lab.id}`;
  const g = geoOf(rec, lab.box[0] + lab.box[2] / 2, lab.box[1] + lab.box[3] / 2);
  const at = g ? `@${(Math.round(g.lat * 50) / 50).toFixed(2)},${(Math.round(g.lon * 50) / 50).toFixed(2)}` : '';
  return `${lab.cls}:${t || '?'}${at}`;
}

export const isBasemap = (lab, config) => config.basemapClasses.includes(lab.cls);

export function viewOf(rec) {
  const c = rec.camera?.actual ?? rec.camera?.requested ?? {};
  return { id: rec.id, zoom: c.zoom, lat: c.lat, lon: c.lon };
}

/** One finding. `base` carries what every finding of a record shares. */
export function make(rec, config, f) {
  const view = viewOf(rec);
  const drawing = rec.drawing ?? null;
  const key = `${f.kind}|${drawing}|${f.target}`;
  const q = rec.theme ? `?theme=${rec.theme}` : '';
  return {
    kind: f.kind, rule: f.rule, level: f.level ?? null, drawing, theme: rec.theme, viewport: rec.viewport, target: f.target, key,
    severity: f.severity ?? 'fault', text: f.text, measure: f.measure ?? {}, threshold: f.threshold ?? {}, view, box: f.box ?? null,
    set: rec.set ?? null, crop: `crops/${cropName(key)}.png`,
    link: `${config.link?.origin ?? ''}/${q}#${view.zoom?.toFixed?.(2) ?? view.zoom}/${view.lat?.toFixed?.(5) ?? view.lat}/${view.lon?.toFixed?.(5) ?? view.lon}`,
    ...(f.extra ?? {}),
  };
}
export const cropName = (key) => key.replace(/[^A-Za-z0-9._#@,-]+/g, '_').slice(0, 120);
