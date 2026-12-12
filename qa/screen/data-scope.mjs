// Which no-browser families a change can affect, from the files it changed (for the CI job, qa/screen/data-checks.mjs).
//
//   node qa/screen/data-scope.mjs BASE_REF     prints "all", "none" or a list like "truth,colour"
//
// A change to the build, the data, the style, the runner, the pins or the baseline can change any family, so it runs
// all of them. A change to one family's own files runs that family (and the families that import them). A change to
// notes, documents, the browser stages or tests changes none, so the job builds nothing and runs nothing.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const FAMILIES = ['truth', 'colour', 'shape', 'relations', 'steady'];

const ALL = [
  /^(scripts|public)\//, /^package(-lock)?\.json$/, /^\.github\/workflows\/screen-data\.yml$/,
  /^qa\/screen\/(data-checks\.mjs|data-scope\.mjs|pins-data\.json|baseline-data\.json)$/, /^qa\/screen\/lib\/data-/,
];
const OWN = {
  truth: [/^qa\/screen\/(truth\.mjs|lib\/feed\.mjs)$/],
  colour: [/^qa\/screen\/(detect\/colour-close\.mjs|lib\/(style-lines|colour)\.mjs)$/],
  shape: [/^qa\/screen\/(shape\.mjs|lib\/shape-.*|detect\/shape-.*)$/],
  // Relations reuse the shape drawing context and truth, so a change there reaches it too.
  relations: [/^qa\/screen\/(relations\.mjs|lib\/(relation|shape)-.*|detect\/(relation|shape|transfer|spacing)-.*)$/],
  steady: [/^qa\/screen\/(steady\.mjs|lib\/(steady-.*|style-lines\.mjs|colour\.mjs|feed\.mjs)|detect\/(steady-.*|colour-ground|truth-colour|feed-doubt)\.mjs)$/],
};

/** The families to run for a list of changed files: 'all', or a subset of FAMILIES (empty: none). */
export function familiesFor(files) {
  const hit = new Set();
  for (const f of files) {
    if (ALL.some((re) => re.test(f))) return FAMILIES;
    for (const [fam, res] of Object.entries(OWN)) if (res.some((re) => re.test(f))) hit.add(fam);
    // A code file in qa/screen that no family owns could still be one it imports: run everything rather than miss it.
    if (/^qa\/screen\/(lib|detect)\/.*\.mjs$/.test(f) && !Object.values(OWN).flat().some((re) => re.test(f)) && !/^qa\/screen\/(detect|lib)\/(chrome|bundle|common|index|label-|name-|names-|lines|spacing|transfer-false)/.test(f)) return FAMILIES;
  }
  return FAMILIES.filter((f) => hit.has(f));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const base = process.argv[2] ?? 'origin/main';
  const files = execFileSync('git', ['diff', '--name-only', `${base}...HEAD`], { encoding: 'utf8' }).split('\n').filter(Boolean);
  const fams = familiesFor(files);
  console.log(fams.length === FAMILIES.length ? 'all' : fams.length ? fams.join(',') : 'none');
}
