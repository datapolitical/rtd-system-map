// chrome-faint: a control's text is under 4.5:1. chrome-covers: the controls cover more than a set share of the
// screen or sit over its middle third; the share is reported per viewport.
import { make } from './common.mjs';

export function chromeFaint(records, config) {
  const out = [];
  for (const rec of records) for (const c of rec.controls) for (const t of c.texts ?? []) {
    if (t.ratio == null || t.ratio >= config.chrome.faintRatio) continue;
    out.push(make(rec, config, {
      kind: 'chrome-faint', rule: 'UI-03', target: `${c.sel}:${String(t.text).slice(0, 24)}`,
      text: `"${t.text}" in ${c.sel} has contrast ${t.ratio.toFixed(1)}:1, under ${config.chrome.faintRatio}:1.`,
      measure: { ratio: t.ratio, fg: t.fg, bg: t.bg }, threshold: { ratio: config.chrome.faintRatio }, box: t.box,
    }));
  }
  return out;
}

/** Share of the screen covered by the union of boxes (4 px cells). */
export function coveredShare(boxes, w, h, cell = 4) {
  const nx = Math.ceil(w / cell), ny = Math.ceil(h / cell), g = new Uint8Array(nx * ny);
  for (const b of boxes) for (let y = Math.max(0, Math.floor(b[1] / cell)); y < Math.min(ny, Math.ceil((b[1] + b[3]) / cell)); y++) for (let x = Math.max(0, Math.floor(b[0] / cell)); x < Math.min(nx, Math.ceil((b[0] + b[2]) / cell)); x++) g[y * nx + x] = 1;
  let n = 0; for (const v of g) n += v;
  return n / g.length;
}

export function chromeCovers(records, config) {
  const out = [];
  for (const rec of records) {
    const { w, h } = rec.size, share = coveredShare(rec.controls.map((c) => c.box), w, h);
    const [m0, m1] = config.chrome.middle;
    const over = rec.controls.filter((c) => c.box[1] < h * m1 && c.box[1] + c.box[3] > h * m0).map((c) => c.sel);
    if (share <= config.chrome.covers && !over.length) continue;
    out.push(make(rec, config, {
      kind: 'chrome-covers', rule: 'UI-04', target: `controls@${rec.viewport}`, level: share > config.chrome.covers ? 'share' : 'middle',
      text: `Controls cover ${Math.round(share * 100)}% of the ${rec.viewport} screen${over.length ? `; ${over.join(', ')} sit over the middle third` : ''}.`,
      measure: { share: Math.round(share * 1000) / 1000, middle: over }, threshold: { covers: config.chrome.covers }, box: null,
    }));
  }
  return out;
}
