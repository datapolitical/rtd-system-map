# #331 stage 2: renderer consumes the baked place side

Stacked on PR #770 (the stage-1 bake; #769 and #770 were both open when
this started, so the base is `ao/rtd-system-map-626/place-bake`).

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
  than `center` and stands them at `text-anchor: ['get', 'side']` — the
  hall-anchor pattern (#762). Everything else (no baked side, or the baked
  `center` every planned place carries today) stays on the fallback
  exactly: variable anchors with radial offset on the whole-district and
  area drawings, centred closer in.
- The baked centre (`place_lon`/`place_lat`) is not read by the anchor:
  the label point is the tile geometry, and a side is planned from that
  point. A later stage that plans a non-centre side must plan it from the
  geometry point, or bake the moved geometry.
- `scripts/lib/basemap.mjs`: `BAKED_PLACE_FIELDS` declares the
  bake-supplied place fields; the pack checks in `scripts/publish-check.mjs`
  and `test/basemap-names.test.mjs` exempt them (the pack is cut before the
  bake, at tile-unpack time).
- `public/js/sheets/main.js`: the towns-off-screen clause now also applies
  to `place-<n>-planned`. `public/js/live-alerts.js`: `belowLabels` skips
  `-planned` layers when copying per place layer, so an alert is not drawn
  twice for one band.
- `test/place-planned.test.mjs`: planned/fallback split, anchors, filters,
  shared lettering, layer order.

## Evidence

- `npm run check:plan` (job 1334): "The plan is whole and consistent …
  every side change has its own reason". Bake: "baked centre+side into
  7799 ground place features".
- Unit tests: place-planned, area-names, labels-vs-vehicles, basenames,
  basemap-bake, basemap-names (34 pass); live-map-alerts + key-slot (49
  pass with place-planned).
- Captures (job 1345, macOS runner, own build, bake on): Denver/Union,
  Boulder, Aurora at z10 and z12, light+dark, 390px, before = this
  branch's parent style (stage-1 bake only), after = this branch.
  All 12 pairs byte-identical — read by the implementer (union z12 light
  and boulder z10 dark inspected). Identical is the expected result:
  the plan records `side: 'center'` for every placed name today
  (`scripts/lib/basenames.mjs`), so no place enters the planned layer yet
  and nothing may move. A Linux-runner attempt (job 1334's second pass)
  produced blank canvases and was discarded; the macOS run renders.
- Known gap, by design for this stage: no non-centre side exists in the
  plan yet, so the planned layer's visual effect is proven by unit test
  and by the identical pixel control, not by a moved name. Stage 2 of
  PR #769's plan (trying sides when the centre is blocked) is what will
  exercise it.
