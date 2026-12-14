// qa/screen/lib/triage.mjs — the minimum-evidence rule and the record of every note-capped kind.
//
// A kind is a fault only when its findings have been judged one by one and the evidence says the
// rule is right most of the time:
//
//   - at least MIN.judged findings judged, and at least MIN.rate of them real (the sentence true of
//     the picture and a rider would see a fault); or
//   - when a whole run raises fewer than MIN.judged, every one of them judged, at least MIN.few of
//     them judged, and the same rate. MIN.few is 6: the smallest sample where the 70% bar needs 5
//     real findings, so one lucky pick cannot carry a kind.
//
// A kind under that bar is a note. It is never described as "too few to rate": its record states
// how many were judged, its rate, and the next step that would give it evidence (`next`).
//
// Each family config holds its own `triage` records (config.mjs, lib/relation-config.mjs,
// lib/shape-config.mjs, lib/steady-config.mjs), so a kind's rate sits beside its thresholds:
//   { judged, real, all?, disposition, evidence, next?, rationale? }
// `disposition` is one of:
//   fault    at the bar and staying a fault (with `rationale`: why its threshold is where it is)
//   repair   under the bar: a note until the named repair is made and the kind is re-judged
//   retire   the rule cannot be judged or duplicates another check: drop the kind
//   unrated  too few findings to judge: a note until `next` gives it evidence
//   note     a note by design, never a fault (a finding about RTD's feed, not the map)
import { CONFIG } from '../config.mjs';
import { RELATION_CONFIG } from './relation-config.mjs';
import { SHAPE_CONFIG } from './shape-config.mjs';
import { STEADY_CONFIG } from './steady-config.mjs';

export const MIN_EVIDENCE = { judged: 10, few: 6, rate: 0.7 };
export const DISPOSITIONS = ['fault', 'repair', 'retire', 'unrated', 'note'];

/** Each family's records, in the order a kind is looked up. */
export const TRIAGE = {
  browser: CONFIG.triage ?? {},
  relations: RELATION_CONFIG.triage ?? {},
  shape: SHAPE_CONFIG.triage ?? {},
  steady: STEADY_CONFIG.triage ?? {},
};

/** The record of `kind`, with its family; null when the kind was never capped. */
export function triageOf(kind) {
  for (const [family, table] of Object.entries(TRIAGE)) if (table[kind]) return { family, kind, ...table[kind] };
  return null;
}

/** real / judged, or null when nothing was judged. */
export const rateOf = (entry) => (entry && entry.judged > 0 ? entry.real / entry.judged : null);

/** Whether the record has the minimum evidence the rule asks for. */
export function enoughEvidence(entry) {
  if (!entry || !entry.judged) return false;
  const minimum = entry.judged >= MIN_EVIDENCE.judged || Boolean(entry.all && entry.judged >= MIN_EVIDENCE.few);
  return minimum && rateOf(entry) >= MIN_EVIDENCE.rate;
}

/** 'fault' when the record says fault and has the evidence; 'note' otherwise. */
export function verdictOf(entry) {
  return entry?.disposition === 'fault' && enoughEvidence(entry) ? 'fault' : 'note';
}

/** One line for a findings list: "judged 33% real (4 of 12)" or "unrated: 20% real (1 of 5)". */
export function rateText(kind) {
  const entry = triageOf(kind);
  if (!entry) return null;
  if (!entry.judged) return 'unrated: no findings judged yet';
  const rate = `${Math.round(rateOf(entry) * 100)}% real (${entry.real} of ${entry.judged}${entry.all ? ', every finding' : ''})`;
  const told = entry.cannotTell ? `, ${entry.cannotTell} could not be told` : '';
  const sample = entry.judged >= MIN_EVIDENCE.judged || (entry.all && entry.judged >= MIN_EVIDENCE.few);
  if (!sample) return `unrated: ${rate}${told}`;
  return `judged ${rate}${told}${rateOf(entry) >= MIN_EVIDENCE.rate ? '' : ', below the 70% bar'}`;
}
