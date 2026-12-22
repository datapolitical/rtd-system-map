# 2026-12-22: search matches a name's abbreviation both ways, and a station's slash corner (#1163)

The search coverage audit (`qa/search-coverage/REPORT.md`) typed every rail
station's name and its variants, 15 bus routes, and 250 stop names sampled
from RTD's data into the box on a phone-sized page, and found two kinds of
name that matched nothing at all.

## What was wrong

- **An abbreviation printed in the data.** Rider shorthand (#445) expanded a
  typed word before matching (`ctr` to `center`, `stn` to `station`) and threw
  the typed word away. So a name that itself prints the abbreviation --
  `48th Ave/Brighton Blvd@Nat'l Western Ctr` (a station),
  `Aurora Metro Center Stn Gate F` (a stop) -- had `center`/`station` sought
  in a name that says `Ctr`/`Stn`, and found nothing. Typing the name exactly
  as the map shows it failed.
- **A corner written with a slash.** `atCrossing` read a name's crossing only
  around `&` or `and`. RTD writes the same corner as `X / Y` at stations
  (`Commerce City / 72nd Ave`) and `X & Y` at stops (`Commerce City & 72nd`),
  so a rider typing either form found the stops and never the station.

## The rule

Chris's issue asks for the names riders type to find the thing they name, and
for aliases to come from RTD's data, never from a hardcoded list. So:

- A typed word matches a name word as **itself or as what either side stands
  for** (`formsOf` in `public/js/search/find.js`): `ctr` matches `Ctr` and
  `Center`, `stn` matches `Stn` and `Station`, and a rider's long form matches
  the data's short one too. The expansion no longer replaces the typed word.
- A **name's** corner is read with `/` as well as `&` and `and`
  (`NAME_CROSSING`, used by `atCrossing`); a **query's** own corner keeps to
  `&` and `and`, so what a slash in the query means is unchanged.

No RTD name is written in the code: both rules compare forms and separators,
and the audit derives every query from the built data.

## Evidence

- `test/search-find.test.mjs`, "a name that uses an abbreviation is found as
  typed and spelled out (#1163)" (red before: the station and both stop
  spellings found nothing; green after), and "a station named with a slash is
  found at the corner typed with `&` (#1163)" (red before, green after).
- `qa/1163-search/` before/after captures on real data, 390 x 844, light and
  dark: `*-station-abbr`, `*-stop-abbr`, `*-corner`.
- The audit after the change: 620 of 621 queries pass, in the data run and in
  the page run, light and dark, the same one in each.

## Not covered

- RTD stop descriptions (and any other alias field) are not in the built data,
  so no query comes from them; the check picks them up when the build carries
  them.
- A multi-word expansion (`light rail` for `lrt`) is still matched one word at
  a time, so it does not count as "in place" for the whole-name bonus.
- The one open query: `Broadway`, a bus route's name, ranks 4th and 5th behind
  places and a station named for the street. That is a ranking trade-off, not
  a miss, and is left to its own issue (text in the report).
