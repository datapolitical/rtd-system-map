# #587 load speed: why maplibre arrived last, and the fix

Profile (the issue's): first visit, cold context (service workers blocked, cache
disabled), 390x844 Chromium, CPU 4x, 1.6 Mbps down / 150 ms RTT. Five runs per
theme, `qa/587-load/measure.mjs` against `qa/perf/serve.mjs` (gzip, HTTP/1.1).
`rtd:main` is the page's own mark at the top of `main.js`, which runs only after
its whole static module graph — including `maplibre-gl.mjs` (293 KB on the wire)
— has downloaded and parsed.

## Before (median of 5)

| theme | rtd:main | runs | spread | rtd:load median | maplibre downloaded median |
|---|---|---|---|---|---|
| light | 4144 ms | 4144, 4095, 4173, 4112, 4170 | 4095–4173 | 5528 ms | 4033 ms |
| dark | 4162 ms | 4175, 4127, 4229, 4089, 4162 | 4089–4229 | 5290 ms | 4091 ms |

Waterfall diagnosis (every run identical): `maplibre-gl.mjs` is *requested* 5th
(~0.22–0.36 s) but *finishes* 29th, after 28 other requests and ~400 KB. On one
throttled link every early byte shares the same bandwidth, and the queue order
served the font preload, the glyph and tile `fetch()`es, the (twice-fetched)
css, and the meta/sheets preloads before the one module `main.js` cannot run
without. Parse after download is only ~60–170 ms; this is ordering, not CPU.

Tried first, measured no effect on this profile: `fetchpriority="high"` on the
maplibre/main/style modulepreloads and `"low"` on font/meta/sheets/css, and
`priority: 'low'` on the glyph/tile fetches (2 runs: rtd:main 4255, 4168 ms —
unchanged). Under aggregate throttling a priority hint does not create
bandwidth; the competing bytes had to not start until maplibre was in.

## Fix (`public/index.html` only, plus tests)

- `maplibre-gl.mjs`, `main.js`, `style.js` (then the remaining first-frame
  modules) are modulepreloaded first, `fetchpriority="high"` — on HTTP/2 prod
  this also gives the graph the streams first.
- A head script defines `window.maplibreLoaded`, resolving when the
  maplibre modulepreload finishes (resource observer; 8 s timeout fallback).
  Everything the first frame needs only *after* the map can run starts then,
  still before its first use:
  - glyphs and opening tiles (`fetch(..., {priority:'low'})`): the map asks for
    them only after meta/sheets and the constructor; if it ever asks earlier,
    `main.js`'s protocol falls back to fetching itself (`readEarly`).
  - `maplibre-gl.css`: present in the head but `disabled`, enabled at the gate
    (one fetch, not the old media=print double fetch; needed only from the
    map's constructor on).
  - `loadlog.js`: dynamic `import()` at the gate (it only reads timings after
    `sheetsready`).
  - the UI font: no preload link; the chrome is in the phone's font until the
    gate adds `html.fonts-ready` (the same transient as before, when the font
    swapped in on arrival) — the map's own lettering uses glyph files, not this.
  - meta/sheets preload links removed: `main.js` fetches them as it starts.
- The shader warm-up still starts at once (parallel GPU work for the first
  draw; gating it cost first-frame time for ~35 ms on rtd:main, measured).

## After (median of 5, same profile/server)

| theme | rtd:main | runs | spread | rtd:load median | maplibre downloaded median |
|---|---|---|---|---|---|
| light | 2649 ms | 2649, 2695, 2643, 2708, 2549 | 2549–2708 | 4720 ms | 2580 ms |
| dark | 2628 ms | 2671, 2596, 2562, 2710, 2628 | 2562–2710 | 4765 ms | 2523 ms |

rtd:main improves ~1.5 s (36%) in both themes; rtd:load (first frame) also
improves ~0.6–0.8 s, so nothing the rider waits for got later. **2.5 s is not
reached on this local harness** (median 2.63–2.65 s, 130–150 ms over). What
remains before maplibre lands is the HTML (20 KB gz), the graph itself
(main+style+small modules ≈76 KB) and maplibre (293 KB gz): ~390 KB at
1.6 Mbps is ~2.0 s of pure transfer before RTT waves. Inlining the eight small
graph modules would save ~16 KB and one request wave (~0.1 s) at the cost of
restructuring module boundaries other code imports — not done. Note the local
harness is HTTP/1.1+gzip; prod serves brotli over HTTP/2, where the priority
hints also apply — not measured here, not claimed.

## Screenshots

`evidence/before-{light,dark}.png` / `evidence/after-{light,dark}.png`:
opening view at 390x844, light and dark, cold load on wrangler (`shoot.mjs`),
after `sheetsready`, poster removal and tile settling. **Pixel-identical
before/after in both themes: 0 of 1,316,640 pixels differ** (also verified on
`serve.mjs`). Caveat: in this sandbox copy the transit layers do not render in
either version (data/tiles are a copy of mini's live build against this
branch's code; basemap, labels and chrome are identical and no console or
request errors), so these shots prove the change alters no pixel of the
opening view here, not that transit lines draw — that needs a matched build.

## Tests

`test/load-speed.test.mjs` gains the #587 ordering test (fails on the pre-fix
`index.html`: 8 pass / 1 fail; passes with the fix). `test/pages.test.mjs`'s
glyph-list reader updated to the gated fetch loop's shape (same invariant: the
fetched fonts are exactly those the opening sheet letters with).
