// Stability and interaction faults: the kinds the settled-frame checks cannot
// see, scored the recall way (qa/recall/README.md, "The stability tier").
//
// Each kind gets a clean control and a deliberately induced fault written in
// the shape a real run records: a flicker series, a moved-vs-linked pair of
// screen records, a label run either side of a pan, a zoom-handoff frame log,
// and a burst of zoom-button taps. The detector must find the induced fault
// and raise nothing on the clean control. A kind whose evidence needs a real
// GPU is listed unmeasured with its reason instead of being faked.
//
// The detectors are the page's own pure functions where they already exist
// (flicker, arrival); the rest are small pure functions here, and each says
// which browser check records the same thing in a real run.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { flickers } from '../screen/phone/flicker.mjs';
import { differences } from '../screen/arrival.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SIZE = { w: 402, h: 654 };

// ---- 1. flicker (qa/screen/phone/flicker.mjs; recorded by qa/screen/phone/drive.mjs)
// A name shown at one step, gone at the next although its place is on screen,
// and shown again within one zoom.
const step = (zoom, drawing, keys) => ({
  zoom, drawing, lat: 39.7, lon: -105,
  items: keys.map((k) => ({ key: k, cls: 'name', text: k, lon: -105, lat: 39.7 })),
});
export const FLICKER = {
  clean: [step(12.0, 3, ['X', 'Y']), step(12.1, 3, ['X', 'Y']), step(12.2, 3, ['X', 'Y']), step(12.3, 3, ['X', 'Y'])],
  planted: [step(12.0, 3, ['X', 'Y']), step(12.1, 3, ['X']), step(12.2, 3, ['X', 'Y']), step(12.3, 3, ['X', 'Y'])],
};

// ---- 2. arrival-differs (qa/screen/arrival.mjs; recorded by the same script)
// The same view reached by moving the camera and by loading its address: what
// is drawn one way and not the other.
const screen = ({ labels = [], marks = [] } = {}) => ({ labels, marks });
const label = (text, box, extra = {}) => ({ cls: 'name', text, box, px: 400, stable: true, ...extra });
const mark = (id, box, extra = {}) => ({ cls: 'station', id, box, ink: 1, ...extra });
export const ARRIVAL = {
  clean: {
    move: screen({ labels: [label('Alameda', [40, 100, 60, 10])], marks: [mark(1, [20, 100, 8, 8])] }),
    link: screen({ labels: [label('Alameda', [40, 100, 60, 10])], marks: [mark(1, [20, 100, 8, 8])] }),
  },
  planted: {
    move: screen({ labels: [label('Alameda', [40, 100, 60, 10]), label('Evans', [120, 200, 40, 10])], marks: [mark(1, [20, 100, 8, 8])] }),
    link: screen({ labels: [label('Alameda', [40, 100, 60, 10])], marks: [mark(1, [20, 100, 8, 8]), mark(2, [300, 300, 8, 8])] }),
  },
};

// ---- 3. label-pan (qa/labels.mjs compares the pixels; this compares the records)
// After a horizontal pan of `dx` px the same labels must sit `dx` px to the
// left, with the same words. A label that flips side, changes its words or
// vanishes inside the shared area is the fault Chris saw (#150).
const centre = ([x, y, w, h]) => [x + w / 2, y + h / 2];
const words = (l) => String(l.text ?? '').replace(/\s+/g, ' ').trim();
const labKey = (l) => `${l.cls}|${words(l)}`;

export function labelPan(before, after, { dx = 100, reach = 2, minPx = 12 } = {}) {
  const W = before.size?.w ?? SIZE.w;
  const ok = (l) => l.stable !== false && (l.px ?? Infinity) >= minPx;
  const B = before.labels.filter(ok), A = after.labels.filter(ok);
  const shared = (b) => b[0] >= dx && b[0] + b[2] <= W;
  const out = [];
  const push = (why, l, other) => out.push({
    kind: 'label-pan', target: `${l.cls}:${words(l)}`, text: `${l.cls} "${words(l)}" ${why}`,
    measure: { why, before: l.box, after: other?.box ?? null, dx },
  });
  for (const b of B.filter((l) => shared(l.box))) {
    const a = A.find((x) => labKey(x) === labKey(b));
    if (!a) { push('is drawn before the pan and gone after it', b); continue; }
    const [bx, by] = centre(b.box), [ax, ay] = centre(a.box);
    if (Math.abs((bx - dx) - ax) > reach || Math.abs(by - ay) > reach) push(`moved to ${Math.round(ax)},${Math.round(ay)} instead of ${Math.round(bx - dx)},${Math.round(by)}`, b, a);
  }
  for (const a of A) {
    const x = a.box[0] + dx;
    if (x < 0 || x + a.box[2] > W) continue;
    if (!B.some((b) => labKey(b) === labKey(a))) push('is drawn after the pan and was not there before it', a);
  }
  return out;
}

export const LABEL_PAN = {
  clean: {
    before: screen({ labels: [label('Alameda', [200, 100, 60, 10]), label('Evans', [150, 200, 40, 10])] }),
    after: screen({ labels: [label('Alameda', [100, 100, 60, 10]), label('Evans', [50, 200, 40, 10])] }),
  },
  planted: {
    before: screen({ labels: [label('Alameda', [200, 100, 60, 10]), label('Evans', [150, 200, 40, 10])] }),
    after: screen({ labels: [label('Alameda', [100, 160, 60, 10]), label('Evans', [50, 200, 40, 10])] }),
  },
};

// ---- 4. drawing-gap / stall (qa/checks/zoom-handoff.spec.mjs records frames.json)
// While the camera crosses drawings, a frame with ground drawn and no transit
// at all is the whole drawing missing (#304). A run of such frames is a stall.
const frame = (zoom, ground, rail, bus, extra = {}) => ({ leg: 'in', zoom, ground, rail, bus, streets: rail + bus, labels: rail + bus, ...extra });

export function drawingGaps(frames) {
  const out = [];
  let run = null;
  frames.forEach((f, i) => {
    const gap = (f.ground ?? 0) > 0 && (f.rail ?? 0) + (f.bus ?? 0) === 0;
    if (gap) {
      run ??= { from: i, frames: [] };
      run.frames.push(i);
    } else if (run) {
      out.push(gapFinding(run, frames)); run = null;
    }
  });
  if (run) out.push(gapFinding(run, frames));
  return out;
}
const gapFinding = (run, frames) => ({
  kind: 'drawing-gap', target: `frames:${run.from}-${run.frames.at(-1)}`,
  text: `Ground is drawn and transit is not for ${run.frames.length} frame${run.frames.length === 1 ? '' : 's'} (zoom ${frames[run.from].zoom} to ${frames[run.frames.at(-1)].zoom})${run.frames.length >= 3 ? ', a stall' : ''}.`,
  measure: { frames: run.frames.length, zooms: [frames[run.from].zoom, frames[run.frames.at(-1)].zoom], stall: run.frames.length >= 3 },
});

export const DRAWING_GAP = {
  clean: [frame(8.8, 5, 3, 2), frame(9.2, 5, 3, 2), frame(9.6, 5, 4, 1), frame(10.0, 5, 4, 1)],
  planted: [frame(8.8, 5, 3, 2), frame(9.2, 5, 0, 0), frame(9.6, 5, 0, 0), frame(10.0, 5, 0, 0), frame(10.4, 5, 4, 1)],
};

// ---- 5. lost-tap (qa/checks/steps.spec.mjs drives the real buttons)
// A probe records each tap of a burst: the camera zoom when it landed and the
// step the page then asked for. Every tap must ask for a step past the last
// one; a tap that repeats the same target was lost (#210).
export function lostTaps(probe) {
  const out = [];
  let last = -Infinity;
  probe.taps.forEach((t, i) => {
    const lost = t.to <= last + 1e-9 || t.to <= t.from + 1e-9;
    if (i && lost) out.push({
      kind: 'lost-tap', target: `tap:${i}`, text: `Tap ${i + 1} at zoom ${t.from} asked for ${t.to}, the same step as the tap before it (${last}): the tap was lost.`,
      measure: { tap: i + 1, from: t.from, to: t.to, previous: last },
    });
    last = Math.max(last, t.to);
  });
  return out;
}

// The clean probe is a real recording (stability/lost-tap-probe.json); the
// induced one replays the pre-fix page, which asked for the same next step on
// every tap during the wait.
const TAP_PROBE = JSON.parse(fs.readFileSync(path.join(HERE, 'stability', 'lost-tap-probe.json'), 'utf8'));
export const LOST_TAP = {
  clean: TAP_PROBE,
  planted: { ...TAP_PROBE, taps: TAP_PROBE.taps.map((t) => ({ ...t, to: TAP_PROBE.taps[0].to })) },
};

// ---- The kinds, their proofs, and what is unmeasured
// `clean` and `planted` are the detector's findings on the clean and induced
// records. `pins` names the real finds (qa/recall/finds.json) whose kind this
// proof covers.
export const STABILITY_KINDS = [
  { id: 'flicker', about: 'a name shown, gone and shown again within a zoom while its place is on screen', detector: 'flickers', clean: () => flickers(FLICKER.clean, SIZE).length, planted: () => flickers(FLICKER.planted, SIZE).length, pins: [] },
  { id: 'arrival-differs', about: 'what is drawn when the camera moves to a view and not when its address is loaded', detector: 'differences', clean: () => differences(ARRIVAL.clean.move, ARRIVAL.clean.link).length, planted: () => differences(ARRIVAL.planted.move, ARRIVAL.planted.link).length, pins: [] },
  { id: 'label-pan', about: 'a label that flips, changes words or vanishes after a horizontal pan', detector: 'labelPan', clean: () => labelPan(LABEL_PAN.clean.before, LABEL_PAN.clean.after).length, planted: () => labelPan(LABEL_PAN.planted.before, LABEL_PAN.planted.after).length, pins: ['150-pan-flips-station-name'] },
  { id: 'drawing-gap', about: 'ground drawn with no transit while the camera crosses drawings', detector: 'drawingGaps', clean: () => drawingGaps(DRAWING_GAP.clean).length, planted: () => drawingGaps(DRAWING_GAP.planted).length, pins: ['304-boulder-drawing-flash'] },
  { id: 'lost-tap', about: 'a tap during a zoom that asks for the same step as the tap before it', detector: 'lostTaps', clean: () => lostTaps(LOST_TAP.clean).length, planted: () => lostTaps(LOST_TAP.planted).length, pins: ['210-taps-lost-during-wait', '210-safari-quick-taps'] },
];

// A kind with no proof that can run here is listed, never scored as caught.
export const UNMEASURED = [
  {
    id: 'interaction-budget',
    reason: 'qa/perf/interaction.mjs (the #471 check) needs a Mac GPU. This run had Chromium on software GL (SwiftShader), where frame timings are meaningless (qa/perf/README.md), so its budgets are listed unmeasured, not rebuilt or lowered.',
  },
  {
    id: 'label-pan-pixels',
    reason: 'qa/labels.mjs compares the pixels of two live captures and needs a browser and the site; the record-level label-pan proof above covers the same fault without the browser.',
  },
];

/** Run every kind's clean and induced records. A proof passes when the induced fault is caught and the clean control raises nothing. */
export function runStability() {
  const rows = STABILITY_KINDS.map((k) => {
    let clean, planted;
    try { clean = k.clean(); planted = k.planted(); } catch (e) { return { id: k.id, about: k.about, detector: k.detector, error: String(e?.message ?? e), clean: null, planted: null, pass: false }; }
    return { id: k.id, about: k.about, detector: k.detector, clean, planted, pass: clean === 0 && planted > 0, pins: k.pins };
  });
  const pins = findPins(rows);
  return { rows, unmeasured: UNMEASURED, pins };
}

// The stability finds in the ledger (#593): each is a must-find pin, met when
// its kind's induced proof is caught.
function findPins(rows) {
  let finds = [];
  try { finds = JSON.parse(fs.readFileSync(path.join(HERE, 'finds.json'), 'utf8')).finds ?? []; } catch { return []; }
  const byKind = new Map(rows.map((r) => [r.id, r]));
  return finds.filter((f) => byKind.has(f.kind)).map((f) => {
    const row = byKind.get(f.kind);
    return { id: f.id, kind: f.kind, covered: Boolean(row.pass), why: row.pass ? `the ${f.kind} induced record is scored and caught` : `the ${f.kind} proof did not pass` };
  });
}

export function stabilitySummary(run = runStability()) {
  const scored = run.rows.filter((r) => !r.error);
  return {
    tier: 'stability',
    measured: { kinds: scored.length, proofs: scored.filter((r) => r.pass).length },
    planted: { caught: scored.filter((r) => r.planted > 0).length, total: scored.length },
    clean: { raised: scored.reduce((n, r) => n + (r.clean ?? 0), 0), controls: scored.length },
    pins: { covered: run.pins.filter((p) => p.covered).length, total: run.pins.length },
    unmeasured: run.unmeasured,
    rows: run.rows,
  };
}

export function stabilityMarkdown(summary = stabilitySummary()) {
  const yes = (n) => (n ? 'yes' : 'no');
  return [
    '### Stability tier',
    '',
    `Induced fault caught in ${summary.planted.caught}/${summary.planted.total} kinds; clean controls raising nothing: ${summary.clean.controls - summary.clean.raised}/${summary.clean.controls}; stability finds with a scored proof: ${summary.pins.covered}/${summary.pins.total}.`,
    '',
    '| Kind | Induced fault caught | Clean control raised | Pin |',
    '|---|---:|---:|---|',
    ...summary.rows.map((r) => `| ${r.id} | ${r.error ? `error: ${r.error}` : yes(r.planted > 0)} | ${r.error ? '-' : r.clean} | ${(r.pins ?? []).join(', ') || '-'} |`),
    ...summary.unmeasured.map((u) => `| ${u.id} | unmeasured | - | ${u.reason} |`),
    '',
    'Pins are the stability finds in `finds.json`; each kind\'s induced record is its scored proof (the find\'s own build was never frozen, #593). The interaction budgets are listed unmeasured: they need a real GPU.',
    '',
  ].join('\n');
}
