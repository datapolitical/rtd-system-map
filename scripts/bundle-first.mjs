// The first-frame bundle (#587): pages load one minified module for everything
// the opening frame draws statically, instead of thirteen module requests.
// On a slow link every request is a round trip wave and every unminified byte
// counts against the 2.5 s rtd:main budget, so the static graph is packed
// once, at build time, and committed (public/js/sheets/first.js is git-kept,
// rebuilt by this script; scripts/publish-check.mjs fails a deploy whose
// committed bundle is stale).
//
// Scope, deliberately narrow:
//   - Dynamic imports stay exactly as main.js wrote them (pick/say/locate/
//     key/key-slot/faults/live/panel/search/... load after sheetsready or on
//     first use). The plugin below externalises every dynamic import so
//     esbuild neither packs nor splits them; their specifiers resolve against
//     the bundle's URL, which sits beside main.js in js/sheets/, so
//     './pick.js', '../locate.js' etc. still land on the source files.
//   - MapLibre stays an external modulepreload too. It derives its worker
//     URL from its own module URL (./maplibre-gl-worker.mjs beside
//     vendor/maplibre-gl.mjs); packing it into js/sheets/ broke that (the
//     #587 prototype 404'd the worker and the map never settled). Packing it
//     would also couple the bundle to a MapLibre version bump. Its ~298 KB
//     gz is already minified upstream; ours is the saving.
//   - import.meta.url inside the bundle is js/sheets/first.js, the same
//     directory as main.js, so every `new URL('../../data/...', import.meta.url)`
//     (and style.js's glyphs URL, zoomin's landmarks) resolves unchanged.
//
//   node scripts/bundle-first.mjs          rebuild public/js/sheets/first.js
//   node scripts/bundle-first.mjs --check  exit 1 if the committed bundle is stale
import { build } from 'esbuild';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const BUNDLE = path.join(ROOT, 'public/js/sheets/first.js');
const ENTRY = path.join(ROOT, 'public/js/sheets/main.js');

// Dynamic imports are deferred work (main.js, "defer: dynamic import() after
// sheetsready"): leave every one of them a runtime import in the bundle.
const keepDynamic = {
  name: 'keep-dynamic-imports-external',
  setup(b) {
    b.onResolve({ filter: /.*/ }, (args) => (args.kind === 'dynamic-import' ? { path: args.path, external: true } : undefined));
  },
};

export async function bundleFirst() {
  const result = await build({
    entryPoints: [ENTRY],
    bundle: true,
    format: 'esm',
    target: 'es2022',
    minify: true,
    write: false,
    legalComments: 'none',
    // MapLibre is preloaded beside the bundle and derives its worker URL
    // from its own location; pack only our code around it. The external
    // specifier must be the absolute URL the page preloads: esbuild preserves
    // a relative external verbatim, so first.js would import
    // '../../vendor/maplibre-gl.mjs' (a second fetch of the same module) and,
    // with hoisting, evaluate AFTER our code — which pushed rtd:main past
    // maplibre's own download (#587 measured: bundle 2.99 s vs 2.48 s).
    external: ['/vendor/maplibre-gl.mjs'],
    plugins: [keepDynamic],
    logLevel: 'silent',
  });
  return result.outputFiles[0].text;
}

// Run the CLI only when this file is the entry point. Importing it (the #587
// check in load-speed.test.mjs needs bundleFirst) must have no side effects:
// the CLI's default branch rewrites first.js, which used to race that test's
// read of the committed bundle and flake the stale-bundle check (#1093).
const isEntry = process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntry) {
  if (process.argv[2] === '--check') {
    const built = await bundleFirst().catch((e) => { console.error(`first.js: ${e.message}`); process.exit(2); });
    const committed = await readFile(BUNDLE, 'utf8').catch(() => null);
    if (committed !== built) {
      console.error('public/js/sheets/first.js is stale: run `node scripts/bundle-first.mjs` and commit it (#587)');
      process.exit(1);
    }
  } else {
    const { writeFile } = await import('node:fs/promises');
    const built = await bundleFirst();
    await writeFile(BUNDLE, built);
    console.log(`Wrote public/js/sheets/first.js (${built.length} bytes)`);
  }
}
