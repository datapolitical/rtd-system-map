// Rules that stand in for the sweep's questions about controls (look/models.md, section "Rules before models"): the model was to be asked
// "can a rider tell what each control does" and "do the controls sit where a thumb needs to move the map". Both are measured from the record.
//   control-unnamed: a control the page draws has no accessible name and no text, so a screen reader and a rider both get nothing.
//   thumb-reach: a control whose centre is in the top `reachTop` share of the screen, where a thumb held low on the phone does not reach
//                (the usual one-handed thumb-zone picture; a rule of thumb, not a measured standard, so a note whatever the share).
// Both are notes: neither has been rated against a person's judgement.
import { make } from './common.mjs';

export function controlUnnamed(records, config) {
  const out = [];
  for (const rec of records) for (const c of rec.controls ?? []) {
    const name = String(c.name ?? '').trim();
    if (name || (c.texts ?? []).some((t) => String(t.text ?? '').trim())) continue;
    out.push(make(rec, config, {
      kind: 'control-unnamed', rule: 'WCAG 4.1.2 (name, role, value)', severity: 'note', target: c.sel,
      text: `The control ${c.sel} has no name and no text.`, measure: { box: c.box }, threshold: {}, box: c.box,
    }));
  }
  return out;
}

export function thumbReach(records, config) {
  const out = [], top = config.controls?.reachTop ?? 0.25;
  for (const rec of records) {
    const { h } = rec.size;
    for (const c of rec.controls ?? []) {
      if (String(c.sel).includes('credit') || c.box[3] < 24) continue; // a footnote line is not something a thumb needs to reach
      const cy = c.box[1] + c.box[3] / 2, share = cy / h;
      if (share >= top) continue;
      out.push(make(rec, config, {
        kind: 'thumb-reach', rule: 'one-handed thumb zone', severity: 'note', target: c.sel, level: 'top',
        text: `The control ${c.sel} sits in the top ${Math.round(top * 100)}% of the ${rec.viewport} screen (its centre is at ${Math.round(share * 100)}%).`,
        measure: { share: Math.round(share * 1000) / 1000, box: c.box }, threshold: { reachTop: top }, box: c.box,
      }));
    }
  }
  return out;
}
