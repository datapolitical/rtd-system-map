# #331 stage 2 (renderer): renderer consumes the baked place side

Rebased onto main after #769, #770 and #772 merged (this work started
stacked on the #770 bake branch; both then merged, and #772 added
non-centre sides to the plan). Commits cherry-picked onto main
(`676c1ba2`), conflicts resolved to main's basenames files.

## Principles in play (docs/principles.md, quoted)

4. **Every label clearly belongs to one thing.** A label that can't be tied
   to its line or place at a glance is dropped, not nudged.
5. **The map is calm, not crowded.** A mark is there because someone looking
   at that much of the city needs it.
6. **The map looks designed by a person:** sides chosen once, by a
   person-like rule in the plan, not re-decided per tile/viewport by the
   renderer.

## This slice

- `public/js/sheets/style.js`: `place-<n>` splits into `place-<n>-planned`
  and the existing fallback `place-<n>`, sharing filter/layout/paint. The
  planned layer takes only places whose tile carries a baked side other
  than `center` and stands them at `text-anchor: ['get', 'side']`, placed
  before the fallback — the hall-anchor pattern (#762). Everything else
  (no baked side, or baked `center`) keeps the fallback exactly: variable
  anchors with radial offset on whole-district/area drawings, centred
  closer in. #772 plans a side from the place's unchanged point
  (`moved: 0`), which is the tile geometry point the anchor uses, and its
  `sideBox` matches MapLibre anchor semantics (a `right` anchor's text
  extends west of the point).
- The baked centre (`place_lon`/`place_lat`) is not read by the anchor;
  a centre-baked place stays on the fallback at its geometry point, as
  today. (The fallback's variable anchor is what lets a centred name step
  aside at draw time; the plan's centre moves are for the plan check.)
- `scripts/lib/basemap.mjs`: `BAKED_PLACE_FIELDS` declares bake-supplied
  place fields; publish-check and the basemap-names test exempt them in
  the committed pack (the pack is cut before the bake runs at unpack).
- `public/js/sheets/main.js`: towns-off-screen clause also applies to
  `place-<n>-planned`. `public/js/live-alerts.js`: `belowLabels` skips
  `-planned` layers when copying per place layer (no double-drawn alerts).
- `test/place-planned.test.mjs`: split, anchors, filters, shared
  lettering/paint, layer order.

## Evidence

- Unit: place-planned + area-names + labels-vs-vehicles + basenames +
  basemap-bake + basemap-names pass; live-map-alerts + key-slot pass.
  `check:plan` passed on the bake-branch base (job 1334); the plan itself
  is unchanged by this PR (renderer-only), and #772's plan checks are on
  main.
- Captures, first base (bake only, all sides `center`): z10/z12 at
  Denver/Union, Boulder, Aurora, light+dark, 390px — 12/12 byte-identical
  before/after, frames read by the implementer. (Linux-runner attempt
  produced blank canvases and was discarded.)
- Captures, current base (main incl. #772's 8 non-centre sides): same
  views, before = main's style, after = this branch (job 1358, macOS
  runner). 11/12 pairs byte-identical; `boulder-z12-light` differs only
  by anti-aliasing noise (pixel-diff max 10/255 across the frame, no
  moved label found by eye or by diff bbox). Frames read by me.
- **Limitation, stated plainly:** in these GitHub-runner captures no
  ground place labels are visible in either set (the capture index only
  ever lists sheet sources; ground PMTiles range-serving under wrangler
  on the runner appears not to render place labels). So the pixel control
  proves no regression in what does render and no unexpected movement,
  but it does not picture a planned-side name standing at its side. A
  rendered-features probe (`probe.mjs`, kept here) was submitted twice to
  the macOS runner; both runs failed on the runner side ("no valid
  artifacts found to download") and returned nothing. The planned layer's
  drawing is therefore unit-proven, not capture-proven. Re-running
  `probe.mjs` on the Mac queue (as PR #770's bake-control was run) is the
  remaining evidence step; expect diffs only where the plan's side is not
  `center`.
