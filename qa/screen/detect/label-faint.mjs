// Text under 3:1 against what is around it. Classes that are grey by design (freeway shields) get one finding per class.
import { isBasemap, make, squash, targetOf } from './common.mjs';

export function labelFaint(records, config) {
  const out = [], perClass = new Map();
  for (const rec of records) for (const lab of rec.labels) {
    if (!lab.stable || lab.px < config.covered.minPx || lab.faint < config.faint.share) continue;
    if (config.faint.skipClasses.includes(lab.cls) || lab.hidden >= config.faint.hiddenSkip) continue;
    if (Math.max(0, ...(lab.under ?? []).map((u) => u.share)) >= config.faint.underSkip) continue;
    // Muted street names are the basemap's style; only the ones drawn too small to read as well as faint are findings.
    if (config.faint.tinyOnly.includes(lab.cls) && Math.min(lab.box[2], lab.box[3]) > config.faint.tinyPx) continue;
    const f = {
      kind: 'label-faint', rule: 'LB-11', severity: isBasemap(lab, config) ? 'note' : 'fault', box: lab.box, extra: { cls: lab.cls },
      measure: { faint: lab.faint }, threshold: { faint: config.faint.share },
    };
    if (config.faint.perClass.includes(lab.cls)) {
      const have = perClass.get(lab.cls);
      const next = { rec, f: { ...f, target: `class:${lab.cls}`, text: `${Math.round(lab.faint * 100)}% of the text pixels of the ${lab.cls} labels measure under 3:1 against their ground.` }, count: (have?.count ?? 0) + 1 };
      if (!have || lab.faint > have.f.measure.faint) perClass.set(lab.cls, next); else have.count++;
      continue;
    }
    out.push(make(rec, config, { ...f, target: targetOf(rec, lab), text: `${Math.round(lab.faint * 100)}% of the text pixels of "${squash(lab.text) || lab.cls}" measure under 3:1 against what is around them.` }));
  }
  for (const { rec, f, count } of perClass.values()) out.push(make(rec, config, { ...f, measure: { ...f.measure, shields: count } }));
  return out;
}
