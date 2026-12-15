# #114 item 39 residual — z11 express-shield density (PR802)

Diagnosis: PR797 doubled shield spacing on sheets 0-1 (300/320px), but the z11
drawing is fractional sheet id 1.5, so sample() interpolated 320 (sheet 1) to
200 (sheet 2) = 260px at z11, erasing most of the doubling there.

Fix: shieldSpacing() holds the overview spacing flat through id 1.5 (320px),
falling to sheet 2's 200px only at id 2. Sheets 0,1,2,3,4 unchanged.

Captures (US-36 z11, 390x844, mac-job own-build 1441 at 7ac32aac; before = mac-job 1439 own-build at main 973a168b (260px). It matches PR797's same-recipe capture placements exactly.):
- Before (dark, read myself): 6 FF shields in frame along US-36.
- After (dark+light, read myself): 4 FF shields in frame — the NW pair and
  the mid-line shield remain, line still named, no longer studded.

Principles: #2 "It is a pleasure to use, and everything can be read";
#5 "The map is calm, not crowded."

Tests: mac-job 1441 — 114-residuals + load-speed, 14 pass. CI on PR802 green
(test/workers/recall/file-count pass; data check pending at time of writing).
