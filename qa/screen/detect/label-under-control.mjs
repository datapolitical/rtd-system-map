// A control hides or dims a tenth or more of a label's text below 3:1 (measured from the rider's picture).
import { make, squash, targetOf } from './common.mjs';

export function labelUnderControl(records, config) {
  const out = [];
  for (const rec of records) for (const lab of rec.labels) {
    if (!lab.stable || !(lab.hidden >= config.control.hidden)) continue;
    // A box with no attached text is not a name the rider sees: the page dropped it (namesOffChrome,
    // public/js/sheets/main.js), or it is an icon. Only a drawn, named label can be partly hidden.
    if (!squash(lab.text)) continue;
    const under = [...(lab.under ?? [])].sort((a, b) => b.share - a.share)[0];
    out.push(make(rec, config, {
      kind: 'label-under-control', rule: 'UI-01', target: targetOf(rec, lab), severity: config.control.faultClasses.includes(lab.cls) ? 'fault' : 'note',
      text: `${Math.round(lab.hidden * 100)}% of "${squash(lab.text) || lab.cls}" is hidden by ${under?.sel ?? 'a control'}.`,
      measure: { hidden: lab.hidden, control: under?.sel ?? null, underShare: under?.share ?? null }, threshold: { hidden: config.control.hidden },
      box: lab.box, extra: { cls: lab.cls },
    }));
  }
  return out;
}
