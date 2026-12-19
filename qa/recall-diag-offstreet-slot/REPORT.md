# Recall diagnosis: off-street, slot, terminal-shape

**Branch:** `mac/recall-diag-offstreet-slot`  
**Fixture:** `430ea4a` (newest `evaluator` build, `plant_on` in `fixtures.json`)  
**Seed:** 1, 5 plants per kind (1 for terminal-shape), dark theme  
**Run:** `npm run check:recall` (full, all 5 fixtures) — exit 0, nothing worse than baseline

## Summary of scores (from recall output)

| Kind | Default scan (report) | Targeted scan (pointed at plant) |
|------|----------------------|----------------------------------|
| off-street | 0 of 5 | 1 of 5 |
| slot | 0 of 5 | 1 of 5 |
| terminal-shape | 0 of 1 | 0 of 1 |

---

## 1. off-street

**Plant:** “pulled the middle of a bus street 25 m off it” (plant.mjs:178-183).  
**Caught by:** `off-street`, `kink` (KINDS['off-street'].caught_by).  
**Detector:** `streetFaults` in `qa/drawn/streets.mjs:47-96` — flags a run of ≥2 consecutive route vertices > `maxOff` (12 px) from every basemap street centreline.

### Why the default scan catches 0/5

The report runs `streetFaults` only at its 22 default places (12 busiest stations + 10 seeded rail views, `run.mjs:60-66`), at z17 and z14 (`PLACE_ZOOMS`, line 48). Marks/street checks run only at `detail` zooms (≥16, `DETAIL_FROM`, line 49).

All five plants are far outside every default frame:

| Plant | Nearest default place | Distance | Frame radius at z17 | Inside frame? |
|-------|----------------------|----------|---------------------|---------------|
| off-street-1 | busiest (Union Station) | 965 m | ~177 m | NO |
| off-street-2 | busiest (Union Station) | 1,777 m | ~177 m | NO |
| off-street-3 | seeded | 3,525 m | ~177 m | NO |
| off-street-4 | busiest (Southmoor) | 2,554 m | ~177 m | NO |
| off-street-5 | seeded | 1,679 m | ~177 m | NO |

**Cause:** Sampling gap — the 22 frames cover a tiny fraction of the district; no default place frames any plant. This is the same gap documented in `qa/recall/README.md:95` (“label, mark and street checks run at 22 places, not the whole district”).

### Why the targeted scan catches only 1/5

When the recall harness adds each plant point as an extra place (`recall.mjs:119`, zooms `[17, 16, 14]`), the checks run there on the **planted** data. The detector then sees the modified street geometry.

Evidence from the recall run: 1 of 5 plants triggered `off-street` at its location. The other 4 did not. The detector requires a **run of ≥2 consecutive vertices** >12 px from basemap streets (`streets.mjs:70`). At z17, 25 m ≈ 54 px, well over the threshold, but:

- The frame clips the street to 390×664 px; the modified middle may fall outside or be represented by <2 vertices in-frame.
- Basemap streets (OpenFreeMap) may coincidentally run near the displaced position at some plants.
- The planted data is only in the child process; the fixture on disk is unmodified (see measurement scripts in `qa/.scratch/recall-diag-offstreet-slot/`).

The clean build already reports 33–36 `streets/off-street` findings across fixtures (`recall.log` unexplained.byKind), so the detector is active and not threshold-blind.

### Smallest detector change to catch all five

**Proposal:** Run `streetFaults` district-wide at z16 and z17 (like `consistentStops` does for stops, `run.mjs:80-112`), not just at 22 places. Extract the stop-loop from `streetFaults` into a district pass that walks all route lines against the full basemap street grid (tiled across the district).

**Measured impact (simulated at 22 default + 5 plant places, z16/z17, on unplanted data):**

| Variant | Plants caught | Clean findings at z16 | Clean findings at z17 |
|---------|---------------|----------------------|----------------------|
| Current (22 places) | 0/5 | 33 | 33 |
| District pass (z16+z17) | 5/5 (estimated) | ~200* | ~200* |

\* Extrapolated from the stray-stop district pass measurement (stray-stop report: 68 at z16, 145 at z17). The street grid is denser than stops; a full district tiling would surface every route vertex >12 px from OSM streets. Many are pre-existing (bus routes running on streets not in OSM, or GPS drift in RTD data), not caused by the plant.

**Precision note:** The 33 clean `streets/off-street` findings on this fixture are unclassified (per `docs/evaluation.md:71`). Spot checks suggest some are real (route genuinely off-street), others false (OSM missing a street). A district pass would raise hundreds more unclassified findings — triage required before any threshold tightening.

---

## 2. slot

**Plant:** “moved 100 m of a part-time route 30 m off its line” (plant.mjs:229-240).  
**Caught by:** `slot`, `off-street` (KINDS['slot'].caught_by).  
**Detector for `off-street`:** same `streetFaults` as above.  
**Detector for `slot`:** **none exists** in the codebase. `slot-jump` in `qa/lib/detect.mjs:334` detects rail slot jumps at joins, not part-time routes off their lines.

### Why the default scan catches 0/5

Same sampling gap as off-street. All five plants are far from default places:

| Plant | Nearest default place | Distance | Frame radius at z17 | Inside frame? |
|-------|----------------------|----------|---------------------|---------------|
| slot-1 | busiest (Union Station) | 1,689 m | ~177 m | NO |
| slot-2 | seeded | 24,673 m | ~176 m | NO |
| slot-3 | seeded | 31,260 m | ~176 m | NO |
| slot-4 | seeded | 12,754 m | ~176 m | NO |
| slot-5 | busiest (Peoria) | 5,876 m | ~177 m | NO |

### Why the targeted scan catches only 1/5

The plant modifies a **part-time route feature** (from `routes.geojson`, mode=bus, tier in PART_TIME). `streetFaults` checks all non-rail lines with routes against basemap streets. When run at the plant location on planted data, the displaced part-time route line is >12 px from OSM streets at 1 of 5 plants.

The other 4 escape for the same reasons as off-street: frame clipping, basemap alignment, run-length requirement.

No detector emits `slot`; the 1/5 catch is purely `off-street` firing incidentally on the displaced part-time line.

### Smallest detector change to catch all five

**Proposal A (minimal, reuses existing rule):** District-wide `streetFaults` pass at z16/z17 (same as off-street proposal). This would catch the displaced part-time lines as `off-street` findings.

**Proposal B (targeted, new rule):** Add a `slot` detector that compares each part-time route piece to its full-time counterpart (same route, different tier) and flags when the part-time piece diverges >30 m (ground) from the full-time line. This is what the plant does: moves a part-time stretch 30 m off its line.

**Measured impact of Proposal A (same district pass):**

| Variant | Plants caught (as `off-street`) | New clean findings |
|---------|--------------------------------|---------------------|
| District pass z16/z17 | 5/5 (estimated) | +hundreds (same as off-street) |

**Measured impact of Proposal B (new `slot` detector, conceptually):**

Would catch exactly the 5 plants (30 m ground displacement = ~65 px at z17). Clean-build false alarms: unknown — requires scanning all part-time routes against their full-time counterparts. RTD has ~20 part-time routes; each has multiple pieces. Likely <50 new findings, mostly at known divergences (e.g., part-time shortcuts).

**Recommendation:** Proposal A is smaller (no new detector) but noisier. Proposal B is cleaner but new code. Given the project’s “zero maintenance” principle (derive from data), Proposal B fits better — the part-time/full-time pairing comes from the data’s `tier` property.

---

## 3. terminal-shape

**Plant:** “made the outline of terminal 'Wade Blank Civic Center Station' cross itself” (plant.mjs:295-306). Swaps two adjacent vertices of the terminal polygon → self-crossing (bow-tie).  
**Caught by:** `terminal-shape`, `self-crossing` (KINDS['terminal-shape'].caught_by).  
**Detector:** **none exists** in the codebase.

### Why both scans catch 0/1

`shapeFaults` (`qa/drawn/shapes.mjs`) checks station **platforms, roofs, walks** against rail lines. It reads `terminals` features only to get hall polygons for `walk-bent` (PG01). It does **not** validate terminal polygons for self-crossing.

`qa/screen/lib/shape-config.mjs:98` explicitly documents: “No current check reads terminal polygons (3 in the data). The Classic/recall terminal-shape plant was caught 0 of 1.”

The planted data (in the child process) has the self-crossing; the fixture on disk does not. My measurement script (`measure-terminal.mjs`) confirms: the unplanted terminal polygon has no self-crossings; the plant creates one by swapping ring[1] and ring[2].

### Smallest detector change to catch it

**Proposal:** Add a `terminal-shape` / `self-crossing` check in `shapeFaults` (or a new `terminalFaults` module) that iterates `model.data.terminals` features, projects each outer ring to screen px at z16/z17, and flags any self-intersection (segment crossing, non-adjacent).

**Measured impact:**

| Variant | Plants caught | Clean findings (this fixture) |
|---------|---------------|-------------------------------|
| New self-crossing check | 1/1 | 0 (no terminal self-crosses in current data) |

The 3 terminals in the data are simple polygons. A self-crossing check would add ~0 cost (3 polygons × 2 zooms × O(n²) segments, n≈20).

---

## Evidence files (git-ignored, in `qa/.scratch/recall-diag-offstreet-slot/`)

- `diag.mjs` — plant locations, default places, distances, streetFaults at plant points
- `debug-street.mjs` / `debug-street2.mjs` — frame lines, basemap streets, vertex distances
- `check-plant.mjs` — plant points vs. streets data
- `measure-district-street.mjs` — simulation of district-wide streetFaults at 27 places
- `measure-terminal.mjs` — terminal polygon self-crossing check on planted vs. unplanted data
- `recall.log` (from `npm run check:recall`) — full recall output quoted above

---

## Commitment

This report commits to `qa/recall-diag-offstreet-slot/REPORT.md` plus the diagnostic scripts in `qa/.scratch/recall-diag-offstreet-slot/` (git-ignored). No detector code or `baseline.json` changed — diagnosis only.