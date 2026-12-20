# #904: what keeps `isStyleLoaded()` false during a continuous zoom

Diagnosis only: no production code changed (the handoff file is untouched, as #891/PR #905
owns it). Branch `mac/904-style-loaded`, from `3e04dea34`.

## Verdict

`map.isStyleLoaded()` is false through a zoom because **two things keep re-arming
`TileManager.loaded()`**, and neither is the zoom itself:

1. **The keep-out overlay rewrites its GeoJSON every 120 ms while the map moves.**
   `watchKeepout` (`public/js/sheets/keepout.js:140-172`) calls `source.setData` from
   `map.on('move')` whenever the unprojected cell positions change. `TileManager.loaded()`
   checks `this._source.loaded()` *before* it checks `used`
   (`node_modules/maplibre-gl/src/tile/tile_manager.ts:169-182`), so a reloading
   `keep-off-controls` source keeps the whole style "unloaded" even though it is only an
   invisible screen-space aid.
2. **The handoff marks 14 tile managers used every moving frame, and warms drawings
   beyond the target at their own (deeper) zoom.** `drawingHandoff`'s `_updateSources`
   wrapper (`public/js/sheets/drawing-handoff.js:160-211`) sets `used` for active+target,
   the fade-window neighbours, drawings 0/1 on every move, and `warm()`'s target±(1..2)
   plus the following drawing. Each used manager's `update` is forced to
   `Math.floor(drawing.zoom)` (`drawing-handoff.js:127-140`), so a warmed drawing 2.5 at
   camera z11 requests z13 tiles for the whole viewport. Their in-view tiles are loading
   for the whole sweep.

Continuous zoom alone does **not** keep the style unloaded: with speculation removed and
keep-out frozen, 0% of band frames, 4-5% of crossing frames (and 34% of a full z15→z11
sweep, where the target drawing's own tiles genuinely cannot keep up). The 83-100% in the
issue is these two churn sources, not the camera.

The boolean is a symptom, not the rider cost: freezing the keep-out writes removes most of
the false frames but does not measurably lower frame time. Cutting speculative warm does
both. A small handoff change (warm once per target change) is the proposed fix; numbers
below.

## How it was measured

- Mac (Apple Silicon), Playwright Chromium 140.0.7339.186 and WebKit 26.0, iPhone 14
  profile with viewport **390x844**, dsf 3, service workers blocked, analytics stubbed.
- `public/` served by `qa/perf/serve-range.mjs` on the job's `PORT=8788` (no rebuild: the
  worktree already has the live build's data/tiles).
- Union Station (39.7536, -105.00067), opened at z15 and settled before each sweep.
- Four 2 s linear `easeTo` sweeps: `full-out` z15→z11, `full-in` z11→z15, `band` z11.2→11.6
  (inside drawing 1.5, no boundary), `cross` z11.8→12.2 (one boundary, same 0.4 zoom
  delta as `band`).
- Every rAF frame records `map.isStyleLoaded()` split into MapLibre's own terms
  (`Style.loaded()`: `_loaded`, `_updatedSources`, every `TileManager.loaded()`, sprite),
  each failing manager's reason and tile states, the handoff's debug state, visible
  symbol layers, and used managers. Separately: `map._render()` duration, `Style.update`,
  `_updateSources`, `_updatePlacement`, `painter.render`, a 0 ms timer per frame (how late
  a queued tap handler runs), Long Animation Frames, and `setStyle`/`addLayer`/`removeLayer`
  counts.
- A/B conditions patch only the served page, never a file: the bundled `first.js` is
  rewritten in the Playwright route for the handoff variants, and the keep-out source's
  `setData` is wrapped in the page for the throttle/freeze.

Reproduce (one page per run; ~1-2 min each):

```sh
node qa/904-style-loaded/probe.mjs --browser chromium --theme light \
  --sweeps full-out,full-in,band,cross --out qa/904-style-loaded/results/chromium-light-normal.json
node qa/904-style-loaded/probe.mjs --browser chromium --theme light \
  --variant warm-once --keepout-every 400 --sweeps band,cross
node qa/904-style-loaded/summarize.mjs   # the tables below
```

## What MapLibre actually checks

`map.isStyleLoaded()` → `Style.loaded()` (`maplibre-gl/src/ui/map.ts:3004`,
`src/style/style.ts:636`):

```js
loaded(): boolean {
    if (!this._loaded) return false;
    if (Object.keys(this._updatedSources).length) return false;
    for (const id in this.tileManagers)
        if (!this.tileManagers[id].loaded()) return false;
    return this.imageManager.isLoaded();
}
```

`TileManager.loaded()` (`src/tile/tile_manager.ts:169`):

```js
loaded(): boolean {
    if (this._sourceErrored) { return true; }
    if (!this._sourceLoaded) { return false; }
    if (!this._source.loaded()) { return false; }
    if ((this.used !== undefined || this.usedForTerrain !== undefined) && !this.used && !this.usedForTerrain) { return true; }
    if (!this._updated) { return false; }
    for (const tile of this._inViewTiles.getAllTiles()) {
        if (tile.state !== 'loaded' && tile.state !== 'errored') return false;
    }
    return true;
}
```

Measured per-frame breakdown over every sweep (84-121 frames per run):

| term | frames failing |
| --- | ---: |
| `Style._loaded` | 0 |
| `Style._updatedSources` | 0 |
| `Style._updatedLayers` | 0 |
| `Style._glyphsDidChange` | 0 |
| `Style._changedImages` (sprite) | 0 |
| `imageManager.isLoaded()` | 0 |
| **some `TileManager.loaded()`** | **every unloaded frame** |

So: no style swap, no layer add/remove (`setStyle`/`addLayer`/`removeLayer` were 0 in every
sweep), no sprite or glyph change. Only tile managers. Inside `TileManager.loaded()`, the
failing branch for `keep-off-controls` is `_source.loaded() === false` (or its tiles in
`reloading`); for the warmed drawings it is in-view tiles in `loading`:

```
keep-off-controls: {"reason":"source-reloading","source":false,"tiles":{"loaded":2}}   ×16
keep-off-controls: {"reason":"tiles-loading","source":true,"tiles":{"reloading":2}}   ×23
sheet-2.5:         {"used":true,"tiles":{"loaded":5,"loading":1}}
ground-2.5:        {"used":true,"tiles":{"loaded":14,"loading":1}}
```

Glyphs are only ever an indirect dependency (a tile waiting on a glyph stays `loading`);
`_glyphsDidChange` was false in all frames, so no glyph reload is involved.

## The measurements

### Normal page, 390x844, dsf 3 (one run each)

| engine / theme | sweep | unloaded | interval mean/p95 | render p95 | timer p95 | frames >50 ms | LoAF max |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| chromium light | full-out | 95% | 24.7/37.9 ms | 24.7 ms | 69.3 ms | 2 | 84.7 ms |
| chromium light | full-in | 62% | 22.5/27.6 ms | 26.8 ms | 55.2 ms | 1 | – (no LoAF) |
| chromium light | band | 52% | 21.7/23.7 ms | 23.1 ms | 46.0 ms | 0 | 67.0 ms |
| chromium light | cross | 51% | 22.9/27.5 ms | 27.1 ms | 54.7 ms | 0 | 55.2 ms |
| chromium dark | full-out | 94% | 23.3/38.5 ms | 23.6 ms | 55.3 ms | 2 | 81.8 ms |
| chromium dark | full-in | 64% | 22.3/26.8 ms | 25.1 ms | 49.8 ms | 1 | 84.0 ms |
| chromium dark | band | 52% | 21.5/24.2 ms | 22.9 ms | 45.2 ms | 0 | 68.9 ms |
| chromium dark | cross | 51% | 22.3/26.4 ms | 25.9 ms | 51.0 ms | 0 | 55.4 ms |
| webkit light | full-out | 92% | 31.4/48.0 ms | 32.0 ms | 58.0 ms | 3 | – |
| webkit light | full-in | 60% | 25.7/32.0 ms | 26.0 ms | 32.0 ms | 1 | – |
| webkit light | band | 52% | 23.4/26.0 ms | 23.0 ms | 28.0 ms | 0 | – |
| webkit light | cross | 48% | 24.7/30.0 ms | 27.0 ms | 31.0 ms | 0 | – |
| webkit dark | full-out | 92% | 32.0/48.0 ms | 28.0 ms | 47.0 ms | 1 | – |
| webkit dark | full-in | 65% | 25.5/36.0 ms | 26.0 ms | 30.0 ms | 1 | – |
| webkit dark | band | 52% | 25.9/31.0 ms | 25.0 ms | 30.0 ms | 1 | – |
| webkit dark | cross | 52% | 26.3/32.0 ms | 28.0 ms | 31.0 ms | 0 | – |

(WebKit has no Long Animation Frame API; `–` is not zero. Chromium `full-in` had no LoAF
entries in that run.)

### Attribution, Chromium light

| condition | sweep | unloaded | used managers | render p95 | placement mean | setData calls |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| normal | band | 62% | 13.7 | 29.1 ms | 6.4 ms | 16 |
| normal | cross | 45% | 14.0 | 28.1 ms | 7.0 ms | 16 |
| keep-out 400 ms | band | 33% | 13.7 | 24.4 ms | 5.8 ms | 16 |
| keep-out 400 ms | cross | 16% | 14.0 | 24.8 ms | 6.8 ms | 16 |
| keep-out frozen | band | 25% | 13.7 | 24.7 ms | 5.5 ms | 16 |
| keep-out frozen | cross | 6% | 14.0 | 25.9 ms | 7.2 ms | 17 |
| warm once per target | band | 39% | 8.0 | 19.0 ms | 3.6 ms | 17 |
| warm once per target | cross | 33% | 8.1 | 22.7 ms | 4.9 ms | 18 |
| warm once + keep-out 400 | band | 19% | 8.0 | 20.1 ms | 3.5 ms | 17 |
| warm once + keep-out 400 | cross | 17% | 8.1 | 22.4 ms | 4.7 ms | 17 |
| warm once + keep-out 400 | full-out | 48% | 8.4 | 20.8 ms | 6.8 ms | 16 |
| no speculative drawings | band | 22% | 6.0 | 16.9 ms | – | 17 |
| no speculative drawings | cross | 30% | 6.0 | 22.0 ms | – | 17 |
| no speculative + keep-out frozen | band | 0% | 6.0 | 16.9 ms | 2.7 ms | 17 |
| no speculative + keep-out frozen | cross | 4% | 6.0 | 21.5 ms | 3.3 ms | 17 |
| no speculative + keep-out frozen | full-out | 34% | 6.0 | 19.7 ms | – | – |

Run-to-run frame times vary ±15-20% (the matrix `band` normal runs measured 21.3-29.1 ms
render p95); the unloaded shares are stable. `normal` is the latest run of many; the
matrix table above is the same condition.

Reading the table:

- **Keep-out** is the biggest cause of the *boolean*: freezing it takes band 54-62% → 20-25%
  and cross 44-51% → 6%, with the same 14 used managers. Throttling to 400 ms recovers about
  two thirds of that.
- **Speculative warm** is the biggest cause of *frame time*: warming once per target drops
  used managers 14 → 8, placement 5.9 → 3.6 ms and render p95 by 2-5 ms, while still
  warming every handoff. Removing speculation entirely is the floor (placement 3.0 ms,
  render p95 16.9 ms) but it lost target coverage at a switch in one cross run, which is
  the pop-in risk #891 covers.
- One-line variants **did not** help on their own: `warm-one` (band 41%, cross 47%),
  `cover-1` (46%, 49%), `no whole-drawing warm` (51%, 45%) - the cost is spread across the
  warm set, not one member.

### Where a frame's time goes (band sweep, Chromium light)

| condition | render mean/p95 | style | update (tile managers) | placement | paint | visible symbol layers |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| normal | 19.9/24.6 | 0.7/1.0 | 0.6/1.3 | 5.9/7.5 | 0.7/1.3 | 23.6 |
| no speculative drawings | 14.9/17.4 | 0.6/0.8 | 0.4/0.5 | 3.0/4.2 | 0.5/0.7 | 23.5 |

The same 23.5 symbol layers are visible in both, so the extra placement time is not more
layers: it is more loaded tile detail in the sources behind them, requested by the warmed
managers. `Style.update`, the managers' own `update` and paint are each ~1 ms; placement is
the measurable cost, and the rest of the 20 ms frame is GPU submit/driver time in
`_render` that is not attributable to JS.

## Does it matter to riders?

- **Dropped frames:** yes during a full sweep. Chromium: 8-9 intervals over 33 ms and 2 over
  50 ms per 2 s sweep, LoAF up to 84.7 ms (the budget is "no task of ours over 50 ms").
  WebKit: 19-21 intervals over 33 ms, 1-3 over 50 ms, interval p95 48 ms.
- **Delayed taps:** a 0 ms task scheduled during the sweep waits p95 46-69 ms (Chromium) and
  28-58 ms (WebKit), max 102 ms - a tap handler queued behind a frame can wait about a
  tenth of a second.
- **Pop-in:** not observed in the mid-sweep captures (below), but they are three frames per
  engine/theme, and the blank-frame side is #891, not this issue.
- **Live install:** the one functional dependency on the boolean in the app is
  `public/js/live.js:453-454`: if Live's data arrives while the style is unloaded it waits
  for `idle`, i.e. until the camera stops. Turning Live on and immediately zooming can defer
  the vehicle/alert layers. Nothing else in `public/js` reads `isStyleLoaded`.
- The boolean itself is never shown; it is a proxy for in-flight tile/source work.

Captures at 25/50/75% of a z15→z11 sweep (`shots/`): `chromium-light-normal-z{11.00,12.22,14.03}.png`,
`chromium-dark-normal-z{11.00,12.31,14.03}.png`, `webkit-light-normal-z{11.42,12.68,14.09}.png`.
All nine are fully drawn at Union Station, no blank or half-drawn frame, keep-out names clear
of the controls.

## Proposed fix

**Smallest change with measured gain (handoff, ~3 lines):** in `_updateSources`, call
`warm()` only when the target drawing changes, instead of on every moving frame:

```js
// drawing-handoff.js, _updateSources
let warmed = null;
...
const moving = map.isMoving() || active !== target;
if (canWarm() && moving && target !== warmed) { warmed = target; warm(needed, target, active, moving); }
```

`needed` still holds active+target, the fade-window neighbours are still added at the edge,
and the target's own managers still update every frame. Only the speculative drawings
beyond them stop piling up deep tiles.

Expected gain (measured by emulating exactly this in the served bundle):
- used managers 14 → 8; placement mean 5.9 → 3.6 ms; render p95 −2 to −5 ms
  (band 29.1 → 19.0, cross 28.1 → 22.7, full-out 24.7 → 23.8);
- unloaded share −15 to −25 points in band/cross (band 62 → 39%, cross 45 → 33%), and
  95 → 85% on a full sweep;
- combined with a 400 ms keep-out throttle: band 19%, cross 17%, full-out 48%;
- target coverage at every switch in the warm-once runs (1/1 band, 2/2 cross), where
  removing speculation entirely left the target uncovered at one cross switch.

**If the boolean itself must settle (keep-out, 1 line):** throttle `setData` while moving,
e.g. `every = 400` in `watchKeepout`, or skip during a move and draw at `moveend`.
Measured band 54-62 → 33%, cross 44-51 → 16% (frozen upper bound: 20% / 6%). It buys no
frame time in these runs, only the boolean and a shorter `idle` wait. It is a product
tradeoff: the marks drift by up to 400 ms of camera movement (at 2 zoom levels/s, 0.8 zoom),
so names could sit under a control briefly. Chris's call.

**Not proposed:** removing speculation outright. It gives the best numbers (placement
3.0 ms, render p95 16.9, 0-4% unloaded with keep-out frozen) but risks the blank frames
#891 is about.

## Not measured / caveats

- Frame timings are single runs per cell (two for the key A/B conditions); the Mac shares
  its GPU with other jobs, hence the ±15-20% spread. Unloaded shares and the direction of
  every frame-time delta repeat across runs.
- This Mac's GPU at full speed, not the interaction check's 4x CPU slowdown; the check's
  50 ms budget is quoted for context.
- The 34% intrinsic full-sweep floor means `isStyleLoaded()` cannot be true throughout a
  fast 4-level sweep; "settles" can only hold for slower sweeps or after the camera stops.
- The fix variants are page-level emulations (bundle rewrite / wrapped `setData`), not
  committed code.
