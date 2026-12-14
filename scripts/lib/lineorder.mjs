// Whole-network line ordering (issue #16): LOOM's idea, not LOOM's code
// (GPL), and a deterministic hill-climb, not LOOM's ILP. The exact ILP was
// benchmarked (#15) and found too slow for the build; the heuristic cut
// the bus penalty 16% in 0.24 s. This pass starts from the orders the
// caller already ranked (step 4 of sharedtrack.mjs; for buses, the orders
// a bus bundle carries) and keeps any single-line move that lowers the
// LOOM penalty:
//
//   same-segment crossings x `same`, fork crossings x `fork`,
//   separations x `separation` (Bast, Brosi & Storandt 2018, section 3;
//   weights from the #15 benchmark).
//
// The graph is the benchmark's: each bundle (one shared stretch, one
// order) is an edge, and a handover between consecutive bundles along a
// line is a node. At a node, for two lines that both run on:
//
//   - a crossing is their relative order flipping between the bundles.
//     Flipping along one stretch of the same lines (`kind: 'together'`
//     with the same line set on both sides) is a same-segment crossing;
//     any other flip -- the lines part and meet again, or a third line
//     joins or leaves at the node -- is a fork crossing.
//   - a separation is the pair sitting beside each other on one side of
//     the node and not on the other: partners pulled apart.
//
// A line leaving at a node (`exits`, with the side it leaves toward)
// crosses every line it is on the far side of: that is a fork crossing
// too. An exit may leave either bundle of its handover (`at: 'b'` leaves
// `b`, scored in `b`'s own order), so a line branching off past the far
// end of `b` is scored at the same node as one leaving `a`. A handover
// with no `b` is a fan-out at `a`'s end: the pack disperses past that
// end with no bundle beyond it, and its `lines` are the lines running
// on past the end. A line that ends at a bundle must sit outside the
// lines that run on past that end, never between them mid-pack (LOOM's
// periphery condition, the no-stubs rule): a move that stubs a
// terminating line between two running-on lines is refused outright,
// however much penalty it would save, when that terminating entry was
// not already stubbed -- by identity, not just by count, so trading one
// stubbed line for another is refused too. A move that un-stubs a line,
// stubbing nothing new, is allowed. Lines that all begin or end
// together at a bundle's end stub nothing: with no running-on line on
// one side, there is nothing to be between. A component weighted 0 is
// a hard floor as well: no accepted move may raise it (rail stays 0).
//
// One line moves to one other position at a time, and only into a lower
// penalty: that bounds how far any line's slot can drift in one accepted
// move, which is the driftSlots guard the benchmark brief asked for.
//
// Buses run 4 / 1 / 3, rail 0 / 0 / 1: on rail the pass may only remove
// separations, never buy one with a crossing. (Buses today draw one line
// per street, DESIGN.md "Bus routes", so their bundles carry no geometric
// order to climb; the weights are here for any bus bundle that does, and
// the airport pair of #346 keeps its fixed side by design.)

export const BUS_WEIGHTS = { same: 4, fork: 1, separation: 3 };
export const RAIL_WEIGHTS = { same: 0, fork: 0, separation: 1 };

const peripheryWeight = (weights) => weights.periphery ?? (weights.separation > 0 ? weights.separation : 1);

// The LOOM penalty of `bundles` under `handovers`.
// bundles:   [{ id, order: [line...],
//               terminating?: [line | { line, continuing: [line...] }] }]
//             A terminating entry is a line ending at this bundle;
//             `continuing` names the lines running on past that end
//             (default: every other line in the bundle). It stubs the
//             pack when continuing lines lie on both sides of it.
// handovers: [{ a, b, sense = 1, kind = 'together', lines: [line... continuing a -> b],
//               exits?: [{ line, side, at }] }]  side: -1 leaves left of its
//               bundle, 1 right; `at: 'b'` leaves bundle b (default: a).
//               `b` may be null for a fan-out at a's end (see above).
// `sense` -1 when b is drawn the other way round from a along the lines'
// run, so b's order reads reversed in a's frame.
export function scoreOrders(bundles, handovers, weights) {
  const byId = new Map(bundles.map((b) => [b.id, b]));
  const pos = new Map(bundles.map((b) => [b.id, new Map(b.order.map((line, i) => [line, i]))]));
  let same = 0;
  let fork = 0;
  let separation = 0;
  let periphery = 0;
  for (const bundle of bundles) periphery += peripheryOf(bundle, bundle.order);
  const sameSet = (a, b) => {
    const x = byId.get(a)?.order ?? [];
    const y = byId.get(b)?.order ?? [];
    return x.length === y.length && x.every((line) => y.includes(line));
  };
  for (const h of handovers) {
    const a = byId.get(h.a);
    const b = h.b == null ? null : byId.get(h.b);
    if (!a || (h.b != null && !b)) continue;
    const pa = pos.get(h.a);
    const pbRaw = b ? pos.get(h.b) : new Map();
    // Positions in b along the lines' run: reversed when sense is -1.
    const pb = b ? new Map([...pbRaw].map(([line, i]) => [line, b.order.length - 1 - i])) : pbRaw;
    const viewing = (h.sense ?? 1) < 0 ? pb : pbRaw;
    const allLines = h.lines ?? [];
    const lines = allLines.filter((line) => pa.has(line) && pbRaw.has(line));
    const seg = (h.kind ?? 'together') === 'together' && sameSet(h.a, h.b);
    for (let i = 0; i < lines.length; i++) {
      for (let j = i + 1; j < lines.length; j++) {
        const [x, y] = [lines[i], lines[j]];
        if ((pa.get(x) - pa.get(y)) * (viewing.get(x) - viewing.get(y)) < 0) {
          if (seg) same++;
          else fork++;
        }
        const besideA = Math.abs(pa.get(x) - pa.get(y)) === 1;
        const besideB = Math.abs(viewing.get(x) - viewing.get(y)) === 1;
        if (besideA !== besideB) separation++;
      }
    }
    for (const exit of h.exits ?? []) {
      // Scored in the order of the bundle it leaves: `a` by default, `b`
      // when `at: 'b'`. The lines still running on past that end are the
      // handover's lines present in that bundle (for a fan-out, the
      // lines running on past the end in `a`).
      const positions = exit.at === 'b' ? pbRaw : pa;
      const i = positions.get(exit.line);
      if (i === undefined) continue;
      for (const line of allLines) {
        const j = positions.get(line);
        if (j === undefined || j === i) continue;
        // Leaving right from left of a line still running on crosses it,
        // and mirrored.
        if ((i < j && exit.side > 0) || (i > j && exit.side < 0)) fork++;
      }
    }
  }
  const weighted =
    same * weights.same + fork * weights.fork + separation * weights.separation + periphery * peripheryWeight(weights);
  return { same, fork, separation, periphery, weighted };
}

// The terminating entries stubbed mid-pack in `order`, by their index in
// the bundle's terminating list. Identity matters, not just the count: a
// line may appear twice (once per end it terminates at), and a move that
// un-stubs one entry by stubbing another is a new stub, not a wash.
const stubbedEntries = (bundle, order) => {
  const stubbed = new Set();
  (bundle.terminating ?? []).forEach((entry, index) => {
    const line = typeof entry === 'string' ? entry : entry.line;
    const continuing = typeof entry === 'string' || !entry.continuing
      ? order.filter((other) => other !== line)
      : entry.continuing;
    const i = order.indexOf(line);
    if (i < 0) return;
    const sides = new Set(continuing.filter((other) => order.indexOf(other) >= 0).map((other) => Math.sign(order.indexOf(other) - i)));
    if (sides.has(-1) && sides.has(1)) stubbed.add(index);
  });
  return stubbed;
};

const peripheryOf = (bundle, order) => stubbedEntries(bundle, order).size;

/**
 * Hill-climb from the bundles' current orders. Deterministic: bundles,
 * lines and target positions are scanned in input order, the first move
 * that lowers the weighted penalty (and passes the guards above) is
 * kept, and the scan restarts. Returns { orders: Map id -> [line...],
 * before, after, moves } and does not mutate the input.
 */
export function improveOrders(bundles, handovers, weights, { maxPasses = 100 } = {}) {
  const orders = new Map(bundles.map((b) => [b.id, [...b.order]]));
  const current = () => bundles.map((b) => ({ ...b, order: orders.get(b.id) }));
  const before = scoreOrders(current(), handovers, weights);
  let score = before;
  let moves = 0;
  scan: for (let pass = 0; pass < maxPasses; pass++) {
    for (const bundle of bundles) {
      const order = orders.get(bundle.id);
      const stubbed = stubbedEntries(bundle, order);
      for (let from = 0; from < order.length; from++) {
        for (let to = 0; to < order.length; to++) {
          if (to === from) continue;
          const trial = [...order];
          const [line] = trial.splice(from, 1);
          trial.splice(to, 0, line);
          // No-stubs, per line: refuse a trial that stubs a terminating
          // entry that was not already stubbed, however much the count
          // falls or holds. Un-stubbing (a subset of the stubbed entries)
          // is allowed.
          if ([...stubbedEntries(bundle, trial)].some((index) => !stubbed.has(index))) continue;
          orders.set(bundle.id, trial);
          const next = scoreOrders(current(), handovers, weights);
          const zeroRaised =
            (weights.same === 0 && next.same > score.same) ||
            (weights.fork === 0 && next.fork > score.fork) ||
            (weights.separation === 0 && next.separation > score.separation) ||
            (peripheryWeight(weights) === 0 && next.periphery > score.periphery);
          if (!zeroRaised && next.weighted < score.weighted) {
            score = next;
            moves++;
            continue scan;
          }
          orders.set(bundle.id, order);
        }
      }
    }
    break;
  }
  return { orders, before, after: score, moves };
}
