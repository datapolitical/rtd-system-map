# 2026-12-15: three standing fault groups adjudicated on live evidence

Groups cda8d21053ea (colour-close), faf547af608f and 6be46141c03c
(label-covered) were all still `open` and unquieted in the findings
store (`~/rtd-screen/findings.json`, lastSeen 2026-12-14) when checked.
Live evidence: mac-job 1350 (command job, base
`ao/fault-adjudication/captures641` 59521677c) captured the live site at
each worst-place view at 402x874 with transit features rendered
(transitFeats 1621 / 1807 / 1967, all > 0) plus the colour-close pair
table. Captures and `info.json` are under `qa/faults641-capture/`; the
colour table is `qa/faults641-capture-colour.txt`. No threshold was
loosened and no detector was changed.

## cda8d21053ea — colour-close, E~bus-c60-airport-tier-peak (dark, drawings 2 and 2.5)

Already fixed on main by #636 (decision 2026-12-14 in
`docs/decisions/0000-to-2026-12-14.md`): "the quiet airport tone was
13.6 CIEDE2000 from the drawn violet rail ink where the two meet, under
the colour-close detector's 16, while the plain quiet bus blue was 19.7
clear. The quiet step … now takes a hue derived from RTD's rail colours
… measured 17.5 after". The current pair table
(`qa/faults641-capture-colour.txt`) contains no
`E~bus-c60-airport-tier-peak` pair at drawings 2 or 2.5 at all, so the
group as keyed no longer occurs. Principle 1 ("Nothing a rider acts on
is wrong") and Principle 3 ("How often service comes is obvious at a
glance") keep the fix; the group is quieted on the #636 fix evidence,
not on a threshold change. Residual observation for a future group,
not this one: the frequent airport ink (`#8f98df` dark) still sits
13.7 CIEDE2000 from the E line violet where they meet at other
drawings, which the 2026-12-14 decision explicitly accepts ("Frequent
airport steps keep their indigo hue, band, spine, dash and plane").

## faf547af608f — label-covered, name:?@39.70,-104.96 (dark, drawing 1.5, shot-2 z11.51)

Fixed on main by #684 (decision `2026-12-14-screen1214-covered.md`):
"the old scale dropped whole names whose glyphs clear every control —
I-25 / Broadway at the shot-2 camera (z11.51, drawing 1.5) … which the
screen checks then read as names covered by a line." That is this
group's exact camera. The original crop (`crops/faf547af608f.png` in
the 2026-12-14 nightly pack) shows the red box below "Details" with no
readable name in it. Live capture `qa/faults641-capture/faf547af608f-dark.png`
(read by the adjudicator) shows "I-25 / Broadway" fully readable at
z11.5133, clear of every line, and `info.json` lists it among the
rendered names. Decision 2026-11-06 "no name covers a line" and
Principle 4 ("Every label clearly belongs to one thing") are satisfied
live; the group is quieted on the #684 fix evidence.

## 6be46141c03c — label-covered, name:?@39.80,-105.06 (dark+light, drawing 1.5, pin-p05-wm z11.1)

Same root cause and same fix (#684, `2026-12-14-screen1214-covered.md`):
"the 60th / Sheridan-Arvada Gold Strike name at the p05-wm camera —
which the screen checks then read as names covered by a line." The
original crop shows the red box at the left edge over empty ground and
a street curve, with no readable name in it. Live captures
`6be46141c03c-dark.png` and `6be46141c03c-light.png` (read by the
adjudicator) show no name covered by a bus line at z11.10 in either
theme, and `info.json` lists "60th/Sheridan-Arvada Gold Strike" among
the rendered station names in both themes. Decision 2026-11-06 "no
name covers a line" and Principle 2 ("everything can be read") are
satisfied live; the group is quieted on the #684 fix evidence.
