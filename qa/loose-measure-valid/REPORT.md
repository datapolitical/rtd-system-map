# Valid loose vs packed three-way first-visit measurement — correcting job 1049

Measurement only — no production code changed. Harness: `measure.mjs` in this
folder (the `qa/589-measure` harness at `587e3f9f`, copied in and given a
`--variant`/`--suffix` switch; `measure589-base.mjs` is the unmodified copy).
Raw numbers: `raw-loose.json`, `raw-packed.json`, `raw-proto.json` (10 runs
each: 5 reps × light/dark). Screenshots: `shots/` (one PNG per run at
`rtd:load`).

## Correction of job 1049

Job 1049's loose mark is **invalid and must not be cited**. In this checkout
job 1049 left no branch, commit, or folder (searched all refs for
`1049`/`loose`/`prefetch` messages and `qa/` trees), so the correction is
against its described method as relayed in this job's brief: a loose run
against the copied live build — packed `public/tiles/*.pmtiles` only, no
loose `.pbf` tree on disk. That shape blanks transit (the #694 failure: 0.00%
saturated pixels, ground only) while the page still reaches its marks after
the map times out on missing tiles, so its "loose" time measured a broken
page, not loose delivery. This job replaces it with a genuinely loose tree
(§ Loose tree) verified by PNG (§ PNG verification) in all three variants.

## What was measured

- **Code/base:** branch `mac/loose-measure-valid` at `a837f1d0`. Built data
  reused via `scripts/job-prepare.sh` (already present; no `npm ci`/`install`).
- **Profile:** cold first visit, fresh Chromium context per run, 390×844,
  deviceScaleFactor 2, mobile+touch, CPU throttled 4×, real Mac GPU
  (`ANGLE Metal Renderer: Apple M2 Pro`, via `qa/perf/browser-args.mjs`),
  Typical 4G only (9 Mbps down, 3 Mbps up, 170 ms RTT, CDP network
  emulation) — DESIGN.md Quality floor "Speed". Light and dark, 5 reps each.
- **Times** are the page's own marks: FCP, `rtd:main`, `rtd:map-made`,
  `rtd:load` (= `sheetsready`, first drawn sheet), `rtd:idle`. All numbers
  below are medians of 5.
- **Server:** `qa/perf/serve-range.mjs` on `PORT=8790` serving `public/`
  (206 ranges for `.pmtiles`, as Cloudflare Pages does). `npm run dev` was
  attempted on 8790 and failed on a pre-existing `scripts/dev.mjs:12`
  ReferenceError (`root` used before initialization); the range server —
  the same one the #589 harness uses — served all runs instead. No
  `dev:live` was needed: the opening Network view does not depend on the
  Live relay, and 8791 was left unused.

### The three variants (same built tiles, three delivery shapes)

| Variant | URL | Tiles served | Head stamps |
|---|---|---|---|
| **loose** | `/?tiles=loose` | loose `.pbf` tree cut fresh (§ below) | ignored (loose branch) |
| **packed** (baseline) | `/` | 24 PMTiles archives | restamped (below) |
| **proto** (proto-prefetch shape) | `/` | same 24 archives | `data-archives=""`, `data-ranges="{}"` stripped |

"Proto" is defined here as the pre-#577 packed shape with no build-time
stamps: the head script must fetch `archives.json`, then each archive's
16 KiB header, then its root directory, then the tiles — the serial
discovery chain that `scripts/poster.mjs` stamps exist to remove (#297;
`qa/perf/pmtiles297/REPORT.md`: first tile range at 1,591 ms unstamped vs
925 ms warmed). No branch in this repo carries a variant literally named
"proto-prefetch" (searched all refs); if job 1049 meant a codebase
prototype branch, that code is not in this checkout and this shape is the
repo-tooling equivalent. The report states the definition rather than
guessing silently.

## Loose tree (genuinely loose, no packing step)

The copied build had only packed archives (24 `.pmtiles`, 0 `.pbf`), and
`scripts/pack-tiles.mjs` has no unpack inverse. The loose tree was therefore
re-cut from the on-disk built drawings with the repo's own tooling, without
the `--remove-loose` packing/removal step:

- `node scripts/tiles.mjs` — cuts sheet/routes GeoJSON plus the committed
  basemap pack into `public/tiles/<family>/<z>/<x>/<y>.pbf`, then packs
  (without removing loose): "Cut 7791 sheet tiles and unpacked 7733 ground
  tiles … packed 15516 tiles into 24 PMTiles archives". On disk after:
  **15,524 `.pbf` files** alongside the 24 archives (124 MB total).
- The recut produced new content-hashed archive names, so the committed
  `public/index.html` stamps pointed at missing files (9 stamped sheet
  archives missing; `data-ranges` sheet file missing — the #694 shape).
  `node scripts/poster-build.mjs` restamped the page from the built
  archives (24/24 stamped files exist; `data-ranges` 27 entries: 15 ground
  + 12 sheet-1). A first recording flaked to ground-only `data-early`
  (`{"ground":10}`); a rerun recorded production's `{"ground":10,"sheet-1":10}`
  and that restamp was used. Tracked `public/` changes from the rebuild
  were restored before committing; measurements are of the on-disk build.

## PNG verification — transit drawn in every variant

Every run's screenshot was taken at `rtd:load`. All 30 PNGs (10 per variant)
are byte-identical within theme across variants and reps:

- Light: md5 `180b55cd…`, 438,898 bytes, **4.35% saturated pixels**
  (max−min channel > 70, sampled every 4th pixel; 780×1688) — coloured
  rail/bus lines, stations and labels.
- Dark: md5 `65adaaab…`, 397,896 bytes, **3.78% saturated**.

Read by eye (loose/packed/proto rep-1 light): full opening sheet — lines
A/B/C/E/G/N/R/T/W, Union Station, Westminster, Littleton/Mineral — no
"Loading…", no blank ground. Compare the invalid shape: `qa/694-capture`
matrix at 0.00% saturated (ground only). The loose control here draws the
identical picture to packed, so the timings below compare delivery shapes
of the same drawing, not a drawing against a blank page.

## Results — Typical 4G first visit (medians of 5)

### Ready time and stages, ms

| Variant · theme | FCP | `rtd:main` | `rtd:map-made` | **`rtd:load` (ready)** | idle | map-made→load |
|---|---|---|---|---|---|---|
| loose · light | 340 | 758 | 1,464 | **2,006** (1,985–2,062) | 2,069 | 532 |
| loose · dark | 340 | 759 | 1,476 | **2,018** (1,992–2,063) | 2,083 | 543 |
| packed · light | 344 | 759 | 1,614 | **2,200** (2,171–2,232) | 2,286 | 587 |
| packed · dark | 340 | 758 | 1,626 | **2,210** (2,183–2,249) | 2,299 | 590 |
| proto · light | 340 | 756 | 1,766 | **2,526** (2,521–2,550) | 2,609 | 763 |
| proto · dark | 336 | 753 | 1,765 | **2,531** (2,517–2,559) | 2,612 | 766 |

Deltas to ready (light; dark is the same within 12 ms): **packed − loose =
+194 ms; proto − packed = +326 ms; proto − loose = +520 ms.** Spreads are
tight (±30 ms); the ordering loose < packed < proto holds in every rep.

### Bytes and requests to ready

| Variant | Total | Modules | Tiles | Glyphs | Font | Data | Requests |
|---|---|---|---|---|---|---|---|
| loose | 785 KB | 407 KB | 207 KB (12 `.pbf`) | 77 KB | 39 KB | 22 KB | 37 |
| packed | 817 KB | 438 KB | 208 KB (12 ranges) | 77 KB | 39 KB | 22 KB | 40 |
| proto | 851 KB | 438 KB | 243 KB (12 tiles + headers/dirs) | 77 KB | 39 KB | 22 KB | 46 |

Tile payload bytes are the same drawing in all three (207–208 KB); proto
adds 35 KB of `archives.json` (×2), 16 KiB headers (×2) and directories.
Packed adds 31 KB of modules over loose (`pmtiles.js`/`pmtiles.mjs`/
`fflate.mjs` deferred set, as in `qa/589-measure`).

### Where the gap is (rep-1 waterfalls in `raw-*.json`)

- **Loose:** all 12 `.pbf` start at ~260 ms from the head script and finish
  by ~1,430 ms — before `rtd:map-made` (1,462 ms). Tiles gate nothing;
  the 532 ms window is draw compute.
- **Packed (stamped):** 12 direct ranges also start at ~267 ms from the
  head script (no header chain: ranges are stamped), but requests queue
  behind the module graph on the throttled pipe and finish at ~1,920 ms,
  ~280 ms before ready. `map-made` is 150 ms later than loose (1,614 vs
  1,464) because the PMTiles modules join the load; the window itself is
  only 55 ms longer.
- **Proto (unstamped):** first tile byte waits for `archives.json`
  (0.8 KB, ~290–970 ms under throttle) → headers (971 ms) → directories
  (1,180 ms) → tiles (1,360 ms start, last end 2,450 ms). That serial head
  chain is the +326 ms over packed, consistent with the #297 measurement.
- `rtd:main` is identical (~755 ms) in all three: delivery shape does not
  move the module graph at 9 Mbps. TBT in the window: loose 134–146 ms,
  packed 85–99 ms, proto 58–79 ms (median); long-task counts are small in
  all three and do not change the ordering.

## Principles quoted

Judged against Principle 2 first (load speed is part of "use"), with
Principle 1 as the constraint:

> 1. **Nothing a rider acts on is wrong:** which line, which station, how
>    often, where it goes. A drawing may be tidied; a fact may not
>    (`docs/principles.md`).

> 2. **It is a pleasure to use, and everything can be read.** Second only to
>    the facts (Chris, 2026-12-12: "UX is the most important thing other than
>    it being informationally accurate"). Every pan, zoom and tap answers at
>    once and stays smooth on a mid-range phone; whatever a rider pans or
>    zooms to is already drawn; nothing makes them wait, hunt or tap twice
>    (`docs/principles.md`).

And the Quality floor's Speed line (DESIGN.md):

> **Speed:** a usable map in under 2 seconds on a mid-range phone over
> typical 4G (170 ms latency, 9 Mbps, a 4x slower CPU), with slow 4G (150 ms,
> 1.6 Mbps) as a stretch.

Against that line at Typical 4G: loose ready is **2,006 ms — at the 2 s
line**; packed is **2,200 ms (+194 ms over)**; proto is **2,526 ms**.
Principle 1 holds in all three here (identical PNGs, complete first sheet
at ready) — the invalid job-1049 loose shape would have traded a complete
sheet for a faster mark, which Principle 1 forbids: a `rtd:load` that
fires on a ground-only page is not a usable map by Principle 2 either,
however fast. Any future change that pursues loose-level times under
packed delivery must keep the stamps (or an equivalent direct start) and
prove the sheet drew, as this measurement does.

## Limits

- One runner (Apple M2 Pro, Metal GPU), headless Chromium, CPU 4×, network
  CDP-emulated. Absolute numbers will differ on a real mid-range phone;
  the ordering and stage split are the finding. Emulation does not
  establish physical-phone performance (`docs/evaluation.md`).
- Local range server (gzip, loopback TTFB 2–3 ms) vs production brotli/
  Cloudflare (TTFB 68–75 ms live in `qa/loadspeed-1214`): bytes-to-ready
  are within a few percent; the proto chain would cost more against a
  real RTT than here, so +326 ms is a lower bound on the stamp's value.
- "Proto-prefetch" is defined in § What was measured; no such named variant
  exists in this repo's refs. If a prototype branch was meant, its code was
  not in this checkout (gh blocked; job 1049 left no ref).
- `npm run dev` failed before serving (`scripts/dev.mjs:12` TDZ bug,
  pre-existing on this base); the harness's own range server on 8790
  served every run. `dev:live`/8791 unused (opening view independent).
- Each variant ran as its own 10-run batch (proto → packed → loose), not
  interleaved; machine load was steady (spreads ±30 ms) and `rtd:main`
  agrees to ±4 ms across variants, so batch order does not explain the
  gaps. All runs log the same 3 non-tile 404s (present in `qa/694-capture2`
  server-B cells; pixels identical, verdict unaffected).
- PNG verification: 3 images read directly; all 30 counted (saturated
  share + md5 identity within theme). No pan/zoom, no return-visit.

## Servers

- Range server PID 37691 (`qa/perf/serve-range.mjs public 8790`), started
  by this job and stopped by exact PID at the end. `npm run dev` PID 37275
  exited on its own with the `dev.mjs` error above. No process was killed
  by name or pattern; `npm ci`/`install` never ran.

## Evidence

- `measure.mjs` — three-variant harness (589 base + `--variant`/`--suffix`).
- `measure589-base.mjs` — unmodified `qa/589-measure/measure.mjs` (`587e3f9f`).
- `raw-loose.json`, `raw-packed.json`, `raw-proto.json` — 10 runs each:
  marks, waterfalls, groups, medians.
- `shots/*.png` — 30 opening-sheet captures at `rtd:load` (rep-1 light in
  each variant read by eye; all counted above).
- `index.html.orig-stale`, `index.html.restamped-packed` — the copied
  page's stale stamps and the restamped page the packed/proto runs used
  (proto = restamped with `data-archives`/`data-ranges` emptied).
- `packed-rep1-test.json`, `loose-rep1-test.json`, `proto-rep1-test.json`,
  `proto-check.json` — single-rep development runs (the first packed rep
  used the ground-only flake stamps; superseded by `raw-packed.json`).
