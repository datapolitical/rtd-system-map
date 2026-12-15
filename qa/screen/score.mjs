// Scoring: pins.json, plants and controls against the detectors. Per pin: found, missed, or not this stage's kind.
// Per plant: found by the right kind, and gone in the clean run. Controls: not-a-fault pins and labels judged clean must raise nothing.
//   node qa/screen/score.mjs --pins DIR [--plants DIR] [--out score.json] [--strict]
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { detectAll, DETECTORS } from './detect/index.mjs';
import { squash } from './detect/common.mjs';
import { loadConfig, loadRecords } from './inputs.mjs';

const norm = (s) => squash(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const same = (a, b) => Math.abs(a - b) < 1e-3;

/** The records of a pin's view (its camera and theme). */
export function recordsOfPin(pin, records) {
  const v = pin.view;
  const at = (zoom) => records.filter((r) => r.theme === (v.theme ?? 'dark') && r.camera?.requested && same(r.camera.requested.zoom, zoom) && same(r.camera.requested.lat, v.lat) && same(r.camera.requested.lon, v.lon));
  const out = at(v.zoom);
  // A neighbouring-zoom pin (label-jump) is judged on both of its cameras.
  if (pin.pair) for (const r of at(pin.pair.zoom)) if (!out.includes(r)) out.push(r);
  return out;
}

/** Does a finding of the pin's kind belong to one of the pin's targets? Returns the target it names, or null. */
export function targetHit(pin, f) {
  const names = (pin.targets ?? []).map(norm);
  const text = norm(f.text), tgt = norm(f.target);
  for (const n of names) if (n && (text.includes(n) || tgt.includes(n))) return n;
  if (!names.length) {
    // No named targets: the pin's own words say which names (e.g. "Lincoln and RidgeGate Parkway under the attribution").
    const words = norm(pin.target ?? '');
    const quoted = [...String(f.text).matchAll(/"([^"]+)"/g)].map((m) => norm(m[1]));
    return quoted.find((q) => q && words.includes(q)) ?? null;
  }
  return null;
}

const POINT_KINDS = ['end-detached', 'line-wobble', 'line-gap', 'mark-covered', 'mark-off-line', 'number-rotated', 'number-sparse'];

/** The records of a pin's phone screenshot view (`shot-N`). */
export function recordsOfShot(pin, records) { return pin.shot ? records.filter((r) => r.id === pin.shot && r.theme === 'dark') : []; }

/** One pin against the findings of the records of one view. `own` = the pin's own camera (its `notReproduced` names are skipped); the shot's view is judged on every name. */
function judgePin(pin, recs, raw, own) {
  const row = { id: pin.id, kind: pin.kind, status: pin.status, drawing: pin.drawing, result: null, targets: [] };
  if (!DETECTORS[pin.kind]) { row.result = 'not this stage'; return row; }
  if (!recs.length) { row.result = 'no record'; return row; }
  const ids = new Set(recs.map((r) => `${r.theme}|${r.id}`));
  const mine = raw.filter((f) => f.kind === pin.kind && ids.has(`${f.theme}|${f.view.id}`));
  if (pin.status === 'not-a-fault') { row.result = mine.length ? 'false alarm' : 'clean'; return row; }
  if (POINT_KINDS.includes(pin.kind)) {
    const m = pin.route ? mine.filter((f) => f.route === pin.route) : mine;
    row.result = m.length ? 'found' : 'missed';
    return row;
  }
  const skip = new Set(own ? (pin.notReproduced ?? []).map(norm) : []);
  const wanted = (pin.targets ?? []).map(norm).filter((t) => !skip.has(t));
  if (skip.size) row.notReproduced = [...skip];
  if (pin.targets?.length && !wanted.length) { row.result = 'not reproduced'; return row; }
  if (pin.kind === 'names-uneven') {
    // The finding lists named stations outranked by unnamed ones; the pin names stations seen named while neighbours were not.
    for (const t of wanted) row.targets.push({ target: t, found: mine.some((f) => (f.measure.outranked ?? []).some((o) => norm(o.named).includes(t) || o.unnamed.some((u) => norm(u).includes(t)))) });
    row.result = !mine.length ? 'missed' : row.targets.every((t) => t.found) ? 'found' : 'found (partly)';
  } else if (wanted.length) {
    for (const t of wanted) row.targets.push({ target: t, found: mine.some((f) => targetHit(pin, f) === t) });
    row.result = row.targets.every((t) => t.found) ? 'found' : row.targets.some((t) => t.found) ? 'found (partly)' : 'missed';
  } else row.result = mine.some((f) => targetHit(pin, f)) ? 'found' : 'missed';
  return row;
}

/** Each pin on its own view (`result`) and, when it names a phone screenshot, on that view too (`shotResult`). */
export function scorePins({ pins, records, raw }) {
  return pins.map((pin) => {
    const row = judgePin(pin, recordsOfPin(pin, records), raw, true);
    if (pin.shot) {
      const sr = judgePin(pin, recordsOfShot(pin, records), raw, false);
      row.shot = pin.shot; row.shotResult = sr.result; row.shotTargets = sr.targets;
    }
    return row;
  });
}

/** Does a finding of a plant's kind name what was planted? */
export function plantHit(plant, planted, f) {
  if (f.kind !== plant.kind) return false;
  if (planted.route) return f.route === planted.route && (planted.id == null || f.station == null || f.station === planted.id);
  if (planted.control) return plant.kind === 'chrome-covers' ? (f.measure.middle ?? []).includes(planted.control) : f.target.startsWith(planted.control);
  if (planted.id != null && planted.text != null) {
    const t = norm(planted.text), o = planted.otherText ? norm(planted.otherText) : null;
    return f.target.endsWith(`#${planted.id}`) || norm(f.target).includes(t) || norm(f.text).includes(t) || Boolean(o && norm(f.text).includes(o));
  }
  return true;
}

export function scorePlants({ plants, records, raw }) {
  const rows = [];
  for (const plant of plants) {
    const cleanId = plant.cam === 'line' ? 'clean-line' : 'clean';
    const clean = records.find((r) => r.id === cleanId);
    const cleanRaw = clean ? raw.filter((f) => f.view.id === cleanId && f.theme === clean.theme) : [];
    const rec = records.find((r) => r.id === plant.id);
    const row = { id: plant.id, kind: plant.kind, planted: rec?.plant ?? null, found: false, goneWithout: null };
    if (rec) {
      const mine = raw.filter((f) => f.view.id === plant.id && f.theme === rec.theme);
      row.found = mine.some((f) => plantHit(plant, rec.plant ?? {}, f));
      row.goneWithout = !cleanRaw.some((f) => plantHit(plant, rec.plant ?? {}, f));
      row.otherKinds = [...new Set(mine.filter((f) => f.kind !== plant.kind && !cleanRaw.some((c) => c.key === f.key)).map((f) => f.kind))];
    }
    rows.push(row);
  }
  return rows;
}

/** Controls: labels that read clean (ink 0.95+, nothing over, under or cut) must raise no covered or faint finding. */
export function scoreControls({ records, raw }) {
  let labels = 0;
  const raised = [];
  for (const rec of records) for (const lab of rec.labels) {
    if (!lab.stable || lab.ink < 0.95 || lab.hidden > 0 || lab.cut || (lab.overlaps ?? []).length) continue;
    labels++;
    const hit = raw.filter((f) => ['label-covered', 'label-faint'].includes(f.kind) && f.view.id === rec.id && f.theme === rec.theme && f.box && lab.box.every((v, i) => Math.abs(v - f.box[i]) < 0.01));
    for (const f of hit) raised.push({ view: rec.id, theme: rec.theme, label: lab.key, kind: f.kind, text: f.text });
  }
  return { labels, raised };
}

export function table(rows, cols) {
  const w = cols.map((c) => Math.max(c.length, ...rows.map((r) => String(r[c] ?? '').length)));
  const line = (r) => cols.map((c, i) => String(r[c] ?? '').padEnd(w[i])).join('  ');
  return [line(Object.fromEntries(cols.map((c) => [c, c]))), ...rows.map(line)].join('\n');
}

export async function score({ pinsDir, plantsDir, out, strict = false, quiet = false, fixture = null }) {
  const pins = JSON.parse(await readFile(new URL('./pins.json', import.meta.url), 'utf8')).pins;
  const config = fixture?.config ?? await loadConfig();
  const records = fixture?.records ?? (pinsDir ? await loadRecords(pinsDir) : []);
  const raw = detectAll(records, config);
  const pinRows = scorePins({ pins, records, raw });
  const controls = scoreControls({ records, raw });
  const res = { pins: pinRows, controls: { labels: controls.labels, raised: controls.raised.length, list: controls.raised.slice(0, 20) } };
  if (plantsDir) {
    const { PLANTS } = await import('./plant.mjs');
    const prec = await loadRecords(plantsDir);
    res.plants = scorePlants({ plants: PLANTS, records: prec, raw: detectAll(prec, config) });
  }
  const det = pinRows.filter((r) => DETECTORS[r.kind] && r.status !== 'not-a-fault' && r.result !== 'not reproduced');
  res.summary = { pinsJudged: det.length, found: det.filter((r) => r.result === 'found').length, partly: det.filter((r) => r.result === 'found (partly)').length, missed: det.filter((r) => r.result === 'missed').length, notReproduced: pinRows.filter((r) => r.result === 'not reproduced').length, notThisStage: pinRows.filter((r) => r.result === 'not this stage').length };
  const shotRows = pinRows.filter((r) => r.shot && DETECTORS[r.kind] && r.status !== 'not-a-fault' && r.shotResult !== 'no record');
  res.summary.shot = { pinsJudged: shotRows.length, found: shotRows.filter((r) => r.shotResult === 'found').length, partly: shotRows.filter((r) => r.shotResult === 'found (partly)').length, missed: shotRows.filter((r) => r.shotResult === 'missed').length };
  res.ok = det.every((r) => r.result === 'found') && !controls.raised.length && (!res.plants || res.plants.every((p) => p.found && p.goneWithout));
  if (!quiet) {
    console.log(table(pinRows.map((r) => ({ ...r, targets: r.targets.map((t) => `${t.found ? '+' : '-'}${t.target.slice(0, 14)}`).join(' ') })), ['id', 'kind', 'status', 'result', 'shot', 'shotResult', 'targets']));
    console.log(`on the phone screenshots' own cameras: ${res.summary.shot.pinsJudged} pins judged; found ${res.summary.shot.found}, partly ${res.summary.shot.partly}, missed ${res.summary.shot.missed}`);
    console.log(`\npins this stage can judge: ${res.summary.pinsJudged}; found ${res.summary.found}, partly ${res.summary.partly}, missed ${res.summary.missed}; not reproduced here: ${res.summary.notReproduced}; not this stage's kind: ${res.summary.notThisStage}`);
    console.log(`controls: ${controls.labels} clean labels, ${controls.raised.length} raised a finding`);
    if (res.plants) console.log('\n' + table(res.plants.map((p) => ({ ...p, planted: JSON.stringify(p.planted ?? '').slice(0, 40) })), ['id', 'kind', 'found', 'goneWithout', 'planted']));
  }
  if (out) await writeFile(out, JSON.stringify(res, null, 1));
  if (strict && !res.ok) process.exitCode = 1;
  return res;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const a = process.argv.slice(2), get = (k) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : null; };
  score({ pinsDir: get('--pins'), plantsDir: get('--plants'), out: get('--out') ?? 'score.json', strict: a.includes('--strict') }).catch((e) => { console.error(e); process.exit(1); });
}
