# #922 / #923: handoff labels show one drawing at rest

Refs #922, #923. Follows #331 (label crossfades) and #891 (handoff staging).

## The fault

The crossfade added in #331 gives each drawing's fading layers a zoom
interpolate on text/icon opacity over ±0.5 zoom around the drawing edge so the
two drawings dissolve into one another while zooming. At rest, though, the
camera can sit anywhere in that band: at z11 or z12 both drawings' copies stay
at partial opacity, and because the two drawings bake station names and chips
at slightly different places, the rider sees doubled, ghosted text (Union
Station's chip row, z11-z14; 48th Ave/Brighton Blvd, z11).

## The change

Only while the camera moves does the crossfade run. When it stops, the labels
settle on the active drawing:

- Each fading layer gets `text-opacity` / `icon-opacity` transitions of
  `SETTLE_MS` (180 ms). On `moveend` (and on the first idle frame after a style
  load) the active drawing's layers are set to opacity 1 and every other
  drawing's to 0, which MapLibre fades natively. No symbol placement per frame.
- The neighbouring drawing stays in its fade-window gate until the fade is done
  (50 ms after the transition ends), then `show()` hides it, so the gate change
  cannot pop.
- A zoom move restores the original fade expressions (`fadeAgain()`), so the
  ×0.5 zoom sweep behaves as before; a pan at rest keeps the settled drawing.
- When the active drawing changes at rest (the incoming tiles have just
  arrived), the old and new drawings crossfade from the old one to the new one
  instead of the old labels vanishing in a frame.

`first.js` is rebuilt with the bundle script.

## Principles

- 1 (accurate): the at-rest map shows each name once, on the drawing built for
  that zoom.
- 2 (a pleasure to use): the settle is a 180 ms fade, not a pop, and only runs
  when the camera stops inside a handoff band.
- 4 (labels belong to one thing): a ghosted name belongs to neither drawing at a
  glance; one settled drawing fixes that.
- 6 (looks designed): the handoff reads as one drawing resolving from the blend
  rather than two drawings left mixed.

## Not in this slice

The untied chip row noted in #922 is separate; #923 is the same ghosting and is
fixed by the same settle.

## Measurements

All pairs were run on the same GitHub macOS runner with the checks' software
GL, so they compare like with like. Captures and logs are in
`qa/handoff-rest-922/`.

- **At-rest pictures** (`rest-capture.mjs`, iPhone 14 profile, light and dark):
  before (main `cbb0472e1`) Union Station z11, z12 and z14 and 48th/Brighton z11
  show doubled, translucent names and chips from two drawings (for example the
  Union Station chip row and "Auraria West Campus" twice). After, each shows
  one crisp drawing. z11.5 and z13 were identical before and after, as expected
  outside a fade window; the runs' JSON records every view and its transit
  feature count.
- **Idle settle cost** (`settle-cost.mjs`, Union z11, light, 6 reps, median from
  `moveend` to `idle`): small zoom 774 ms / 16 renders before, 726 ms / 13
  renders after; pan 725 ms / 15 renders before, 677 ms / 12 after. No extra
  idle time is measurable at this sample size; the settle is inside the idle
  period MapLibre already spends finishing symbol placement.
- **Paired checks** (`steps.spec.mjs` and `zoom-handoff.spec.mjs`):
  - main `4cf1651c4` (the orchestrator's baseline run, job 2010): the continuous
    sweep fails in both themes; zoom-handoff fails 5 (light Alameda pinch,
    Boulder pinch, Boulder ease; dark Alameda pinch, Boulder pinch).
  - this branch: the continuous sweep still fails in both themes (blank frames
    are recorded on main too, from tile timing on this runner); zoom-handoff
    fails 3 (light Boulder pinch; dark Alameda pinch, Boulder pinch). No check
    that passes on main fails here, and two more pass. `steps.spec` #508 (which
    failed in an earlier main run) passes here.
  - Not measured: the same checks on a clean GPU Mac. #891 recorded main clean
    there, but the Mac-queue run for this change stalled before running.
