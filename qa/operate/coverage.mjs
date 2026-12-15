// The coverage matrix: every registered map rule, the check that raises it,
// the pin or plant that measures it, and the classes for which no such
// evidence exists. Built from the live repository files so the index cannot
// drift from the checks; qa/operate/report.mjs writes it to COVERAGE.md.
//
// It is an index, not a run. A rule is "proven" here only when a committed
// pin or plant exercises it. A green run of npm run check:recall or
// npm run check:screen can still fail; this file proves the evidence exists,
// not that today's build passes it.

import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { AREAS, PRINCIPLES, RULES } from '../rules/registry.mjs';
import { COMMANDS, TIERS } from './catalog.mjs';

const at = (p) => fileURLToPath(new URL(`../../${p}`, import.meta.url));
const readText = (p) => readFile(at(p), 'utf8');
const readJson = async (p) => JSON.parse(await readText(p));

/** The issue body's six starting categories, kept as the top-level map. */
export const CATEGORIES = [
  {
    id: 'source',
    title: 'Source freshness and service semantics',
    question: 'Is the map built from the feed RTD publishes now, and does it show that feed\'s lines, stops, order, ends, direction, days, branches and accessibility?',
    principle: 1,
    commands: ['frequency', 'screen-data', 'recall'],
  },
  {
    id: 'geography',
    title: 'Geography, topology and truthful rider claims',
    question: 'Are paths, stops, termini, transfers and shared streets where the source says, across every drawing, without a false connection?',
    principle: 1,
    commands: ['accuracy', 'cross-zoom', 'screen-data', 'evaluate-cheap'],
  },
  {
    id: 'drawn',
    title: 'Drawn geometry and association',
    question: 'Are lines unbroken and truthful, marks and bundles clean, and every stroke owned by the line it claims?',
    principle: 2,
    commands: ['screen-browser', 'screen-plants', 'recall'],
  },
  {
    id: 'legibility',
    title: 'Legibility and hierarchy',
    question: 'Can a rider read every name, letter, colour and stroke, and does the hierarchy match how often service comes?',
    principle: 2,
    commands: ['screen-browser', 'screen-plants', 'a11y'],
  },
  {
    id: 'interaction',
    title: 'Zoom, pan and interaction',
    question: 'Does anything jump, flicker, vanish, lag, lose a tap, or arrive differently when the camera moves?',
    principle: 2,
    commands: ['interaction', 'recall', 'check', 'screen-browser'],
  },
  {
    id: 'usability',
    title: 'Accessibility and usability',
    question: 'Can a rider operate it by touch, keyboard and assistive technology, at phone size, in both themes?',
    principle: 2,
    commands: ['a11y', 'check', 'screen-browser'],
  },
];

const OVERRIDES = {
  'bundle-flip:fault': 'drawn',
  'bundle-flip:note': 'drawn',
  'bundle-join:fault': 'drawn',
  'bundle-join:note': 'drawn',
  'spacing-off:fault': 'drawn',
  'spacing-off:note': 'drawn',
  'feed-doubt': 'source',
  'truth-colour': 'legibility',
  'steady-presence': 'interaction',
  'steady-style': 'interaction',
  flicker: 'interaction',
  'arrival-differs': 'interaction',
  clutter: 'legibility',
  'clutter-jump': 'legibility',
  'ink-thin': 'legibility',
  'gap-thin': 'legibility',
  'chrome-faint': 'legibility',
  'chrome-covers': 'usability',
  'control-unnamed': 'usability',
  'target-small:fault': 'usability',
  'target-small:note': 'usability',
  'select-fit': 'usability',
  'thumb-reach': 'usability',
  'key-mismatch': 'usability',
  'trace-wrong': 'legibility',
  'key-explains-styles': 'legibility',
  'bus-numbers-tied': 'legibility',
  'live-switch-state': 'legibility',
};

const AREA_DEFAULT = {
  truth: 'source',
  shape: 'geography',
  relations: 'geography',
  colour: 'legibility',
  steady: 'interaction',
  labels: 'legibility',
  lines: 'drawn',
  controls: 'usability',
  phone: 'usability',
  model: 'legibility',
  unchecked: 'legibility',
};

export const categoryOf = (rule) => {
  const cat = OVERRIDES[rule.id] ?? AREA_DEFAULT[rule.area];
  if (!cat) throw new Error(`${rule.id}: no category for area ${rule.area}`);
  return cat;
};

/** The older A-K drawing taxonomy, cross-referenced to registry rule ids. */
export const FAULT_GROUPS = [
  {
    id: 'A', title: 'Continuity: a line is one unbroken path', items: 'A1-A5',
    kinds: ['line-gap', 'line-wobble', 'end-detached', 'shape-join', 'transfer-false'],
    limit: 'Line-gap and wobble are note-capped; "hook" and "stray piece" have no current pin or plant.',
  },
  {
    id: 'B', title: 'Junctions and hubs: every line\'s entry and exit is readable', items: 'B1-B5',
    kinds: ['bundle-join:fault', 'bundle-join:note', 'relation-crossing', 'transfer-false', 'mark-covered'],
    limit: 'No current check measures a mark much larger than its neighbours or a knot inside a junction.',
  },
  {
    id: 'C', title: 'Shared track: order, gaps and marks on a bundle', items: 'C1-C4',
    kinds: ['bundle-flip:fault', 'bundle-flip:note', 'bundle-gap:fault', 'bundle-gap:note', 'spacing-off:fault', 'spacing-off:note', 'relation-position'],
    limit: 'Relations kinds are note-capped after triage; the historical pack detectors score Classic, not the current sheets.',
  },
  {
    id: 'D', title: 'Marks: visible, consistent, in place, right size', items: 'D1-D5',
    kinds: ['mark-covered', 'mark-off-line'],
    limit: 'No current check measures mark size, parallel marks, askew ticks or ends uneven.',
  },
  {
    id: 'E', title: 'Line letters and numbers', items: 'E1-E3',
    kinds: ['number-rotated', 'number-sparse', 'key-explains-styles'],
    limit: 'number-sparse has no pin or plant, and both number kinds are note-capped.',
  },
  {
    id: 'F', title: 'Colour: lines tell apart and read on their ground', items: 'F1-F3',
    kinds: ['colour-close:fault', 'colour-close:note', 'colour-ground:fault', 'colour-ground:note', 'truth-colour'],
    limit: 'colour-ground carries a large baseline count that a control says the casing decision models away; it needs triage.',
  },
  {
    id: 'G', title: 'Hierarchy and weight', items: 'G1-G4',
    kinds: ['ink-thin', 'gap-thin', 'clutter', 'clutter-jump'],
    limit: 'No pixel check compares bus strength to rail, or measures the busiest corridor in a bus-only area.',
  },
  {
    id: 'H', title: 'Bus streets as streets', items: 'H1-H6',
    kinds: ['shape-direction', 'shape-off', 'shape-kept', 'shape-loop', 'truth-bus'],
    limit: 'shape-loop is note-capped (0 of 12 real); closed-loop and bundle-width jumps are unproven on current data.',
  },
  {
    id: 'I', title: 'Labels: collisions, clipping, style, placement', items: 'I1-I5',
    kinds: [
      'label-covered:fault', 'label-covered:note', 'label-cut:fault', 'label-cut:note', 'label-faint',
      'label-far', 'label-overlap', 'label-under-control:fault', 'label-under-control:note',
      'name-missing', 'names-uneven',
    ],
    limit: 'Most label kinds are note-capped; the pins are sampled views, not the whole district.',
  },
  {
    id: 'J', title: 'Framing and interface', items: 'J1-J4',
    kinds: [
      'chrome-faint', 'chrome-covers', 'control-unnamed', 'thumb-reach',
      'target-small:fault', 'target-small:note', 'select-fit', 'arrival-differs',
    ],
    limit: 'A view that depends on screen size (J4) is exercised only at the viewports the grid runs.',
  },
  {
    id: 'K', title: 'Unanticipated: whole-view visual review', items: 'K1',
    kinds: ['trace-wrong'],
    limit: 'The model look is weekly and sampled; it cannot see fine detail or establish rider task success.',
  },
];

/**
 * Classes that are not measured by any current deterministic detector, with
 * the rider consequence and the tracker that owns them. `track` is an issue
 * number, or null with a reason when no issue owns the gap.
 */
export const GAPS = [
  {
    id: 'live-pixels',
    title: 'Live and Go vehicle/alert pixels',
    categories: ['legibility', 'geography'],
    consequence: 'A rider acts on a vehicle, arrow or alert drawn at the wrong place, pointing the wrong way, or over a name.',
    why: 'The weekly grid captures with Live off. A separate Live pixel set exists (qa/screen/live.mjs) but is manual, and #591 is still open for a committed fake-feed set, plants and a pinned 524-equivalent.',
    track: 591,
  },
  {
    id: 'judgment',
    title: 'Judgment class (hierarchy, unexplained styles, live state)',
    categories: ['legibility'],
    consequence: 'A rider cannot decode a style or a state, or a basemap/bus feature outranks rail; the map misleads by meaning, not by a measurable crossing.',
    why: 'No deterministic detector exists. Only the sampled weekly model review looks, and score.mjs marks these pins "not this stage".',
    track: 594,
  },
  {
    id: 'cross-zoom-confirm',
    title: 'Cross-zoom contradiction candidates',
    categories: ['geography'],
    consequence: 'A coarse drawing claims a corridor, branch or end that a closer drawing and the feed contradict, and a rider plans on it.',
    why: 'The corridor scan lists candidates; two drawings and the feed can disagree with no single truth source. Candidate counts are not confirmed faults.',
    track: 310,
    trackNote: 'Issue #310 closed with the geometry fix batches; candidate confirmation remained open and has no new tracker.',
  },
  {
    id: 'whole-district-pixels',
    title: 'Whole-district pixel coverage',
    categories: ['legibility', 'drawn'],
    consequence: 'A name, mark or stroke fault in an unsampled cell is invisible to every browser check.',
    why: 'Every browser pixel check is sampled by a budget and a rotating seed. Data families are whole-network but measure geometry, not rendered pixels.',
    track: 602,
    trackNote: 'Issue #602 added coverage records; it did not turn a sample into a whole-district proof.',
  },
  {
    id: 'physical-device',
    title: 'Physical-phone performance and assistive technology',
    categories: ['interaction', 'usability'],
    consequence: 'The map feels slow, the tap target misses, or VoiceOver/magnification behaves differently from emulation.',
    why: 'Software-rendered Chromium and emulated phone profiles cannot establish real GPU timing, touch or speech.',
    track: null,
    trackNote: 'docs/verification.md assigns this to a prepared user device check; no issue tracker owns the gap.',
  },
  {
    id: 'independent-truth',
    title: 'Truth not derived from the pipeline that draws the map',
    categories: ['source', 'geography'],
    consequence: 'A build error that changes both the drawing and its evidence survives every self-consistent check.',
    why: 'The sheet audit and accuracy check share build helpers; truth.mjs reads the feed independently but covers a limited contract.',
    track: null,
    trackNote: 'qa/evaluation/rubric.mjs lists "independent GTFS truth" as a standing limit; no issue owns it.',
  },
  {
    id: 'rider-task',
    title: 'Blind rider task success',
    categories: ['usability'],
    consequence: 'The map may look correct yet fail the rider\'s real question or take too long to answer.',
    why: 'No blind task study exists; rubric rows are pass/fail/unmeasured from checks and review cards, never invented scores.',
    track: null,
    trackNote: 'qa/evaluation/rubric.mjs lists "blind rider task success" as a standing limit; #248 plans it later.',
  },
  {
    id: 'motion-hardware',
    title: 'Motion and smoothness on real hardware',
    categories: ['interaction'],
    consequence: 'A hitch, flash or pop that a rider feels during a pan, zoom, mode switch or refresh is not reproduced on a runner.',
    why: 'The interaction check needs a Mac GPU and is manual; the stability tier replays recorded probes, not every live motion.',
    track: 159,
  },
];

/** Read every committed evidence file the matrix cites. */
export async function loadEvidence() {
  const [pins, dataPins, plantSrc, baselineData, recallBaseline, finds, registrySrc, faultClasses, pkg, rubric] =
    await Promise.all([
      readJson('qa/screen/pins.json'),
      readJson('qa/screen/pins-data.json'),
      readText('qa/screen/plant.mjs'),
      readJson('qa/screen/baseline-data.json'),
      readJson('qa/recall/baseline.json'),
      readJson('qa/recall/finds.json'),
      readText('qa/rules/registry.mjs'),
      readText('qa/rules/fault-classes.md'),
      readJson('package.json'),
      readText('qa/evaluation/rubric.mjs'),
    ]);

  const plantIds = [...plantSrc.matchAll(/id: '([^']+)', kind: '([^']+)'/g)].map((m) => ({ id: m[1], kind: m[2] }));
  const controlIds = new Set([
    ...pins.pins.filter((p) => p.kind === 'not-a-fault').map((p) => p.id),
    ...dataPins.pins.filter((p) => p.expect === 'absent').map((p) => p.id),
  ]);
  const faultPins = [
    ...pins.pins.filter((p) => p.kind !== 'not-a-fault').map((p) => ({ id: p.id, kind: p.kind })),
    ...dataPins.pins.filter((p) => p.expect !== 'absent').map((p) => ({ id: p.id, kind: p.match.kind })),
  ];

  const byKind = (list) => {
    const out = new Map();
    for (const x of list) {
      if (!out.has(x.kind)) out.set(x.kind, []);
      out.get(x.kind).push(x.id);
    }
    return out;
  };

  const recallEntries = Object.entries(recallBaseline.scores ?? {});
  const recallFinds = recallEntries.filter(([k]) => k.startsWith('find '));
  const recallPlants = recallEntries.filter(([k]) => k.startsWith('planted '));
  const recall = {
    findPairs: recallFinds.length,
    findCaught: recallFinds.filter(([, s]) => s.pipeline).length,
    findTargeted: recallFinds.filter(([, s]) => s.looking).length,
    plantKinds: recallPlants.length,
    plantKindsCaught: recallPlants.filter(([, s]) => s.pipeline).length,
    plantKindsTargeted: recallPlants.filter(([, s]) => s.looking).length,
  };
  const findsArr = Array.isArray(finds) ? finds : Object.values(finds.finds ?? {});
  const sourceFiles = [
    'qa/rules/registry.mjs',
    'qa/rules/fault-classes.md',
    'qa/screen/pins.json',
    'qa/screen/pins-data.json',
    'qa/screen/plant.mjs',
    'qa/screen/baseline-data.json',
    'qa/recall/baseline.json',
    'qa/recall/finds.json',
    'qa/evaluation/rubric.mjs',
    'package.json',
  ];

  return {
    pins: pins.pins,
    dataPins: dataPins.pins,
    plants: plantIds,
    controlIds,
    faultPinByKind: byKind(faultPins),
    plantByKind: byKind(plantIds),
    baselineData,
    recallBaseline,
    recall,
    finds,
    findsCount: findsArr.length,
    registrySrc,
    faultClasses,
    pkg,
    rubric,
    sourceFiles,
  };
}

/** The state of one rule's recall evidence. */
export function evidenceState(rule, ev) {
  if (!rule.kind) return 'no-check-yet';
  const pins = ev.faultPinByKind.get(rule.kind) ?? [];
  const controls = [...ev.controlIds].filter((id) => {
    const p = [...ev.pins, ...ev.dataPins].find((x) => x.id === id);
    return p && (p.kind === rule.kind || p.match?.kind === rule.kind);
  });
  const plants = ev.plantByKind.get(rule.kind) ?? [];
  if (plants.length || pins.length) return 'proven-fires';
  if (controls.length) return 'proven-quiet-only';
  return 'unproven';
}

/** Build the whole matrix from committed files. */
export async function buildMatrix(ev) {
  ev = ev ?? (await loadEvidence());
  const rules = RULES.map((r) => {
    const state = evidenceState(r, ev);
    return {
      ...r,
      category: categoryOf(r),
      state,
      faultPins: ev.faultPinByKind.get(r.kind) ?? [],
      plantIds: ev.plantByKind.get(r.kind) ?? [],
      controlPins: [...ev.controlIds].filter((id) => {
        const p = [...ev.pins, ...ev.dataPins].find((x) => x.id === id);
        return p && (p.kind === r.kind || p.match?.kind === r.kind);
      }),
    };
  });

  const categories = CATEGORIES.map((c) => {
    const rows = rules.filter((r) => r.category === c.id);
    const checked = rows.filter((r) => r.check);
    const proven = rows.filter((r) => r.state === 'proven-fires');
    const quietOnly = rows.filter((r) => r.state === 'proven-quiet-only');
    const unproven = rows.filter((r) => r.state === 'unproven');
    const noCheck = rows.filter((r) => r.state === 'no-check-yet');
    let verdict;
    if (noCheck.length) verdict = `partial: ${noCheck.length} rule(s) have no check`;
    else if (unproven.length) verdict = `partial: ${unproven.length} check(s) unproven`;
    else if (proven.length === checked.length) verdict = 'covered by evidence';
    else verdict = `partial: ${quietOnly.length} quiet-only`;
    return {
      ...c,
      ruleCount: rows.length,
      checked: checked.length,
      proven: proven.length,
      quietOnly: quietOnly.length,
      unproven: unproven.length,
      noCheck: noCheck.length,
      verdict,
    };
  });

  const faultGroups = FAULT_GROUPS.map((g) => {
    const ids = new Set(g.kinds);
    const rows = rules.filter((r) => ids.has(r.id));
    const proven = rows.filter((r) => r.state === 'proven-fires').length;
    return {
      ...g,
      rules: rows.length,
      proven,
      unproven: rows.filter((r) => r.state === 'unproven').length,
      quiet: rows.filter((r) => r.state === 'proven-quiet-only').length,
    };
  });

  const pointer = createHash('sha256');
  for (const p of ev.sourceFiles) {
    pointer.update(p).update('\0').update(await readText(p)).update('\0');
  }

  return {
    rules,
    categories,
    faultGroups,
    gaps: GAPS,
    evidence: {
      pins: ev.pins.length,
      dataPins: ev.dataPins.length,
      faultPins: [...ev.faultPinByKind.values()].flat().length,
      plants: ev.plants.length,
      baselineData: ev.baselineData.count,
      baselineMade: ev.baselineData.made,
      recall: ev.recall,
      finds: ev.findsCount,
      fingerprint: pointer.digest('hex').slice(0, 16),
    },
  };
}

/** Validate the matrix against the files it cites. Returns a list of errors. */
export function validate(matrix, ev) {
  const errors = [];
  const ruleIds = new Set(RULES.map((r) => r.id));
  const areaIds = new Set(AREAS.map((a) => a.id));

  if (matrix.rules.length !== RULES.length) errors.push('matrix does not list every registry rule');
  for (const r of matrix.rules) {
    if (!areaIds.has(r.area)) errors.push(`${r.id}: unknown area ${r.area}`);
    if (!PRINCIPLES[r.principle]) errors.push(`${r.id}: unknown principle ${r.principle}`);
    if (!r.category) errors.push(`${r.id}: no category`);
    if (!r.words?.trim() || !r.consequence?.trim()) errors.push(`${r.id}: empty words/consequence`);
    if (!r.check && r.kind) errors.push(`${r.id}: a kind with no check`);
  }
  const seen = new Map();
  for (const r of matrix.rules) seen.set(r.category, (seen.get(r.category) ?? 0) + 1);
  for (const c of CATEGORIES) if (!seen.get(c.id)) errors.push(`category ${c.id} has no rules`);
  if ([...seen.keys()].some((k) => !CATEGORIES.some((c) => c.id === k))) errors.push('a rule is in an unknown category');

  for (const g of FAULT_GROUPS) {
    if (!g.kinds.length) errors.push(`fault group ${g.id}: no kinds`);
    for (const k of g.kinds) if (!ruleIds.has(k)) errors.push(`fault group ${g.id}: no rule ${k}`);
  }
  for (const gap of GAPS) {
    if (!gap.title || !gap.why || !gap.consequence) errors.push(`gap ${gap.id}: missing text`);
    if (!Array.isArray(gap.categories) || !gap.categories.length) errors.push(`gap ${gap.id}: no category`);
    for (const c of gap.categories) if (!CATEGORIES.some((x) => x.id === c)) errors.push(`gap ${gap.id}: bad category ${c}`);
    if (gap.track !== null && !Number.isInteger(gap.track)) errors.push(`gap ${gap.id}: bad track`);
    if (gap.track === null && !gap.trackNote) errors.push(`gap ${gap.id}: no track and no reason`);
  }

  for (const c of COMMANDS) {
    if (!TIERS[c.tier]) errors.push(`${c.id}: bad tier ${c.tier}`);
    if (c.script && !(c.script in ev.pkg.scripts)) errors.push(`${c.id}: package.json has no script ${c.script}`);
    const expected = c.script === 'test' ? 'npm test' : `npm run ${c.script}`;
    if (!c.command.includes(expected)) errors.push(`${c.id}: command does not match its script`);
    for (const f of ['title', 'runtime', 'doc', 'proves']) if (!c[f]) errors.push(`${c.id}: missing ${f}`);
    if (!Array.isArray(c.outputs) || !c.outputs.length) errors.push(`${c.id}: no outputs`);
    if (!Array.isArray(c.needs) || !c.needs.length) errors.push(`${c.id}: no needs`);
  }
  const ids = new Set();
  for (const c of COMMANDS) {
    if (ids.has(c.id)) errors.push(`duplicate command id ${c.id}`);
    ids.add(c.id);
  }
  for (const c of CATEGORIES) {
    for (const id of c.commands) if (!ids.has(id)) errors.push(`category ${c.id}: no command ${id}`);
  }

  for (const id of ev.sourceFiles) if (!id) errors.push('empty source file');
  return errors;
}

const esc = (s) => String(s).replace(/\|/g, '\\|').replace(/\n/g, ' ');
const code = (s) => (s ? `\`${s}\`` : '-');

/** Render the command catalogue (COMMANDS.md) from catalog.mjs. */
export function renderCommands() {
  const lines = [];
  lines.push(
    '# QA commands',
    '',
    'Generated by `npm run check:operate -- --write` from',
    '[catalog.mjs](catalog.mjs). Do not edit by hand; the runbook is',
    '[README.md](README.md).',
    '',
    'A green run covers only what its row says. "Report" gates never block a',
    'merge; "scheduled" rows run on a timer, not by hand.',
    '',
  );
  for (const [tierId, tier] of Object.entries(TIERS)) {
    const rows = COMMANDS.filter((c) => c.tier === tierId);
    if (!rows.length) continue;
    lines.push(`## ${tier.label}`, '', `${tier.needs}.`, '');
    lines.push('| Command | Needs | Runtime | Gate | Proves | Cannot prove | Outputs |');
    lines.push('|---|---|---|---|---|---|---|');
    for (const c of rows) {
      lines.push(
        `| ${code(c.command)} | ${esc(c.needs.join(', '))} | ${esc(c.runtime)} | ${esc(c.gate)} | ${esc(c.proves)} | ${esc(c.limits)} | ${esc(c.outputs.join(', '))} |`,
      );
    }
    lines.push('');
  }
  return `${lines.join('\n')}\n`;
}

/** Render the committed COVERAGE.md. */
export function renderMatrix(matrix) {
  const { rules, categories, faultGroups, gaps, evidence } = matrix;
  const lines = [];
  const add = (...xs) => lines.push(...xs);

  add(
    '# QA coverage matrix',
    '',
    'Generated by `npm run check:operate -- --write` from the committed evidence',
    'files. Do not edit by hand: `npm test` and `npm run check:operate` fail when',
    'this page and the checks disagree. The entry point and runbook are',
    '[README.md](README.md).',
    '',
    `Evidence fingerprint: \`${evidence.fingerprint}\`. Each number below is read from`,
    'the committed pins, plants, baselines and registry, not from a live run.',
    '',
    '## What this page is, and is not',
    '',
    '- **Is:** an indexed map from every registered rule to the check that',
    '  raises it and the pin or plant that exercises it, plus the classes with',
    '  no such evidence.',
    '- **Is not:** a pass. A rule marked *proven* has evidence in the repo; a',
    '  run can still fail. No class is proven exhaustively, and the sampled',
    '  and physical-device limits in [README.md](README.md) stay in force.',
    '',
  );

  add(
    '## At a glance',
    '',
    '| | |',
    '|---|---|',
    `| Registered rules | ${rules.length} (${rules.filter((r) => r.level === 'hard').length} hard, ${rules.filter((r) => r.level === 'soft').length} soft) |`,
    `| Rules with a check | ${rules.filter((r) => r.check).length} |`,
    `| Rules proven by a fault pin or plant | ${rules.filter((r) => r.state === 'proven-fires').length} |`,
    `| Rules with only a quiet control | ${rules.filter((r) => r.state === 'proven-quiet-only').length} |`,
    `| Rules with a check but no recall evidence | ${rules.filter((r) => r.state === 'unproven').length} |`,
    `| Rules with no check yet | ${rules.filter((r) => r.state === 'no-check-yet').length} |`,
    `| Screen pins / data pins / browser plants | ${evidence.pins} / ${evidence.dataPins} / ${evidence.plants} |`,
    `| Data-family baseline faults (${evidence.baselineMade.slice(0, 10)}) | ${evidence.baselineData} |`,
    `| Historical Classic find:fixture pairs scored / caught at own places | ${evidence.recall.findPairs} / ${evidence.recall.findCaught} |`,
    `| Historical Classic planted kinds with any catch (of ${evidence.recall.plantKinds}) | ${evidence.recall.plantKindsCaught} |`,
    `| Historical finds recorded (scored and unscored) | ${evidence.finds} |`,
    '',
  );

  add(
    '## The six starting categories',
    '',
    'The issue named these without treating them as exhaustive. Every rule',
    'below is assigned to exactly one, so the counts add up to the registry.',
    '',
    '| Category | Principle | Rules | Proven | Unproven | No check | Verdict |',
    '|---|---|---|---|---|---|---|',
  );
  for (const c of categories) {
    add(`| ${esc(c.title)} | ${c.principle} | ${c.ruleCount} | ${c.proven} | ${c.unproven} | ${c.noCheck} | ${esc(c.verdict)} |`);
  }
  add('');
  for (const c of categories) {
    add(`- **${esc(c.title)}.** ${esc(c.question)} Checks: ${c.commands.map((id) => code(COMMANDS.find((x) => x.id === id)?.command ?? id)).join(', ')}.`);
  }
  add('');

  add(
    '## Every registered rule',
    '',
    'State: **proven** = at least one committed fault pin or plant exercises the',
    'kind; **quiet only** = a control pin says it must stay absent; **unproven**',
    '= the check exists but no committed evidence exercises it; **no check** =',
    'the rule is written but no detector raises it. A kind split into hard and',
    'soft arms shares one kind\'s evidence, so both arms show the same state;',
    'the split\'s threshold is not separately proven by it.',
    '',
  );
  for (const area of AREAS) {
    const rows = rules.filter((r) => r.area === area.id);
    if (!rows.length) continue;
    add(`### ${area.title}`, '', '| Rule | Level | Check | Evidence | State |', '|---|---|---|---|---|');
    for (const r of rows) {
      const evid = [
        r.faultPins.length ? `pins ${r.faultPins.join(', ')}` : '',
        r.plantIds.length ? `plants ${r.plantIds.join(', ')}` : '',
        r.controlPins.length ? `control ${r.controlPins.join(', ')}` : '',
      ].filter(Boolean).join('; ') || '-';
      add(`| ${code(r.kind ?? r.id)} ${esc(r.words)} | ${r.level} | ${code(r.check)} | ${esc(evid)} | ${r.state} |`);
    }
    add('');
  }

  add(
    '## The drawing taxonomy (A-K)',
    '',
    'This is the older class list in [qa/rules/fault-classes.md](../rules/fault-classes.md),',
    'kept as the detector-facing scope. It is not a partition of the registry:',
    'rules about source freshness and interaction sit outside it. Every kind',
    'named here resolves to a registry rule; the limit names what the class',
    'still does not measure.',
    '',
    '| Group | Rule(s) mapped | Proven | Quiet only | Unproven | Limit |',
    '|---|---|---|---|---|---|',
  );
  for (const g of faultGroups) {
    add(`| ${g.id} ${esc(g.title)} (${g.items}) | ${g.rules} | ${g.proven} | ${g.quiet} | ${g.unproven} | ${esc(g.limit)} |`);
  }
  add('');

  add(
    '## Unmeasured and sampled classes',
    '',
    'These are not "no findings". They are the named rider-visible classes the',
    'current evidence cannot establish. A green run does not close them.',
    '',
    '| Gap | Rider consequence | Why it is unmeasured | Tracker |',
    '|---|---|---|---|',
  );
  for (const g of gaps) {
    const track = g.track ? `#${g.track}${g.trackNote ? ` (${esc(g.trackNote)})` : ''}` : `none: ${esc(g.trackNote)}`;
    add(`| ${esc(g.title)} | ${esc(g.consequence)} | ${esc(g.why)} | ${track} |`);
  }
  add('');

  add(
    '## How to keep it true',
    '',
    '1. A new detector adds a `qa/rules/registry.mjs` row (see its header) and a',
    '   pin or plant; `npm test` already enforces the registry and its pins.',
    '2. A new fault class goes in `qa/rules/fault-classes.md` and, if it has a',
    '   detector, gets an A-K group here or a `GAPS` row with its rider',
    '   consequence and tracker in `qa/operate/coverage.mjs`.',
    '3. A new command goes in `qa/operate/catalog.mjs` and `README.md`; the',
    '   validator refuses an npm script or file that does not exist.',
    '4. Run `npm run check:operate -- --write`, then `npm test`.',
    '',
    'The measured limits and their owners are in [README.md](README.md).',
    '',
  );

  return `${lines.join('\n')}\n`;
}
