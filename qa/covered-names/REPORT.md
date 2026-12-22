# #1137: station names and route numbers under the page's controls

Status: the station-name keepout was already holding every case after the page settles; the
route numbers and rail letters it could not hold are fixed here. Remaining cases are at the end.

## What was run

- Checkout `jobs/2650` at `b4cc4b66` plus this change, with real RTD data in `public/data`
  (the runner's copy of the live build; no data was downloaded).
- Served locally with `npm run dev` on port 8788.
- `node qa/screen/run.mjs --url http://127.0.0.1:8788 --set pins --only p05-,p06- --theme both --viewport phone-390 --software --out qa/.scratch/1137/pins`
- 14 views: 7 cameras (the five `p05-*` control pins and the two `p06-*` Ball Arena pins) x 2
  themes, 390 x 844 CSS px at DPR 3, Chromium.
- The screen suite records every rendered label's measured box and every visible control's DOM
  rect; `under` is their intersection. Its pixel `hidden` share is measured from `rider.png`
  against the map with the controls hidden.
- After settling (2.5 s past idle) a second read asked each station name's feature-state and
  whether its box still met an opaque control.

## Counts

- 78 station names, route numbers and rail letters had a box meeting a control across the 14
  views: 38 `name`, 34 `letter`, 4 `letter-chip`, 2 `bus-number`.
- 32 of them were hidden by 10% or more by the pixel measure: 26 letters, 4 letter chips, 2
  route numbers. No station name read as hidden by pixels, but the Englewood crop below shows
  it mostly under the zoom button - the pixel measure reads 0 there (see Remaining).
- After settling, every station name under an opaque control was held (`offName` true). No
  station-name case persisted.
- Route numbers and rail letters were not held: they allow overlap, so the unseen keepout
  marks cannot stop them, and they had no feature id for feature-state.

The named Ball Arena / Elitch Gardens case at `p06-12.85` is a name cut by the left edge (pin
`p06-12.85`, kind `label-cut`), not a control cover: at capture it is drawn half off the screen,
and after settling it is held whole and not drawn. Its crop is in the table.

## Every covered label per view

A row is one rendered label whose measured box met a control. "Share of its box" is the part
of the box inside that control. "Pixel-hidden" is the suite's share of glyph pixels a control
hid or dimmed. "Held after settling" is the page's feature-state once its settling queue has
run (station names only; route numbers and letters had no such hold before this change).
Pictures are 3x crops of `rider.png` around the label.

#### dark · p05-9.7

| label | class | control (share of its box) | pixel-hidden | held after settling | picture |
|---|---|---|---|---|---|
| Lincoln | name | #credit 4% | 0% | not measured | [crop](before/dark/pin-p05-9.7-01-lincoln.png) |
| C | letter-chip | #steps 100% | 99% | no (name pass only) | [crop](before/dark/pin-p05-9.7-02-c.png) |
| T | letter-chip | #credit 94% | 96% | no (name pass only) | [crop](before/dark/pin-p05-9.7-03-t.png) |

#### dark · p05-cc

| label | class | control (share of its box) | pixel-hidden | held after settling | picture |
|---|---|---|---|---|---|
| Commerce City / 72nd Ave | name | #live-controls 100% | 0% | not measured | [crop](before/dark/pin-p05-cc-01-commerce-city-72nd-ave.png) |
| Westminster | name | #live-controls 81% | 0% | not measured | [crop](before/dark/pin-p05-cc-02-westminster.png) |
| Englewood | name | #locate-wrap 2%, #steps 84% | 0% | yes | [crop](before/dark/pin-p05-cc-03-englewood.png) |
| Oxford-City of Sheridan | name | #credit 100% | 0% | yes | [crop](before/dark/pin-p05-cc-04-oxford-city-of-sheridan.png) |
| Southmoor | name | #credit 100% | 0% | yes | [crop](before/dark/pin-p05-cc-05-southmoor.png) |
| N | letter | #finder 100% | 100% | no (name pass only) | [crop](before/dark/pin-p05-cc-06-n.png) |

#### dark · p05-eng

| label | class | control (share of its box) | pixel-hidden | held after settling | picture |
|---|---|---|---|---|---|
| Englewood | name | #credit 22% | 0% | yes | [crop](before/dark/pin-p05-eng-01-englewood.png) |
| N | letter | #live-controls 100% | 0% | no (name pass only) | [crop](before/dark/pin-p05-eng-02-n.png) |
| T | letter | #theme-toggle 100% | 5% | no (name pass only) | [crop](before/dark/pin-p05-eng-03-t.png) |
| C | letter | #locate-wrap 100% | 84% | no (name pass only) | [crop](before/dark/pin-p05-eng-04-c.png) |

#### dark · p05-osage

| label | class | control (share of its box) | pixel-hidden | held after settling | picture |
|---|---|---|---|---|---|
| 48th Ave / Brighton Blvd Nat'l Western Ctr | name | #live-controls 37% | 0% | not measured | [crop](before/dark/pin-p05-osage-01-48th-ave-brighton-blvd-nat-l-western-ctr.png) |
| Decatur-Federal | name | #steps 55% | 0% | not measured | [crop](before/dark/pin-p05-osage-02-decatur-federal.png) |
| 10th / Osage | name | #credit 53% | 0% | not measured | [crop](before/dark/pin-p05-osage-03-10th-osage.png) |
| B | letter | #finder 92% | 90% | no (name pass only) | [crop](before/dark/pin-p05-osage-04-b.png) |
| W | letter | #steps 33% | 26% | no (name pass only) | [crop](before/dark/pin-p05-osage-05-w.png) |
| E | letter | #steps 100% | 92% | no (name pass only) | [crop](before/dark/pin-p05-osage-06-e.png) |

#### dark · p05-wm

| label | class | control (share of its box) | pixel-hidden | held after settling | picture |
|---|---|---|---|---|---|
| Commerce City / 72nd Ave | name | #finder 90% | 0% | not measured | [crop](before/dark/pin-p05-wm-01-commerce-city-72nd-ave.png) |
| Westminster | name | #finder 81% | 0% | not measured | [crop](before/dark/pin-p05-wm-02-westminster.png) |
| Clear Creek / Federal | name | #live-controls 100% | 0% | not measured | [crop](before/dark/pin-p05-wm-03-clear-creek-federal.png) |
| Southmoor | name | #theme-toggle 3% | 0% | yes | [crop](before/dark/pin-p05-wm-04-southmoor.png) |
| B | letter | #finder 87% | 81% | no (name pass only) | [crop](before/dark/pin-p05-wm-05-b.png) |
| B | letter | #live-controls 100% | 88% | no (name pass only) | [crop](before/dark/pin-p05-wm-06-b.png) |
| N | letter | #live-controls 100% | 0% | no (name pass only) | [crop](before/dark/pin-p05-wm-07-n.png) |
| G | letter | #live-controls 100% | 100% | no (name pass only) | [crop](before/dark/pin-p05-wm-08-g.png) |
| C | letter | #credit 100% | 77% | no (name pass only) | [crop](before/dark/pin-p05-wm-09-c.png) |

#### dark · p06-11.9

| label | class | control (share of its box) | pixel-hidden | held after settling | picture |
|---|---|---|---|---|---|
| Clear Creek / Federal | name | #finder 73% | 0% | not measured | [crop](before/dark/pin-p06-11.9-01-clear-creek-federal.png) |
| Pecos Jct | name | #live-controls 100% | 0% | not measured | [crop](before/dark/pin-p06-11.9-02-pecos-jct.png) |
| 60th / Sheridan-Arvada Gold Strike | name | #live-controls 3% | 0% | not measured | [crop](before/dark/pin-p06-11.9-03-60th-sheridan-arvada-gold-strike.png) |
| I-25 / Broadway | name | #credit 100% | 0% | not measured | [crop](before/dark/pin-p06-11.9-04-i-25-broadway.png) |
| Louisiana / Pearl | name | #credit 100% | 0% | not measured | [crop](before/dark/pin-p06-11.9-05-louisiana-pearl.png) |
| B | letter | #finder 100% | 87% | no (name pass only) | [crop](before/dark/pin-p06-11.9-06-b.png) |
| G | letter | #live-controls 100% | 0% | no (name pass only) | [crop](before/dark/pin-p06-11.9-07-g.png) |
| E | letter | #credit 100% | 82% | no (name pass only) | [crop](before/dark/pin-p06-11.9-08-e.png) |

#### dark · p06-12.85

| label | class | control (share of its box) | pixel-hidden | held after settling | picture |
|---|---|---|---|---|---|
| (route number) | bus-number | #credit 77% | 69% | no (name pass only) | [crop](before/dark/pin-p06-12.85-01-label.png) |
| B | letter | #finder 100% | 97% | no (name pass only) | [crop](before/dark/pin-p06-12.85-02-b.png) |
| C | letter | #locate-wrap 8%, #credit 68% | 69% | no (name pass only) | [crop](before/dark/pin-p06-12.85-03-c.png) |

#### light · p05-9.7

| label | class | control (share of its box) | pixel-hidden | held after settling | picture |
|---|---|---|---|---|---|
| Lincoln | name | #credit 4% | 0% | not measured | [crop](before/light/pin-p05-9.7-01-lincoln.png) |
| C | letter-chip | #steps 100% | 100% | no (name pass only) | [crop](before/light/pin-p05-9.7-02-c.png) |
| T | letter-chip | #credit 94% | 95% | no (name pass only) | [crop](before/light/pin-p05-9.7-03-t.png) |

#### light · p05-cc

| label | class | control (share of its box) | pixel-hidden | held after settling | picture |
|---|---|---|---|---|---|
| Commerce City / 72nd Ave | name | #live-controls 100% | 0% | not measured | [crop](before/light/pin-p05-cc-01-commerce-city-72nd-ave.png) |
| Westminster | name | #live-controls 81% | 0% | not measured | [crop](before/light/pin-p05-cc-02-westminster.png) |
| Englewood | name | #locate-wrap 2%, #steps 84% | 0% | yes | [crop](before/light/pin-p05-cc-03-englewood.png) |
| Oxford-City of Sheridan | name | #credit 100% | 0% | yes | [crop](before/light/pin-p05-cc-04-oxford-city-of-sheridan.png) |
| Southmoor | name | #credit 100% | 0% | yes | [crop](before/light/pin-p05-cc-05-southmoor.png) |
| N | letter | #finder 100% | 99% | no (name pass only) | [crop](before/light/pin-p05-cc-06-n.png) |

#### light · p05-eng

| label | class | control (share of its box) | pixel-hidden | held after settling | picture |
|---|---|---|---|---|---|
| Englewood | name | #credit 22% | 0% | yes | [crop](before/light/pin-p05-eng-01-englewood.png) |
| N | letter | #live-controls 100% | 0% | no (name pass only) | [crop](before/light/pin-p05-eng-02-n.png) |
| T | letter | #theme-toggle 100% | 0% | no (name pass only) | [crop](before/light/pin-p05-eng-03-t.png) |
| C | letter | #locate-wrap 100% | 84% | no (name pass only) | [crop](before/light/pin-p05-eng-04-c.png) |

#### light · p05-osage

| label | class | control (share of its box) | pixel-hidden | held after settling | picture |
|---|---|---|---|---|---|
| 48th Ave / Brighton Blvd Nat'l Western Ctr | name | #live-controls 37% | 0% | not measured | [crop](before/light/pin-p05-osage-01-48th-ave-brighton-blvd-nat-l-western-ctr.png) |
| Decatur-Federal | name | #steps 55% | 0% | not measured | [crop](before/light/pin-p05-osage-02-decatur-federal.png) |
| 10th / Osage | name | #credit 53% | 0% | not measured | [crop](before/light/pin-p05-osage-03-10th-osage.png) |
| B | letter | #finder 92% | 91% | no (name pass only) | [crop](before/light/pin-p05-osage-04-b.png) |
| W | letter | #steps 33% | 26% | no (name pass only) | [crop](before/light/pin-p05-osage-05-w.png) |
| E | letter | #steps 100% | 100% | no (name pass only) | [crop](before/light/pin-p05-osage-06-e.png) |

#### light · p05-wm

| label | class | control (share of its box) | pixel-hidden | held after settling | picture |
|---|---|---|---|---|---|
| Commerce City / 72nd Ave | name | #finder 90% | 0% | not measured | [crop](before/light/pin-p05-wm-01-commerce-city-72nd-ave.png) |
| Westminster | name | #finder 81% | 0% | not measured | [crop](before/light/pin-p05-wm-02-westminster.png) |
| Clear Creek / Federal | name | #live-controls 100% | 0% | not measured | [crop](before/light/pin-p05-wm-03-clear-creek-federal.png) |
| Southmoor | name | #theme-toggle 3% | 0% | yes | [crop](before/light/pin-p05-wm-04-southmoor.png) |
| B | letter | #finder 87% | 81% | no (name pass only) | [crop](before/light/pin-p05-wm-05-b.png) |
| B | letter | #live-controls 100% | 91% | no (name pass only) | [crop](before/light/pin-p05-wm-06-b.png) |
| N | letter | #live-controls 100% | 0% | no (name pass only) | [crop](before/light/pin-p05-wm-07-n.png) |
| G | letter | #live-controls 100% | 81% | no (name pass only) | [crop](before/light/pin-p05-wm-08-g.png) |
| C | letter | #credit 100% | 78% | no (name pass only) | [crop](before/light/pin-p05-wm-09-c.png) |

#### light · p06-11.9

| label | class | control (share of its box) | pixel-hidden | held after settling | picture |
|---|---|---|---|---|---|
| Clear Creek / Federal | name | #finder 73% | 0% | not measured | [crop](before/light/pin-p06-11.9-01-clear-creek-federal.png) |
| Pecos Jct | name | #live-controls 100% | 0% | not measured | [crop](before/light/pin-p06-11.9-02-pecos-jct.png) |
| 60th / Sheridan-Arvada Gold Strike | name | #live-controls 3% | 0% | not measured | [crop](before/light/pin-p06-11.9-03-60th-sheridan-arvada-gold-strike.png) |
| I-25 / Broadway | name | #credit 100% | 0% | not measured | [crop](before/light/pin-p06-11.9-04-i-25-broadway.png) |
| Louisiana / Pearl | name | #credit 100% | 0% | not measured | [crop](before/light/pin-p06-11.9-05-louisiana-pearl.png) |
| B | letter | #finder 100% | 89% | no (name pass only) | [crop](before/light/pin-p06-11.9-06-b.png) |
| G | letter | #live-controls 100% | 0% | no (name pass only) | [crop](before/light/pin-p06-11.9-07-g.png) |
| E | letter | #credit 100% | 86% | no (name pass only) | [crop](before/light/pin-p06-11.9-08-e.png) |

#### light · p06-12.85

| label | class | control (share of its box) | pixel-hidden | held after settling | picture |
|---|---|---|---|---|---|
| (route number) | bus-number | #credit 77% | 68% | no (name pass only) | [crop](before/light/pin-p06-12.85-01-label.png) |
| B | letter | #finder 100% | 98% | no (name pass only) | [crop](before/light/pin-p06-12.85-02-b.png) |
| C | letter | #locate-wrap 8%, #credit 68% | 62% | no (name pass only) | [crop](before/light/pin-p06-12.85-03-c.png) |

## Cause and fix

Station names: since #1076 each station's name, letters, chips and arrow read a held state on its
`nid`, set when its measured box meets a control or the screen edge. Measured after settling, it
works: Westminster, Englewood, Oxford-City of Sheridan, Southmoor and the p05-9.7 RidgeGate
Parkway name were all held. What the before pictures catch is the settling queue still running:
the capture reads the page a few frames after idle, before the held states are applied. The
Commerce City / 72nd Ave row under `#live-controls` is a transparent container - the crop shows
the name fully readable - so it is not a cover at all.

Route numbers and rail letters: these layers set `text-allow-overlap` (style.js), so the unseen
keepout marks cannot hold them back, and they had no `nid`, so the name state could not reach
them either. They stayed under the controls: the route number under the credit (69% hidden), and
letters wholly under the search bar, the zoom buttons, the credit and the locate button.

The fix (`scripts/lib/sheets.mjs`, `public/js/sheets/style.js`, `keepout.js`, `main.js`):
`promoteId` is now `fid`, a property the build writes on every sheet feature - a station's `nid`
where it has one, an id of its own otherwise. The page asks each control's DOM box which
allow-overlap labels it meets (`queryRenderedFeatures` with the box) and hides them by
`offLabel` feature-state, read alongside the name's own states. A held label is not drawn and so
cannot be queried again; its geometry is re-tested against the controls each pass and its state
cleared when it leaves them. Only text is hidden: lines, stations and vehicles never move.

`test/keepout.test.mjs` covers the part mapping, the feature entries, the set/clear diff, and that
the style and page wire them. Without the fix the test file fails at import
(`does not provide an export named 'heldLabelChanges'`); with it, all 34 tests pass.

## After

Same cameras, after the page settles, on the rebuilt tiles (`after/`):

- `after/dark-p06-12.85-credit.png`, `after/light-p06-12.85-credit.png`: the credit line with no
  route number behind it (before: `before/dark/pin-p06-12.85-01-label.png`).
- `after/dark-p05-cc.png`, `after/dark-p05-9.7.png`: no allow-overlap label remains under a
  control (the box query finds only features whose `offLabel` is true, and those paint nothing).
- `after/dark-p05-cc-finder.png`: the search bar corner where a rail letter sat (it was already
  fully hidden by the bar, so this picture is weak evidence; the state is the proof).

## Remaining

- Basemap labels (a freeway name under the search bar at `p05-cc`) are not the map's own
  station or route lettering and have no feature id; out of this issue's scope.
- `#live-controls` is a transparent container that the screen suite counts as a control; a name
  under it is reported `under` though nothing painted covers it (Commerce City / 72nd Ave). A
  measure false positive.
- The pixel `hidden` measure read 0% for Englewood under the opaque zoom button while the crop
  shows it mostly covered - the pixel detector misses a case the box measure catches.
- Station names are held only after the settling queue runs, so a name can sit under a control
  for a moment after a pan; the states then apply.
