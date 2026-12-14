# Verification ownership

How a change is checked before it is called done. The map's correctness,
readability, appearance and performance requirements apply to every change. A
passing script alone is not visual acceptance. Follow
[evaluation.md](evaluation.md) for version-specific coverage, rider
priorities, detector calibration and evidence for each fix. Unmeasured
applicable criteria prevent an overall pass.

**If you are an outside contributor,** run the checks in
[CONTRIBUTING.md](../CONTRIBUTING.md), keep before/after evidence for a
drawing change, and describe what you ran in the pull request. The sections
below describe the maintainer's implementation agent, which owns routine
quality evaluation, including visual judgment. They are the fuller standard,
and a contributor's evidence should meet the same bar where it applies.

## The maintainer's implementation agent

1. Reproduce each reported or observed defect on a named build. Preserve the
   exact camera, zoom, theme and capture before changing it.
2. Run applicable data, geometry and interaction checks. For continuous zoom,
   sample fractional zooms and both sides of each drawing boundary.
3. Inspect rendered phone-size captures in both themes. Check letters, station
   association, route-chip order, rail spacing, joins, ends, label collisions,
   selected routes and space covered by controls. Inspect frames during motion
   where an endpoint screenshot could hide a defect.
   For anything that runs while the map is in use (Live, Go, panning,
   zooming, a mode switch), also run the interaction check (#471) with the CPU
   slowed 4x and read its long tasks, frame gaps and refresh cost against
   DESIGN.md "Smooth in use". A screenshot cannot show lag. A physical phone
   is still the last word on real performance, but the throttled check is
   routine agent work and is never left for that phone check.
4. Fix defects, preserve a known failing example, and add a regression check
   where a meaningful detector is possible. Prove the detector catches the
   original fault. Do not lower a threshold to make the fixed build pass.
5. Repeat the affected checks and inspect the corrected captures. Report what
   passed, what remains, and the measured limitations, with the build and evidence.
6. Choose technical implementations from that evidence and the design principles.
   Present a recommendation rather than asking the user to conduct routine
   comparisons or select an algorithm without supporting analysis.

Existing commands and the branch boundaries are in
[development.md](development.md). Keep the disabled branch-preview workflow
disabled unless explicitly authorized to enable it. Run relevant checks during
implementation; a future automation project is not a prerequisite for fixing
defects now.

## When the maintainer is needed

- A real product tradeoff that the existing principles and evidence do not resolve.
- A physical-device behavior unavailable to the tools, such as iPhone Safari
  pull-to-refresh, actual VoiceOver speech, or physical-phone rendering/touch
  responsiveness. Complete the automated and visual work first and ask only
  for the specific remaining observation.
- A concise approval of a verified release candidate before a version tag or
  formal release. The maintainer is not asked to repeat the agent's test matrix.

Every request includes one exact action or choice, a working candidate, the
relevant before/after evidence and the reason the agent cannot answer it.
Combine related device checks into one focused session when practical.
Ordinary fixes and unrelated engineering continue while such a check is pending.

## Evidence and closure

Use GitHub Issues as the canonical tracker. Remove `needs Chris` when routine
agent work remains; add it when a concrete user-only request is ready. Do not
close a defect merely because it was fixed in a local preview.

Reports distinguish unit/geometry checks, rendered inspection, emulated browser
interactions and physical-device measurements. Emulation does not establish
actual iOS behavior or physical-phone performance. Preserve a real evidence gap
as such; it does not turn every view into a manual acceptance task.
