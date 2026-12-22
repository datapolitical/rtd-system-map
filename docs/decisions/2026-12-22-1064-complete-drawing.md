# 2026-12-22: show a drawing only when all of it is installed

Refs #1064 (the cold pinch's blank frame), #996 (the cold-pinch cover), #970
(the sliced install).

## The fault

The other drawings install in slices after the opening view, and the install
pauses while the camera moves. `drawing-handoff.js` decides which drawing to
show with `covered()`, which required `layers.has(id)`: true as soon as the
drawing's *first* layer was attached. A pinch that starts during the install
could therefore hide the complete drawing and show one that had only a few of
its layers, with no rail or bus layer among them. Its tile manager could be
fully loaded at the same time, so the tile-based readiness said it was ready.
The map then painted nothing for the rest of the gesture (measured at z11.53:
two layers of the incoming drawing, its rail layer absent, six of six tiles
loaded, ground-only canvas).

## The change

`drawingHandoff` takes `isComplete(drawing)` (default: always true) and
`covered()` requires it. `main.js` records the last layer of each drawing in
style order (the install adds a drawing's layers in order) and passes an
`isComplete` that asks whether that layer is in the map. The opening
drawings, which are in the initial style whole, are complete from the start.

This is the readiness signal the issue describes: a drawing is shown only
when its layers are all in and its tiles cover the viewport, not when a timer
or a slice count says so. The blank-frame assertion in the check is unchanged.

## Evidence

- Reproduced in 1 of 5 light reps of the cold pinch on the software-GL runner
  before the change (54 frames), 0 of 5 after; dark 0 of 5 both times
  (`qa/handoff-1064/`).
- Unit test: fails without the change, passes with it.
- Not verified: the Mac GPU run the issue asks for first. Done-when 1 is
  still open.

## Principles

- 2 (a pleasure to use): a pinch never strands the rider on a drawing that
  cannot paint.
- 1 (accurate): the drawing kept is a real drawing of the network.
