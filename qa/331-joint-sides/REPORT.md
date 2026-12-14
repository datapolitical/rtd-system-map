# #331 station-name sides: joint choice across drawings

This is the station-name stage of #331, not the whole issue. The produced sheets and
`lettering-plan.json` now use one side chosen across the eight drawings. The rest of #331 is
still open: all lettering kinds, the full z8.15–16.6 interval, ground names (#235), the
production renderer consuming the plan, and Safari/physical-device evidence.

## Evidence

Before: the live main site (`https://map.chrisfnicholson.com`), 2026-12-14.
After: a local `npm run build:sheets` from this branch, served with `qa/perf/serve-range.mjs`.
Both use Chromium at 390×844, device scale factor 2, light and dark, at the same addresses.

| View | Address | What changed |
| --- | --- | --- |
| Yale, z14 | `#14/39.668664/-104.927074` | The name stays near its bar and no longer covers the E/T chips; both line letters stay visible. |
| RidgeGate Pkwy, z16 | `#16/39.520012/-104.865803` | The name sits beside its bar with the E/R chips clear. |
| Lamar, z11 | `#11/39.745695/-105.067037` | A forced side change at the z11→12 drawing change, recorded in the plan. |
| Lamar, z12 | `#12/39.745695/-105.067037` | The chosen side is restored; the label stays with its stop. |

## Measured plan

- 12,503 labels, 24,274 placements, 8 drawings.
- 0 overlapping label pairs.
- 0 zoom changes without a recorded reason.
- 0 station-name side changes without their own reason.
- 8 station-name side changes, seven at z11→12 and one at z10→11 (Lamar changes twice), each
  with `sideWhy` naming the side that was not clear. This is down from the 83 side changes
  reported for the earlier #329 attempt.
- 2 street names the drawing itself gave up at z16: Canyon Blvd and Colfax Ave; both are listed
  with the drawing's reason.
- Full `npm run build:sheets` succeeded; `npm run check:plan` passes.
- Whole `npm test`: 1,734 tests pass, 0 fail (2026-12-14).
- `node scripts/publish-check.mjs` still asks for `npm run build:data` because the data build code
  fingerprint includes the changed sheets library; the data was not rebuilt for this stage.

## What remains

The plan is not yet a common all-lettering plan. Station names choose a side once, and repeated
line letters/route lists/street names get explicit same-key handovers, but every other label still
comes from the drawing's own placement. `drawSheet` still runs two full passes rather than
separating geometry/obstacle preparation from lettering emission. No profiling threshold, Safari
pass, or physical-device check was done.
