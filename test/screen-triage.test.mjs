// The triage record of every note-capped kind (qa/screen/lib/triage.mjs): the minimum-evidence rule,
// each kind's disposition, and the rate a findings list prints beside its count. No browser, no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../qa/screen/config.mjs';
import { RELATION_CONFIG } from '../qa/screen/lib/relation-config.mjs';
import { SHAPE_CONFIG } from '../qa/screen/lib/shape-config.mjs';
import { STEADY_CONFIG } from '../qa/screen/lib/steady-config.mjs';
import { DISPOSITIONS, MIN_EVIDENCE, TRIAGE, enoughEvidence, rateOf, rateText, triageOf, verdictOf } from '../qa/screen/lib/triage.mjs';
import { newMarkdown, night, standingMarkdown } from '../qa/screen/findings-list.mjs';

/** Every kind a family caps at a note, with the family's name. */
const capped = () => [
  ...Object.entries(CONFIG.severity).filter(([, s]) => s === 'note').map(([kind]) => ({ kind, family: 'browser' })),
  ...Object.keys(RELATION_CONFIG.triageNote).map((kind) => ({ kind, family: 'relations' })),
  ...Object.entries(SHAPE_CONFIG.severity).filter(([, s]) => s === 'note').map(([kind]) => ({ kind, family: 'shape' })),
  ...Object.keys(STEADY_CONFIG.triageNote).map((kind) => ({ kind, family: 'steady' })),
];

test('every note-capped kind has a triage record, in its own family', () => {
  const caps = capped();
  assert.ok(caps.length >= 20, `only ${caps.length} capped kinds found`);
  for (const { kind, family } of caps) {
    const entry = triageOf(kind);
    assert.ok(entry, `${kind} is capped but has no triage record`);
    assert.equal(entry.family, family, `${kind} is recorded under ${entry.family}, capped in ${family}`);
  }
});

test('each record is complete: counts, a known disposition, evidence, and the next step when it needs one', () => {
  for (const [family, table] of Object.entries(TRIAGE)) {
    for (const [kind, entry] of Object.entries(table)) {
      assert.equal(typeof entry.judged, 'number', `${kind}: judged`);
      assert.equal(typeof entry.real, 'number', `${kind}: real`);
      assert.ok(entry.real <= entry.judged, `${kind}: more real than judged`);
      assert.ok(DISPOSITIONS.includes(entry.disposition), `${kind}: disposition ${entry.disposition}`);
      assert.ok(entry.evidence, `${kind}: no evidence`);
      if (['repair', 'unrated'].includes(entry.disposition)) assert.ok(entry.next, `${kind}: ${entry.disposition} needs next`);
      if (entry.disposition === 'fault') assert.ok(entry.rationale, `${kind}: a fault needs its threshold rationale`);
      for (const field of ['next', 'rationale']) {
        if (entry[field]) assert.ok(!/too few to rate/i.test(entry[field]), `${kind}: "${entry[field]}" still says too few to rate`);
      }
      assert.equal(verdictOf(entry), entry.disposition === 'fault' ? 'fault' : 'note', `${kind}: verdict`);
    }
  }
});

test('a fault record has the minimum evidence; a repair, retire or unrated record is capped at a note', () => {
  const caps = new Map(capped().map(({ kind, family }) => [kind, family]));
  for (const table of Object.values(TRIAGE)) {
    for (const [kind, entry] of Object.entries(table)) {
      if (entry.disposition === 'fault') {
        assert.ok(enoughEvidence(entry), `${kind}: called a fault without the minimum evidence`);
        assert.ok(rateOf(entry) >= MIN_EVIDENCE.rate, `${kind}: rate under the bar`);
      } else if (entry.disposition !== 'note') {
        assert.ok(caps.has(kind), `${kind}: ${entry.disposition} but not capped at a note`);
      }
    }
  }
});

test('the minimum-evidence rule: 10 judged, or every finding with at least 6, and 70% real', () => {
  assert.deepEqual(MIN_EVIDENCE, { judged: 10, few: 6, rate: 0.7 });
  assert.equal(enoughEvidence({ judged: 12, real: 9 }), true);
  assert.equal(enoughEvidence({ judged: 12, real: 8 }), false, '67% is under the bar');
  assert.equal(enoughEvidence({ judged: 3, real: 3, all: true }), false, '3 of 3 is under the minimum sample');
  assert.equal(enoughEvidence({ judged: 6, real: 5, all: true }), true, '6 judged, 5 real, every finding');
  assert.equal(enoughEvidence({ judged: 6, real: 4, all: true }), false, '4 of 6 is under the bar');
  assert.equal(enoughEvidence({ judged: 6, real: 5 }), false, '6 without `all` is under the sample');
});

test('rateText says the rate, and says unrated only when the sample is too small', () => {
  assert.equal(rateText('label-faint'), 'judged 50% real (6 of 12), 5 could not be told, below the 70% bar');
  assert.equal(rateText('line-wobble'), 'unrated: 100% real (3 of 3, every finding)');
  assert.equal(rateText('shape-off'), 'judged 86% real (6 of 7, every finding)');
  assert.equal(rateText('relation-crossing'), 'unrated: no findings judged yet');
  assert.equal(rateText('colour-close'), null);
});

test('findings lists print the kind rate beside the count, in new and standing lists', () => {
  const input = {
    made: '2026-12-14T00:00:00Z', summary: {},
    groups: [{
      id: 'g1', key: 'label-faint|-|x', kind: 'label-faint', family: 'browser', target: 'x', count: 3, rank: 1, places: 1,
      drawings: ['1'], themes: ['light'], worst: { text: 'a name too faint', measure: { faint: 0.4 }, threshold: { share: 0.25 } }, decision: {},
    }],
  };
  const store = { version: 1, groups: {} };
  const r = night({ input, store });
  assert.match(newMarkdown(store, r.changes, input), /this kind: judged 50% real \(6 of 12\), 5 could not be told, below the 70% bar/);
  const second = night({ input: { ...input, made: '2026-12-15T00:00:00Z' }, store });
  assert.match(standingMarkdown(second.standing, second.changes), /### A name too faint to read \(1\) · judged 50% real \(6 of 12\), 5 could not be told, below the 70% bar/);
});
