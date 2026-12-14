# Load speed: defer non-first-frame modules behind dynamic import()

Principle served: **2 (a pleasure to use — every tap answers at once)**,
without touching Principle 1: nothing a rider acts on changes; modules move
only past the first frame, and every control awaits its import when tapped
immediately after first paint.

## What moved

`public/index.html` preloaded 19 modulepreloads at ~300 ms, so maplibre-gl
(300 KB wire) and main.js shared the 9 Mbps link and 4×-CPU parse with every
other module before the map could build. The preload list now holds only the
first frame's set, and `public/js/sheets/main.js` loads the rest dynamically
after `sheetsready` (the `rtd:load` event) or on first use, following the
pattern `live.js` and the panel already used:

- **Still preloaded / static (first frame):** `maplibre-gl.mjs`, `main.js`,
  `style.js` (+ `color.js`, `zoomin.js`), `drawing-handoff.js`, `fit.js`,
  `view.js`, `keepout.js`, `route-stops.js`.
- **Deferred (dynamic `import()` after sheetsready, or awaited on use):**
  `pick.js`, `say.js`, `live-phrases.js`, `address.js` (awaits in parallel
  with meta/sheets so share links open exactly), `locate.js` (button tap
  forwards until init lands; Go awaits it), `key.js`, `key-slot.js`,
  `faults.js` (observes only; starts after the first frame), plus their
  pull-ins `often.js`/`frequency.js`.
- **`public/_headers`:** no JS `Link` preload; the header states the policy
  (index.html's list is the only JS preload) and serves `/js/*` with
  `max-age=0, must-revalidate` so code changes reach riders at once.

No control is hidden and nothing changes visually: same buttons, same cards,
same speech. `say()` falls back to the same words while `say.js` is in
flight, and card speech is re-said once it lands.

## Measurement

Method (Chris's): local wrangler server of this branch vs `main` (the same
tree with only the deferral stashed), 390×844 Chromium, cold context
(service workers blocked, cache disabled), **9 Mbps / 150 ms RTT / 4× CPU**,
5 runs each. First frame by pixels: saturated-ink fraction per 25 ms
screenshot, counted only once the poster's `gone` class is set (the sketch
itself is saturated ink, so colour alone fired on the sketch — verified by
reading the crossing screenshots). `rtd:load` is the page's own mark.
Tiles were re-cut locally (`node scripts/tiles.mjs`) first: the copied
`public/tiles` lacked zoom-10 sheet tiles, which made even `main` draw
ground-only here.

| | median first frame (px) | median `rtd:load` |
|---|---|---|
| before (main) | **4459 ms** (4459, 3365, 5735, 3905, 5733) | **3496 ms** |
| after (this branch) | **3261 ms** (5569, 3254, 4351, 3261, 3225) | **3213 ms** |

Median first frame −1198 ms (−27%), `rtd:load` −283 ms. Runs are noisy under
swiftshader; the medians are the report. Waterfall proof (run ends,
relative): before, `locate.js@828ms`, `key.js@655ms`, `pick.js@487ms` all
finished before the map built; after, `faults.js@3518ms`,
`locate.js@3529ms`, `pick.js@4582ms`, `key.js@4596ms` land after the first
frame. Crossing-frame screenshots were read: before run 3 and after run 4
both show the full drawn sheet (rail lines, stations, labels), not the
sketch or ground-only.

Controls tapped right after first paint (headless Chromium, same harness):
map tap → card "E and C Lines" with speech; Key button → panel with 13 rows;
locate tap → answered ("Location permission denied…" with no grant, as headless);
zoom step 10→11; fault reporter installed. No page errors.

Harness: `qa/perf/load-speed-measure.mjs <url> <reps> <out.json> <shotdir>`.

## Tests

New `test/load-speed.test.mjs` (5 tests): preload list excludes every
deferred module and includes the first-frame set; main.js has no static
import of a deferred module and reaches each by dynamic `import()`;
deferred loading starts only at/after `sheetsready`; `_headers` has no JS
`Link` preload; deferred modules still export what callers await (tap-after-
first-paint path). Verified failing without the change: tests 1–3 fail on
the pre-deferral tree (stash of the three production files), pass with it.

Updated to the new shape (they asserted the old static list):
`test/pages.test.mjs` (static imports must be preloaded; dynamic ones are
load-speed's list) and `test/key-slot.test.mjs` (scoring now loads via
`import('./key-slot.js')`).

Full run of the touched suites: 99 tests, 98 pass. The one failure
(`pages.test.mjs` "continuous drawings…tiles retain precision", 12 !== 13)
fails identically on the unmodified tree — pre-existing, unrelated.

## Files

- `public/index.html` — preload list trimmed to the first frame.
- `public/_headers` — preload policy + `/js/*` cache header.
- `public/js/sheets/main.js` — dynamic loaders, `sheetsready` kickoff,
  tap/use awaits and synchronous fallbacks.
- `test/load-speed.test.mjs`, `test/pages.test.mjs`, `test/key-slot.test.mjs`.
- `qa/perf/load-speed-measure.mjs` — the measurement harness above.
