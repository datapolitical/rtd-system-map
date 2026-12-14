// The DESIGN.md design-review rubric ("Design review rubric"), in one place:
// the three gates, the ten rows, the checks that can produce evidence for
// them, and the limits every run has. `qa/evaluation/run.mjs` (the browser
// evidence collector) and `qa/evaluation/evaluate.mjs` (the one-command
// verdict) both read their unmeasured list from here, so the two cannot
// disagree silently.
//
// A gate is pass, fail or unmeasured. A row is pass, fail or unmeasured too:
// nothing here invents the rubric's 0-3 scores. A failing check caps its row
// at fail; a row passes only when a check covers the whole row or a review
// card judged it.

export const GATES = [
  { id: 'Accurate', principle: 1, failsWhen: 'A measured check fails (a line on the wrong street or past a station, a data cross-check), or a reviewer cites a capture that says something false.' },
  { id: 'Legible', principle: 2, failsWhen: 'A measured check fails (text under 4.5:1, or an essential line under 3:1, on what it sits on, in either theme), or a reviewer cites a capture of a word or mark that cannot be read.' },
  { id: 'Smooth', principle: 2, failsWhen: 'The interaction check is over budget (a long task during a pan or zoom, a refresh over one frame, more than one camera move entering a mode, a vehicle just off screen not drawn), or a reviewer cites a recording of lag, a marker popping in after a pan, or a tap that does not answer at once.' },
];

export const ROWS = [
  { id: 'Useful', principle: 3, asks: 'Can a rider answer the question this change is for from the view alone, without a tap? Name the question.' },
  { id: 'Hierarchy', principle: 3, asks: 'Squint: rail first, then frequent buses, then stations, then the rest. Does anything new outrank what should be stronger?' },
  { id: 'Association', principle: 4, asks: 'Is every label and mark tied at a glance to one thing? Anything ambiguous is dropped, not nudged.' },
  { id: 'Calm', principle: 5, asks: 'Room to breathe: nothing crowded, nothing repeated nearby, no wall of lines or words, no crowded areas next to empty ones.' },
  { id: 'Across zooms', principle: 5, asks: 'Changes between zooms are calm, not a jump; the same thing looks the same everywhere, and as the Key draws it.' },
  { id: 'Phone', principle: 2, asks: 'Nothing a rider needs is under the cards or buttons; works in one hand.' },
  { id: 'Drawn on purpose', principle: 6, asks: 'Even packs, concentric corners, clean branches, flush ends; line paths straight and calm, not zigzag. No stubs, knots, jogs, beads, wobble.' },
  { id: 'Coherence', principle: 6, asks: 'Do the overall shape and organization of the network read clearly?' },
  { id: 'Topographicity', principle: 6, asks: 'Is the map faithful enough to geography to orient by?' },
  { id: 'Gorgeous', principle: 6, asks: 'Is it appealing to look at? Would Chris screenshot it to show someone? Side by side with the Denver poster, does it hold its own?' },
];

// Every check the verdict can draw on. `tier` says when it is applicable:
// cheap checks need no browser and run in both tiers; browser checks need a
// served map (--url); optional checks run only when named (--with/--only).
// `gates`/`rows` say which rubric entries a failure speaks to. A check that
// passes does not by itself establish a row: only `decidesRows` may do that,
// and no check claims a whole row today.
export const SOURCES = {
  tests: { title: 'unit tests (npm test)', tier: 'cheap', gates: ['Accurate'] },
  'sheet-audit': { title: 'sheet audit against pre-drawing data', tier: 'cheap', gates: ['Accurate'] },
  'data-families': { title: 'screen data families and pins', tier: 'cheap', gates: ['Accurate'] },
  recall: { title: 'recall score against frozen builds', tier: 'cheap', gates: ['Accurate'] },
  evidence: { title: 'browser evidence captures', tier: 'browser', gates: ['Accurate'] },
  a11y: { title: 'accessibility check', tier: 'browser', gates: ['Legible'], rows: ['Phone'] },
  interaction: { title: 'interaction speed check', tier: 'browser', gates: ['Smooth'] },
  'drawn-checks': { title: 'drawn model fault checks', tier: 'optional', gates: ['Accurate'], rows: ['Drawn on purpose'] },
  accuracy: { title: 'bus route accuracy', tier: 'optional', gates: ['Accurate'], rows: ['Topographicity'] },
  'cross-zoom': { title: 'cross-zoom corridor consistency', tier: 'optional', rows: ['Across zooms'] },
};

// What no run in this repo can measure yet. These are inherent limits, not
// skipped commands: a command that did not run is listed separately. Both
// collectors print these same words.
export const LIMITS = [
  { id: 'independent-gtfs-truth', text: 'independent GTFS truth', gates: ['Accurate'] },
  { id: 'blind-rider-task', text: 'blind rider task success and completion time', rows: ['Useful'] },
  { id: 'physical-phone', text: 'physical-phone performance and assistive technology', gates: ['Smooth'], rows: ['Phone'] },
  { id: 'complete-contrast', text: 'complete rendered contrast and label association', gates: ['Legible'] },
  { id: 'visual-judgment', text: 'visual judgment of all rubric rows', gates: ['Accurate', 'Legible', 'Smooth'], rows: ROWS.map((r) => r.id) },
  { id: 'all-locations-motion', text: 'all locations and motion frames', gates: ['Accurate'] },
];

/** The unmeasured limit texts, in one order, for both collectors. */
export const limitsFor = () => LIMITS.map((l) => l.text);

/**
 * The checks applicable to a run: cheap checks always, browser checks when the
 * tier has a served map, optional checks only when named.
 */
export function applicableSources({ tier = 'cheap', withSources = [] } = {}) {
  const wanted = new Set(withSources);
  return Object.entries(SOURCES)
    .filter(([id, s]) => (s.tier === 'cheap') || (s.tier === 'browser' && tier === 'browser') || (s.tier === 'optional' && wanted.has(id)))
    .map(([id]) => id);
}

const evidenceFor = (sources, results) => sources.map((id) => ({ source: id, title: SOURCES[id].title, ...(results[id] ?? { verdict: 'unmeasured', worst: 'not run' }) }));

/** One gate: fail if any applicable check failed, unmeasured until all applicable checks have a verdict, else pass. */
export function judgeGate(id, results = {}, applicable = []) {
  const sources = applicable.filter((s) => SOURCES[s]?.gates?.includes(id));
  const evidence = evidenceFor(sources, results);
  const failed = evidence.filter((e) => e.verdict === 'fail');
  if (failed.length) return { verdict: 'fail', worst: failed[0].worst ?? failed[0].title, evidence };
  const missing = evidence.filter((e) => e.verdict !== 'pass');
  if (missing.length || !evidence.length) {
    return { verdict: 'unmeasured', worst: missing.length ? missing.map((e) => `${e.title}: ${e.worst}`).join('; ') : 'no check for this gate', evidence };
  }
  return { verdict: 'pass', worst: null, evidence };
}

/** One row: a failed check wins; then a review card's verdict; otherwise unmeasured. */
export function judgeRow(id, results = {}, applicable = [], card = null) {
  const sources = applicable.filter((s) => SOURCES[s]?.rows?.includes(id));
  const evidence = evidenceFor(sources, results);
  const failed = evidence.filter((e) => e.verdict === 'fail');
  if (failed.length) return { verdict: 'fail', from: 'check', worst: failed[0].worst ?? failed[0].title, evidence };
  const judged = card?.rows?.[id];
  if (judged && ['pass', 'fail'].includes(judged.verdict)) {
    return { verdict: judged.verdict, from: 'card', worst: judged.worst ?? null, evidence };
  }
  return { verdict: 'unmeasured', from: null, worst: evidence.length ? `${evidence.map((e) => `${e.title}: ${e.verdict}`).join('; ')}; no check covers the whole row` : 'no check covers the whole row', evidence };
}

/** The report's overall word: fail if any gate or row failed, pass only if every gate and row passed. */
export function overallOf(gates, rows) {
  const all = [...Object.values(gates), ...Object.values(rows)];
  if (all.some((r) => r.verdict === 'fail')) return 'fail';
  if (all.every((r) => r.verdict === 'pass')) return 'pass';
  return 'incomplete';
}

/** The first row that needs work, in DESIGN's order: a failed row, else the first unmeasured one. */
export function nextWork(rows) {
  const list = ROWS.map((r) => ({ id: r.id, ...rows[r.id] }));
  return (list.find((r) => r.verdict === 'fail') ?? list.find((r) => r.verdict === 'unmeasured') ?? null)?.id ?? null;
}

/**
 * The whole verdict: gates, rows, overall word, scope and every unmeasured
 * entry, from check results. Pure: the CLI supplies the results and the
 * fingerprint, tests supply both.
 */
export function buildReport({ tier = 'cheap', url = null, results = {}, withSources = [], card = null, fingerprint = {}, made = new Date().toISOString() } = {}) {
  const applicable = applicableSources({ tier, withSources });
  const gates = Object.fromEntries(GATES.map((g) => [g.id, judgeGate(g.id, results, applicable)]));
  const rows = Object.fromEntries(ROWS.map((r) => [r.id, judgeRow(r.id, results, applicable, card)]));
  const notRun = applicable.filter((id) => !results[id] || results[id].verdict === 'unmeasured');
  const ran = applicable.filter((id) => results[id] && results[id].verdict !== 'unmeasured');
  const skipped = Object.entries(SOURCES)
    .filter(([id]) => !applicable.includes(id))
    .map(([id, s]) => ({ id, title: s.title, why: s.tier === 'browser' ? 'needs a served map (--url)' : 'optional; name it with --with' }));
  return {
    version: 1,
    made,
    tier,
    url,
    fingerprint,
    gates,
    rows,
    overall: overallOf(gates, rows),
    nextWork: nextWork(rows),
    limits: limitsFor(),
    unmeasured: [...limitsFor(), ...notRun.map((id) => `${SOURCES[id].title} was not run`), ...skipped.map((s) => `${s.title} was not run (${s.why})`)],
    scope: {
      tier,
      url,
      applicable,
      ran,
      notRun,
      skipped,
      note: tier === 'cheap'
        ? 'No browser ran: nothing here measures what a rider sees, how it moves, or a rendered contrast.'
        : 'A browser ran the named checks: captures are samples, not complete rendered contrast or motion.',
    },
  };
}
