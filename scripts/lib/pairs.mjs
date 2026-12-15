// The airport buses' own line beside a street they share with the express (#346). The page offsets it
// from the street's line, so it is composed here as long runs: offset piece by piece it broke and
// crossed itself at every joint, changed sides, and stubbed out along every sliver of a ramp.

/** A shared piece shorter than this, in sheet pixels, is a sliver: it gets the line only where the line needs it. */
export const SLIVER = 14;
/** The sharpest turn, in degrees, the line carries straight on through a join. */
const TURN = 75;

const spanOf = (path) => path.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - path[i][0], p[1] - path[i][1]), 0);
const nodeOf = ([x, y]) => `${Math.round(x)},${Math.round(y)}`;

/**
 * `pieces`: the shared streets, { path (sheet pixels, y down), acls, xcls, routes (the airport ones) }.
 * `alone`: the airport buses' own streets, as paths: where one starts, the line has somewhere to go.
 * Returns runs { path, acls, xcls, routes }, each drawn so that the right of its direction, where the
 * page sets the line, is its south side (a north-south run: west), so the line never changes sides.
 */
export function sideLines(pieces, alone = []) {
  const ends = (path) => [nodeOf(path[0]), nodeOf(path.at(-1))];
  const group = new Map();
  const root = (n) => { while (group.has(n)) n = group.get(n); return n; };
  const join = (a, b) => { const [x, y] = [root(a), root(b)]; if (x === y) return false; group.set(x, y); return true; };
  // Long pieces all keep the line; a sliver only where it joins parts nothing else has joined.
  const kept = new Set();
  for (const p of [...pieces].sort((a, b) => spanOf(b.path) - spanOf(a.path))) if (join(...ends(p.path)) || spanOf(p.path) >= SLIVER) kept.add(p);
  // And no sliver left hanging: one with an end that leads nowhere is a stub.
  const onward = new Set(alone.flatMap(ends));
  for (let cut = true; cut;) {
    cut = false;
    const degree = new Map();
    for (const p of kept) for (const n of ends(p.path)) degree.set(n, (degree.get(n) ?? 0) + 1);
    for (const p of kept) {
      if (spanOf(p.path) >= SLIVER || !ends(p.path).some((n) => degree.get(n) === 1 && !onward.has(n))) continue;
      kept.delete(p);
      cut = true;
      break;
    }
  }
  // But where the line would break off short of itself, the slivers that carry it back are kept after all.
  const touching = (n) => [...pieces].filter((p) => ends(p.path).includes(n));
  for (const p of [...kept]) for (const [i, from] of ends(p.path).entries()) {
    if (onward.has(from) || touching(from).filter((q) => kept.has(q)).length > 1) continue;
    const reached = new Set([from, ends(p.path)[1 - i]]);
    const todo = [{ node: from, way: [] }];
    while (todo.length) {
      const { node, way } = todo.shift();
      if (way.length && [...kept].some((q) => ends(q.path).includes(node))) { for (const q of way) kept.add(q); break; }
      for (const q of touching(node)) {
        if (kept.has(q) || spanOf(q.path) >= SLIVER) continue;
        const far = ends(q.path).find((n) => n !== node);
        if (!far || reached.has(far)) continue;
        reached.add(far);
        todo.push({ node: far, way: [...way, q] });
      }
    }
  }
  // At each node, carry the straightest pairs of ends on into each other.
  const at = new Map();
  for (const p of kept) for (const end of [0, 1]) {
    const path = end ? [...p.path].reverse() : p.path;
    const far = path.find((q) => Math.hypot(q[0] - path[0][0], q[1] - path[0][1]) >= 6) ?? path.at(-1);
    const node = nodeOf(path[0]);
    (at.get(node) ?? at.set(node, []).get(node)).push({ p, end, heading: Math.atan2(far[1] - path[0][1], far[0] - path[0][0]) });
  }
  const next = new Map();
  const key = (p) => `${p.acls} ${p.xcls}`;
  for (const meet of at.values()) {
    const turns = [];
    meet.forEach((a, i) => meet.slice(i + 1).forEach((b) => {
      const turn = 180 - Math.abs(((((a.heading - b.heading) * 180) / Math.PI + 540) % 360) - 180);
      if (a.p !== b.p && key(a.p) === key(b.p) && turn <= TURN) turns.push({ turn, a, b });
    }));
    const used = new Set();
    for (const { a, b } of turns.sort((x, y) => x.turn - y.turn)) {
      if (used.has(a) || used.has(b)) continue;
      used.add(a).add(b);
      next.set(`${pieces.indexOf(a.p)}:${a.end}`, b);
      next.set(`${pieces.indexOf(b.p)}:${b.end}`, a);
    }
  }
  const done = new Set();
  const walk = (first, from) => {
    const path = [];
    const routes = new Set();
    for (let p = first, end = from; p && !done.has(p);) {
      done.add(p);
      const forward = end ? [...p.path].reverse() : p.path;
      path.push(...(path.length ? forward.slice(1) : forward));
      for (const r of p.routes) routes.add(r);
      const on = next.get(`${pieces.indexOf(p)}:${end ? 0 : 1}`);
      [p, end] = [on?.p, on?.end];
    }
    const [dx, dy] = [path.at(-1)[0] - path[0][0], path.at(-1)[1] - path[0][1]];
    if (dx + dy / 2 < 0) path.reverse();
    return { path, acls: first.acls, xcls: first.xcls, ae: first.ae, as: first.as, au: first.au, xe: first.xe, xs: first.xs, xu: first.xu, ne: first.ne, ns: first.ns, nu: first.nu, routes: [...routes] };
  };
  const runs = [];
  // From the open ends first, then whatever is left, which runs in a ring.
  for (const p of kept) for (const end of [0, 1]) if (!done.has(p) && !next.has(`${pieces.indexOf(p)}:${end}`)) runs.push(walk(p, end));
  for (const p of kept) if (!done.has(p)) runs.push(walk(p, 0));
  return runs;
}
