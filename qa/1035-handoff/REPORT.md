# #1035: does a continuous zoom stay on the overview drawing?

**Result: no. The "stays on the overview up to z16" reading is an artifact of the
slow software-GL CI runner (and of the first probe's own cost), not the drawing
handoff.** On the Mac, the same code hands off through every drawing within its
band during a continuous sweep, cold or warm, with no blank frames. No map code
was changed.

## What was reported

Job 2373 probed a continuous sweep and logged `active 0` and only `sheet-1` as the
rendered source on every frame while drawn ink fell 715 -> 33. That probe read a
proxy, not the handoff's state: `active` was the number of rendered features in the
layers named `rail-<id>`/`bus-<id>` for the drawing the zoom nominally expects, and
it ran three `queryRenderedFeatures` calls inside every render callback. On a slow
renderer that cost is large enough that the sweep produced only a handful of frames,
so the camera crossed several bands between two sampled frames.

## Method

`qa/1035-handoff/probe.spec.mjs` reads `window.__handoffDebug()` (the handoff's real
`active`/`target`/`needed`/`best`) and each drawing's `sheet`/`ground`/`routes`
tile-manager state every render frame (cheap), and runs the expensive
`queryRenderedFeatures` only once per band as a checkpoint. It logs:

- `COLD_FAST`: from z8.75, `easeTo` z16.5 over 7000 ms (the motion of the
  continuous-sweep check in `qa/checks/steps.spec.mjs`),
- `STEP`: `jumpTo` each drawing's own zoom and settle,
- `WARM_FAST` / `WARM_SLOW`: the same sweep after warming every drawing, at 7000 ms
  and 30000 ms,
- `SETTLED_Z16`: a settled stop at z16.

`qa/1035-handoff/blank-probe.spec.mjs` repeats `steps.spec`'s exact isolation
(only transit lines visible) and sweep, but logs the handoff state and the
active/target drawings' loaded tiles on each frame. It was also run with a 4x CPU
throttle (CDP `Emulation.setCPUThrottlingRate`) to mimic a mid-range phone.

Both run in both themes (`phone-light`, `phone-dark`).

## Evidence

### On the slow CI runner the incoming drawings never finish loading

`logs/github-fast-cheap.log` (GitHub runner), per frame:

```
z12.65 active=0 target=2 needed=[0,2,2.5,1] best=1 tiles={"2":"gU0/4 sU0/4", "2.5":"gU0/6 sU0/2"}
z15.57 active=1 target=3.5 needed=[1,3.5,0,4] best=1 tiles={"4":"gU0/1 sU0/1", "3.5":"gU0/2 sU0/2"}
z16.40 active=1 target=4   needed=[1,4,0,3.5] best=1 tiles={"4":"gU0/1 sU0/1", "3.5":"gU0/2 sU0/2"}
```

The incoming drawings' managers are `used` (`U`) but have loaded none of their
tiles, and the tile states are `loading` for the whole sweep
(`logs/github-tile-states.log`):

```
z14.17 ground-3 loading,loading,loading,loading  sheet-3 loading
z15.01 ground-3 loading,loading,loading,loading  sheet-3 loading
```

So the handoff is doing what it is designed to do: keep the last drawing that can
draw (the overview) until an incoming drawing is actually ready. The overview is
stretched because the runner cannot decode and upload a handful of tiles between
its sparse frames.

### On the Mac every deeper drawing takes over within its band

`logs/mac-sweep.log` (job 2417, same code, software GL but a faster CPU), the
first frame each drawing becomes active in `COLD_FAST`:

```
light  0@8.835 -> 1@10.17 -> 1.5@11.846 -> 2@12.411 -> 2.5@13.691 -> 3@14.442 -> 3.5@15.153 -> 4@16.099
dark   0@8.979 -> 1@10.112 -> 1.5@11.494 -> 2@12.453 -> 2.5@13.728 -> 3@14.477 -> 3.5@15.103 -> 4@16.096
```

Each takeover is inside its drawing's band (drawing `n` serves from its zoom to
the next): 2 at 12.41, 2.5 at 13.69, 3 at 14.44, 3.5 at 15.15, 4 at 16.10. The
incoming drawing is briefly still `loading` (about 0.4-1 zoom), then loads and
takes over. `WARM_FAST` and `WARM_SLOW` also reached every drawing, and no frame
had zero ink.

### Blank frames could not be reproduced

- `logs/github-blank.log`: the steps mirror on the GitHub runner, 18/27 frames,
  **0 blank**.
- `logs/github-blank-throttled.log`: the same with a 4x CPU throttle, 15/22
  frames, **0 blank**.
- `logs/mac-steps.log`: the real sweep check, three times per theme on the Mac,
  **6/6 passed**, 85/101/99 frames (light) and 98/79/98 (dark), **0 with no
  transit** each.

The one report of 11 blank frames (job 2375) was on the slow runner and does not
reproduce on current main, on the Mac or on GitHub, even throttled. It reads as a
transient under load, not a deterministic fault.

## Why it is not a handoff bug

- The handoff's own `active` tracks the drawings in order on the Mac, within each
  band, and settles correctly at z16.
- The deeper drawings are requested (`U`) the whole time; they stay `loading`
  only on the slow runner, which is a tile-decode/upload rate limit of that
  environment.
- The first probe compounded this by doing three heavy feature queries per frame,
  which cut the sweep to a few frames and made the overview look permanent.

## Rider consequence and recommendation

On hardware a rider holds, the deeper drawing takes over near the start of its
band, so the rider reads the right drawing through a smooth zoom. The remaining
lag is tile loading, which is bounded.

The pixel sweep check is sensitive to runner speed. Per the project's own rule
(`--gh-os macos` for pixel checks), it should run on a macOS runner rather than a
shared Linux software-GL runner, or it will intermittently fail on load rather
than on the map. The assertion itself needs no loosening.

## check:recall

No production code was changed (only probe specs, logs and this report under
`qa/1035-handoff/`), so `check:recall` is unaffected and cannot drop.
