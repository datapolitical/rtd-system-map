# #594 — three decisions for Chris

Step 0 re-captures on the current build (commit `500249d0`, public/data built
2026-12-12), phone 390×844, Chromium, light and dark. Raw captures were read
pixel-by-pixel; the three composites here are 390 px wide, dark theme, same
view/zoom per composite. Light-theme raws kept beside the composites
(`grid-light-today.png`, `grid-light-streets.png`, `p12-light-live.png`);
the rest are in `qa/.scratch/594/raw/` (git-ignored scratch, not committed).
One correction vs PLAN.md: at z12.85 the active drawing is **2** (not 2.5);
and the "streets" the pin worries about are the faint basemap roads, not the
bus bands themselves.

---

## Q1 — Does a style explained only in the hidden Key panel count as “explained”? (p09-styles)

`01-key-explains.png` — regional view (z8.9), dark. Today / Key open / gloss mock.

**What riders notice.** On first open, nothing on screen explains the line
styles: thick vs thin bus lines, dashed/dotted part-time lines, pink express
bands. The only cue is the small “Key” pill bottom-right. Tap it and a panel
lists 13 rows for this drawing (frequency ×4, trains ×3, express/airport/dash/
hall, rush-hours dashed + few-trips dotted) — the panel scrolls (516 px visible
of 1005 px content). Coverage is complete at this drawing; every drawn style
has a row.

**Cost.** Accepting the panel: ~0 (coverage detector per PLAN item 2, then
done). Adding the gloss (Option B mock): a small dismissible strip, one-off
text — roughly half a day of agent time, and it permanently covers map there.

**Recommendation: accept the panel as “explained”, add nothing.** Reason: the
Key button is labelled in words (“Key”), always on screen, and the panel is
complete per drawing. The gloss trades a permanent map cover (Principle 5,
calm) for a gain we have not measured — first-time riders who miss a labelled
button. If we later sample riders who cannot say what dashed means, the gloss
can return then. Principle engaged: P2 (readable) vs P5 (calm) — the panel
satisfies P2 without spending map.

If you disagree: Option B is shown; a cheaper middle step is bolding the Key
pill or adding “what the lines mean” to its label.

---

## Q2 — Thumb-cluster threshold: is the bottom-left cluster by-design? (p13-zoom-buttons)

`02-thumb-cluster.png` — z11.1 dark. Today vs zoom pill hidden (QA mock).

**What riders notice.** Bottom-left: zoom pill 132×44, locate button stacked
above it; bottom-right: Key + theme. The four bottom controls’ union box is
366×100 px ≈ **11.1% of the phone screen** (pill alone 1.8%). Every button
meets the 44 px touch target. The map behind them stays readable; the pill
sits over map, not under the thumb’s natural rest only — the thumb must travel
between locate (above) and pill (below) and Key/theme (right).

**Cost.** Accept as-is: 0, pin closes by-design. Remove the pill: pinch/double-
tap only — measurable loss for one-handed use; someone must still wire a
fallback. Shrink/move: redesign + focus-order work, days.

**Recommendation: by-design; set no fault threshold.** Reason: 11% union share
is well under the 20% chrome rule the page already passes everywhere, targets
pass, and the cluster is the only zoom control a one-thumb rider can reach.
A share threshold would fire on every normal view. Keep reporting the number
(chrome-covers already does) without a fail line. Principle 2 (pleasure to
use, answers at once) beats Principle 5 here: a reachable zoom beats an
uncovered corner. Go mode already hides the pill when the thumb is busy
(#400), which is the right place for calm.

If you want a line anyway: “union share > 15% = note” would catch regressions
without failing today (11.1%).

---

## Q3 — Downtown bus grid reads as streets: fix or accept? (p09-grid)

`03-bus-grid.png` — downtown z12.85 dark. Today vs same place, streets only.

**What riders notice.** In the today panel the downtown bus streets are wide
saturated-blue bands with route numbers beside them (“1, 10, 23”, “38”, “9,
ART”); the underlying streets are the faint grey grid beneath. In the
streets-only panel the same place is nearly bare — faint roads, no numbers.
The two read differently at a glance: blue + numbers = buses; grey = streets.
Saturated pixels in the downtown crop are ~11% in both themes (bus/rail ink).
The pin’s worry — bus lines indistinguishable from streets — does not hold on
this build: the bus bands sit *on* the streets but are drawn in a different
colour, weight, and with numbers (Principle 4: each label tied to its street).

**Cost.** Accept: 0; pin closes as by-design, weekly model question keeps
sampling it (PLAN item 5). Restyle (e.g. thinner bands / different hue):
rebuild + re-tune every drawing, weeks, and risks Principles 1–3 (the band
*is* how frequency reads at a glance).

**Recommendation: accept — the grid *is* the streets, drawn as buses.** Reason:
truth before tidiness — the bands follow real streets because buses run there;
making them look less like streets would misstate where service runs
(Principle 1) and weaken “how often” (Principle 3). Colour + numbers already
separate them from the basemap. Keep the weekly journey question as the guard;
if riders/models repeatedly misread it, revisit with that evidence.

---

## Step-0 findings that are *not* decisions (no ask)

- **p12-live-switch is fixed.** PLAN item 1 step 0, both themes: Network →
  grey dot, “Live”; Live pressed → segment fill + inset ring, amber dot,
  label gains age (“Live, just now” / “1 min ago”, `public/js/age.js`). All
  three states are distinguishable in pixels; stale only dims the dot
  (opacity 0.45), which still reads. PLAN item 1 can proceed straight to the
  detector; no product call needed.
- **p09-styles coverage holds today.** Drawing 0, both themes: 13 Key rows
  cover every visible line layer (`bus-0`, `bus-part-time-0`, `bus-limited-0`,
  `marked-dash-0`, `pair-air-*`, `rail-0`, halls). Residual per PLAN item 2:
  drawn-but-never-keyed classes at other drawings — detector work, not Chris.

## Evidence

- Raws read: `key-{dark,light}-{closed,open}.png`, `p12-{dark,light}-{network,
  live,live-stale,go}.png`, `thumb-dark-{network,go}.png`,
  `grid-{dark,light}-today.png`, streets-only mocks, gloss mock.
- Live was on for real (local relay on 8793): 29 rendered live features;
  mode hash `?mode=live` confirmed. No map code changed; mocks were QA-only
  in-page toggles (paint opacity / DOM), never restyled features.
- Versions: build `500249d0` (branch `mac/594-step0-r2`), viewport 390×844
  @2x Chromium, themes light+dark captured, composites dark.
