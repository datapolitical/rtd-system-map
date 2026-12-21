# #952 verification: every one-row list the plan places is drawn

Refs #952. Follow-up to `2026-12-20-952-route-lists.md`.

## Diagnosis

The #952 fix stopped setting a route list across another street's line. Some
lists were then left off, which the earlier decision allowed ("a run that can
find no clear place is left unlabelled on that sheet"). The verification
counted, per route drawn in the hub view (z13-z16, light and dark), how many
route-number labels it gets before and after, from rendered features.

At z15 the list `1, 6, 10, 23, 43` no longer drew. The lettering plan still
holds it (it is one of the plan's route-list labels), and the sheet data has
it, so the build did not drop it: the page's collision did. A probe of that
view (Mac job 2513) found five planned lists not drawn on sheet 3.5, and all
five drew when `text-allow-overlap` was turned on in the page. The bottom
controls were raised by #1062, so the list, at the bottom of this camera, now
falls in their keep-out marks.

## Chosen

`bus-number` and `picked-number` set `text-allow-overlap: true` on every
drawing, not only sheet 4. The build places one-row lists and audits every
pair (`check:plan`: no overlapping pairs), so the page must draw what the plan
placed instead of silently dropping it. The keep-off marks stay: a list
overlapping an unseen mark is drawn, but a mark's own symbol is unchanged.

Two-row stacks keep the narrower sheet-4 rule. With overlap forced on every
drawing, the z15 stacks drew over the G disc and the Union Station letters
and name (Principle 4), and no stack was a regression: every stacked list
dropped at z15 was already dropped before. They keep off as they did.

## Principles

- 1. **Nothing a rider acts on is wrong.** A route drawn with no number at
  all is a route a rider cannot act on.
- 4. **Every label clearly belongs to one thing.** A list the plan placed
  clear of crossing streets stays with its own street, and a drawn list
  does not make another label unreadable.
- 5. **The map is calm, not crowded.** Only lists the plan already placed
  draw; this adds no new list.

## Size

No size, rotation, row height or spacing changes. This changes only whether
a placed list is allowed to draw.

## Evidence

- Counts (routes with 0 numbers after and >0 before): z15, both themes, the
  one list `1, 6, 10, 23, 43`. Every other route at every zoom is unchanged
  or still named. Mac jobs 2491 (before, `ba0a5e18f`) and 2492 (after,
  `5abcbf17c`).
- Probe (Mac job 2513): with allow-overlap on, the five dropped sheet-3.5
  lists draw, `1, 6, 10, 23, 43` among them.
- Verification (Mac job 2538, branch `ao/route-counts/route-lists-draw`):
  z15 draws 5 number labels in both themes including `1, 6, 10, 23, 43`
  (before the fix: 3, without it); the sheets tests pass 154/154.
  `check:recall` on the same change reports nothing worse than
  `baseline.json` (Mac job 2524); the full suite is green (Mac job 2523:
  2250 pass, 0 fail, 1 skipped).
- `test/sheets.test.mjs` "every build-placed one-row list always draws":
  fails on the old scope (sheet-3.5 one-row layers keep off), passes with it.

## Limits

Chromium at phone size on a GitHub runner, one reviewer; no physical phone.
Lists that fall outside the frame still step aside; panning or zooming brings
them back.
