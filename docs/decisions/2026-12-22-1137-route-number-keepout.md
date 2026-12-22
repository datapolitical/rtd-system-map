# 2026-12-22: route numbers and loose rail letters keep off the controls by feature id

Issue #1137, from the #1127 label-contrast sample: a station name placed under the page's own
controls (Ball Arena / Elitch Gardens was the named case) and, measured at 390 x 844, a route
number 69% hidden under the attribution line.

## What the measurement found

- Station names: after the page settles, every station name whose box meets an opaque control
  is already held off it (`offName` true, #1076). At capture time, before the settling queue
  runs, the same names are still drawn; their pixels are not actually hidden in most cases
  (`hidden` 0), because the control's box is a transparent container or the glyphs sit clear of
  the visible buttons. No station-name case survived settling.
- Route numbers and rail letters: these layers allow overlap (`text-allow-overlap`, style.js),
  so the unseen keepout marks cannot hold them back, and they had no `nid` for the name
  feature-state. A route number under the credit stayed there: 69% of its text unreadable.

## Decision

`promoteId` is now `fid`, a property the build writes on every sheet feature (#1137,
scripts/lib/sheets.mjs): a station's `nid` where it has one (so the name, its letters, chips
and arrow keep sharing one state, as #1076 set), else an id of its own. The page asks each
control's box which allow-overlap labels it meets (`queryRenderedFeatures` with the box) and
hides those by feature-state: `offLabel` for route numbers, `offLetter`/`offChip`/`offPointer`
for letters. A held label is no longer drawn and so cannot be queried again; its stored
geometry is re-tested against the controls on every pass and its state cleared when it leaves
them.

Nothing is moved: the labels are hidden, the lines and stations stay where the data puts them.

## Evidence

qa/covered-names/REPORT.md: the 14 pin views (p05, p06) at 390 x 844, both themes, every
station name and route number whose box met a control, with crops; before/after captures of
the route number under the credit and the rail letter under the search bar.
