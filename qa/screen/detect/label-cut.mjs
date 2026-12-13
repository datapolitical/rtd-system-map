// The screen edge cuts a network name. On views the page chose (picks) it is a fault; elsewhere the camera is
// ours and it is a note, counted per drawing by collect.
import { make, squash, targetOf } from './common.mjs';

export function labelCut(records, config) {
  const out = [];
  for (const rec of records) for (const lab of rec.labels) {
    if (!lab.cut || !config.cut.classes.includes(lab.cls)) continue;
    const chosen = rec.set === 'picks';
    out.push(make(rec, config, {
      kind: 'label-cut', rule: 'UI-02', level: chosen ? 'page-chosen' : 'edge', target: targetOf(rec, lab), severity: chosen ? 'fault' : 'note',
      text: `"${squash(lab.text)}" is cut by the ${lab.cut} edge${chosen ? ' on a view the page chose' : ''}.`,
      measure: { edge: lab.cut }, threshold: {}, box: lab.box, extra: { cls: lab.cls },
    }));
  }
  return out;
}
