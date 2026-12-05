// Lines drawn apart from one family RTD draws once (#306) are listed by their own names. Where
// a street carries all of them and a list that long can't be set, it gives their common name,
// the map's code, once. Which lines those are is read from the routes' own `code`.

/**
 * From the built route features: `{ shorter, full }` for space-separated route lists. `shorter`
 * gives every family wholly in a list by its code; `full` gives a code in a list as its lines.
 */
export function commonNames(features) {
  const families = new Map(); // code -> its lines
  for (const { properties: p } of features) if (p.code && p.mode === 'bus') (families.get(p.code) ?? families.set(p.code, new Set()).get(p.code)).add(p.route);
  const own = new Set(features.map((f) => f.properties.route));
  for (const [code, lines] of families) if (lines.size < 2 || own.has(code)) families.delete(code);
  return {
    shorter(list) {
      let names = String(list).split(' ');
      for (const [code, lines] of families) {
        if (![...lines].every((r) => names.includes(r))) continue;
        const at = names.findIndex((r) => lines.has(r));
        names = names.flatMap((r, i) => (i === at ? [code] : lines.has(r) ? [] : [r]));
      }
      return names.join(' ');
    },
    full(list) {
      return String(list).split(' ').flatMap((r) => (families.has(r) ? [...families.get(r)] : [r])).join(' ');
    },
  };
}
