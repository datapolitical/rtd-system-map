# #1064: a cold pinch's blank frame

The cold-pinch check can end on frames with no transit drawn. This records the
instrumented check, the cause found on the software-GL runner, and the one
change made, with the Mac GPU confirmation (see "The Mac GPU run").

## The instrumented check

`qa/handoff-1064/cold-pinch.mjs` mirrors `qa/checks/zoom-handoff.spec.mjs`'s
cold pinch: iPhone 14 in Chromium, cold cache, 9 Mbps / 400 ms network, open at
z8.75 on a station, the same 18-step pinch to z16. For every rendered frame it
records:

- the handoff's own state: `active`, `activeAfter`, `target`, `best`, `needed`,
  `atEdge`, `rest`, `settling`;
- for the active, incoming, best and band drawings, each of their `ground`,
  `sheet` and `routes` tile managers: tiles in view, with data, loaded,
  loading, errored, held for symbol fade, upload pending, and renderable;
- rendered transit ink, the gate of the active drawing's rail/bus/roads/name
  layers, whether the style is loaded, and whether the camera is moving;
- a PNG of every frame with no transit ink, plus one final frame.

Options: `--theme`, `--reps`, `--place`, `--cpu N` (CDP CPU throttle),
`--ready load|idle|paint` (what to wait for before the gesture), `--shot Z`
(save one frame at zoom Z), `--out DIR`.

## The cause

On rep 5 of the light runs, the first blank frame at z11.21 had

```
active=1.5 after=1.5 target=1.5 best=1.5
rail-1.5 layer: absent   layers with suffix -1.5 in the style: 2
sheet-1.5 tile manager: 6 tiles, all hasData(), all loaded
```

and `captures/before-z11.53-partial-install.png` is the frame: ground and
water, no transit, no streets. The other drawings install in slices, and the
install pauses while the camera moves. `covered()` in `drawing-handoff.js`
accepted a drawing as soon as `layers.has(id)` was true, which happens when
its *first* layer is attached. The handoff then hid the complete drawing and
showed one whose rail and bus layers did not exist yet, and the rest of the
install waited for the pinch to end.

## The change

- `public/js/sheets/drawing-handoff.js`: `drawingHandoff` takes
  `isComplete(drawing)` (default: always true) and `covered()` requires it.
  A drawing is shown only when its layers are all installed and its tiles
  cover the viewport, not when a part of it is.
- `public/js/sheets/main.js`: `addOtherSheets` records the last layer of each
  drawing in style order (its layers are installed in order), and
  `isComplete` asks whether that layer is in the map.
- `test/drawing-handoff.test.mjs`: "#1064: a drawing whose layers are still
  installing is not shown, even with its tiles loaded". Without the change it
  fails (`activeAfter` is the incomplete drawing); with it, 31/31 pass.

No assertion in `qa/checks/zoom-handoff.spec.mjs` was changed or loosened.

## Measured here

Software-GL Chromium on the ubuntu-24.04 runner, Alameda, 5 reps per theme,
cold cache, 9 Mbps. Each rep is a fresh page.

| build | light blanks (5 reps) | dark blanks (5 reps) |
|---|---|---|
| before | 0, 0, 0, 0, **54** | 0, 0, 0, 0, 0 |
| after | 0, 0, 0, 0, 0 | 0, 0, 0, 0, 0 |

Details: `results/before-fix-5x2.json`, `results/after-fix-5x2.json`.
`captures/after-z11.53-complete-gate.png` is the same zoom after the change:
the transit drawing is painted.

Under an 8x CPU throttle the blank is easy to reproduce (41-45 frames of a
run), and `captures/throttled-z14-ground-only.png` is one: only ground fills,
with the active drawing's tiles loaded. That run is a stress case, and the
probe's own per-frame work is part of the cost, so it is not used as a
pass/fail number.

One caution for whoever reads the counts: a frame's ink query can disagree
with what the frame painted at a handoff. `captures/before-z16-active-1.5.png`
is a saved "blank" frame that clearly has a transit line. The handoff has
already hidden the outgoing drawing in its bookkeeping when the render
listener queries, though the frame still painted it. The paired table above
uses the same method on both builds, so the difference is the change's, but
the absolute count overstates the rider-visible blanks.

## The Mac GPU run

Done on the Mac's real GPU (macOS 26.5, Apple Silicon, Chromium, iPhone 14
profile): both themes, 5 reps each, before the fix (`origin/main be8c0d91a`)
and after, with the same probe. **No blank frame reproduced**: 0 in all 20 reps
(1,711 frames), and every saved final frame draws transit. The counts are in
`results/mac-before-fix-5x2.json` and `results/mac-after-fix-5x2.json`, the
frames in `captures/mac-1064/`, and the summary in `results/mac-gpu-run.md`.
That matches the issue's "it does not reproduce on the GPU" branch: the blank
was seen only under software GL and a CPU throttle, so no further fix is
implied.
