// The pure parts of the no-browser suite (qa/screen/data-checks.mjs): one finding key, the summary, the data pins'
// score, and the difference from a saved baseline. No file or network access here, so tests run them on small
// saved findings.

const count = (list, fn) => { const o = {}; for (const f of list) { const k = fn(f); o[k] = (o[k] ?? 0) + 1; } return o; };

/** A stable key for one fault across runs and across families: family | kind | drawing | theme | target. */
export const keyOf = (family, f) => [family, f.kind, f.drawing ?? '-', f.theme ?? '-', f.target ?? '-'].join('|');

/** One family's raw findings into the suite's shape: its family, the suite key, a severity; duplicates of a key merged (count). */
export function normalise(family, raw) {
  const byKey = new Map();
  for (const f of raw) {
    const key = keyOf(family, f);
    const seen = byKey.get(key);
    if (seen) { seen.count += 1; if (f.severity === 'fault') seen.severity = 'fault'; continue; }
    byKey.set(key, { ...f, family, key, severity: f.severity === 'fault' ? 'fault' : 'note', count: 1 });
  }
  return [...byKey.values()];
}

/** Counts by family, kind, drawing and severity, with the run time and peak memory of each family. */
export function summarise(findings, families) {
  const sev = (list) => ({ fault: list.filter((f) => f.severity === 'fault').length, note: list.filter((f) => f.severity !== 'fault').length });
  const group = (fn) => Object.fromEntries(Object.entries(Object.groupBy(findings, fn)).map(([k, v]) => [k, sev(v)]));
  const peak = Object.entries(families).filter(([, r]) => r.peakRssMB != null).sort((a, b) => b[1].peakRssMB - a[1].peakRssMB)[0];
  return {
    total: findings.length, ...sev(findings),
    failed: Object.entries(families).filter(([, r]) => r.status !== 'ok').map(([id]) => id),
    families: Object.fromEntries(Object.entries(families).map(([id, r]) => [id, { ...r, ...sev(findings.filter((f) => f.family === id)) }])),
    peakFamily: peak ? { family: peak[0], peakRssMB: peak[1].peakRssMB } : null,
    byKind: group((f) => f.kind), byDrawing: group((f) => String(f.drawing ?? '-')), bySeverity: sev(findings),
  };
}

/**
 * A plant's findings, marked so its pin matches them and not a real fault of the same kind:
 * each finding the planted run has and the clean run does not carries evidence.plant.
 * (A finding both runs have is not the plant's, whatever its kind or target.)
 */
export const markPlant = (planted, clean, plant) => {
  const cleanKeys = new Set(clean.map((f) => f.key));
  return planted.map((f) => (cleanKeys.has(f.key) ? f : { ...f, evidence: { ...f.evidence, plant } }));
};

/** Does a finding fit a pin's `match`? kind, drawing (one or a list), near { lat, lon, km } of the finding's view, theme, severity, a target regex, a measure condition { path, lt|gt }, and evidence { field: value } (a plant's own mark). */
export function fits(match, f) {
  if (match.kind && f.kind !== match.kind) return false;
  if (match.drawing != null && ![match.drawing].flat().map(String).includes(String(f.drawing))) return false;
  if (match.near) {
    const { lat, lon, km } = match.near, v = f.view;
    if (v?.lat == null) return false;
    // Flat-earth distance, good to a few metres over a few km.
    if (Math.hypot((v.lat - lat) * 111.2, (v.lon - lon) * 111.2 * Math.cos((lat * Math.PI) / 180)) > km) return false;
  }
  if (match.theme && f.theme !== match.theme) return false;
  if (match.severity && f.severity !== match.severity) return false;
  if (match.target) { const re = new RegExp(match.target, 'i'); if (!re.test(String(f.target)) && !re.test(String(f.text ?? ''))) return false; }
  if (match.sub && f.sub !== match.sub) return false;
  // A plant names itself in the finding's evidence, so its pin matches that one fault and not a real one of the same kind.
  if (match.evidence) for (const [k, v] of Object.entries(match.evidence)) if (f.evidence?.[k] !== v) return false;
  if (match.measure) {
    const v = match.measure.path.split('.').reduce((o, k) => o?.[k], f.measure);
    if (typeof v !== 'number') return false;
    if (match.measure.lt != null && !(v < match.measure.lt)) return false;
    if (match.measure.gt != null && !(v > match.measure.gt)) return false;
  }
  return true;
}

/**
 * Score the data pins. `findings` are the suite's findings (without plants); `plants` is { id: { planted, clean } } from the
 * plant run. A pin expects `found` (default) or `absent` ("not here"). Results: found, missed, raised (a fault where a pin says
 * not here), not run (its family was not run or failed).
 */
export function scoreDataPins({ pins, findings, plants = {}, ran, failed = [] }) {
  const rows = pins.map((pin) => {
    const row = { id: pin.id, family: pin.family, expect: pin.expect ?? 'found', result: null, count: 0 };
    if (!ran.has(pin.family) || failed.includes(pin.family)) { row.result = 'not run'; return row; }
    if (pin.plant) {
      const p = plants[pin.plant];
      if (!p) { row.result = 'not run'; return row; }
      row.count = p.planted.filter((f) => fits(pin.match, f)).length;
      row.cleanCount = p.clean.filter((f) => fits(pin.match, f)).length;
      row.result = row.count && !row.cleanCount ? 'found' : row.count ? 'missed (also in the clean run)' : 'missed';
      return row;
    }
    // A "not here" pin looks for faults only: a note does not count as raising it.
    const hits = findings.filter((f) => f.family === pin.family && fits(pin.match, f) && (row.expect === 'found' || f.severity === 'fault'));
    row.count = hits.length;
    row.result = row.expect === 'absent' ? (hits.length ? 'raised' : 'clean') : hits.length ? 'found' : 'missed';
    return row;
  });
  const n = (r) => rows.filter((x) => x.result === r).length;
  const judged = rows.filter((r) => r.result !== 'not run');
  const summary = { pins: rows.length, judged: judged.length, found: n('found'), clean: n('clean'), missed: judged.filter((r) => r.result.startsWith('missed')).length, raised: n('raised'), notRun: n('not run') };
  summary.ok = summary.missed === 0 && summary.raised === 0;
  return { summary, rows };
}

/** The keys of today's faults (notes left out). Only these go in the baseline. */
export const faultKeys = (findings) => [...new Set(findings.filter((f) => f.severity === 'fault').map((f) => f.key))].sort();

/**
 * New and gone faults against a saved baseline { keys }. A family that was not run or failed is not compared: its keys are
 * neither new nor gone (listed in `notCompared`).
 */
export function diffBaseline({ findings, baseline, ran, failed = [] }) {
  const comparable = (family) => ran.has(family) && !failed.includes(family);
  const familyOf = (key) => key.split('|')[0];
  const now = new Map(findings.filter((f) => f.severity === 'fault').map((f) => [f.key, f]));
  const then = new Set(baseline.keys);
  return {
    new: [...now.values()].filter((f) => !then.has(f.key) && comparable(f.family)).map((f) => ({ key: f.key, text: f.text })),
    gone: [...then].filter((k) => !now.has(k) && comparable(familyOf(k))),
    notCompared: [...new Set([...ran].filter((f) => !comparable(f)).concat(failed))].sort(),
  };
}

/** The job summary: pin score, the families, then new and gone faults. Markdown, short. */
export function reportMarkdown({ summary, pins, changes = null, seconds = null }) {
  const L = [];
  L.push('## Screen checks without a browser');
  const fam = Object.entries(summary.families).map(([id, r]) => `| ${id} | ${r.status} | ${r.fault} | ${r.note} | ${r.seconds ?? '-'} s | ${r.peakRssMB ?? '-'} MB |`);
  L.push('', '| family | status | faults | notes | time | peak memory |', '|---|---|--:|--:|--:|--:|', ...fam);
  if (seconds != null) L.push('', `Run time ${seconds} s.`);
  const s = pins.summary;
  L.push('', `**Data pins:** ${s.found} found, ${s.clean} clean (of ${s.pins}); ${s.missed} missed, ${s.raised} raised where a pin says not here, ${s.notRun} not run.`);
  for (const r of pins.rows.filter((x) => !['found', 'clean'].includes(x.result))) L.push(`- ${r.id}: ${r.result}`);
  if (changes) {
    L.push('', `**New faults since the baseline: ${changes.new.length}.**`, ...changes.new.map((c) => `- ${c.key}: ${c.text ?? ''}`.trimEnd()));
    L.push('', `**Faults gone: ${changes.gone.length}.**`, ...changes.gone.map((k) => `- ${k}`));
    if (changes.notCompared.length) L.push('', `Not compared (not run or failed): ${changes.notCompared.join(', ')}.`);
  }
  return L.join('\n') + '\n';
}
