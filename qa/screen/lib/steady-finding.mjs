// The finding every steady check returns (the suite's shape, as detect/colour-close.mjs makes it) and the
// cap that keeps a kind under 70% real at a note (qa/screen/notes/steady.md, "Triage").
import { STEADY_CONFIG } from './steady-config.mjs';

export const RULE = 'STEADY';
export const STEADY_KINDS = ['steady-presence', 'steady-style', 'colour-ground', 'truth-colour', 'feed-doubt'];

/** The severity a kind may have: `wanted`, but a note while the kind is named in triageNote. */
export const capped = (cfg, kind, wanted) => (wanted === 'fault' && cfg.triageNote?.[kind] ? 'note' : wanted);

/** key: kind|drawing|theme|target (+ rule), so collect.mjs de-duplicates as it does for the other kinds. */
export function steadyFinding({ cfg = STEADY_CONFIG, kind, rule = null, drawing = null, theme = null, target, severity = 'fault', text, measure = null, threshold = null, view = null, evidence = {} }) {
  return {
    kind,
    rule: RULE,
    sub: rule,
    drawing: drawing === null ? null : String(drawing),
    theme,
    target: String(target),
    key: [kind, rule, drawing ?? '-', theme ?? '-', target].filter((x) => x !== null).join('|'),
    severity: capped(cfg, kind, severity),
    text,
    measure,
    threshold,
    ...(view ? { view } : {}),
    evidence,
  };
}
