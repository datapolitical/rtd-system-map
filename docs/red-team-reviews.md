## V1 review (red team, 2026-11-01)

What V1 got wrong, measured on real screens. V2 fixes each of these; the
sections above describe the fixes.

**Correctness**

- Ten downtown stations with no trains were drawn exactly like served ones.
- The D Line was labeled "Rush hours only" for five trips between 4 and 6am.
- "Every 15 min on weekdays" was a midday figure presented as all-day.

**Hierarchy and color**

- A frequent bus was about as thick as a rail line, so rail didn't lead.
- Against the land color, half the official rail colors and the lighter bus
  tiers fall below 3:1:

  | Line | Contrast | Line | Contrast |
  |---|---|---|---|
  | Bus, frequent | 6.08 | Rail A | 1.85 |
  | Bus, every 30 | 3.36 | Rail G | 1.67 |
  | Bus, hourly | 1.95 | Rail R | 1.45 |
  | Bus, less than hourly | 1.63 | Rail C | 2.07 |
  | Rail N | 5.51 | Rail W | 2.94 |
  | Rail E | 9.47 | | |

- Look-alikes: B and D (1.42 apart), E and N (1.72), and the A Line against
  the every-30 bus blue (1.82). A blue bus palette made the A Line read as a
  bus.
- On shared track, lines swapped color as they overlapped, and C and D read
  as yellow-and-green "hazard tape" because the dashed D was drawn on top.

**Basemap and symbols**

- Positron's italic capital neighborhood names, highway shields, and street
  names larger than route numbers competed with transit.
- Park-n-Rides and transit centers were "P" and "T" text squares; "T" reads as
  the T Line.
- FlexRide's green tint read as parks; the district mask had a hard edge; the
  attribution was a full-width bar on phones.

**Interface**

- The legend gave route counts nobody needs and rail letters without
  destinations, and on desktop it covered Boulder, because the opening view
  didn't pad for it.
- The screen was blank while data loaded.
- Popups listed up to 20 routes with repeated wording; station popups listed
  nearby buses but not the station's own trains.
- The keyboard reached only the zoom and location buttons.

**Speed**

| Test | Basemap style | Transit visible | Idle |
|---|---|---|---|
| Desktop, local | | 1.6 s | 2.3 s |
| Phone (150 ms latency, 1.6 Mbps, 4x slower CPU) | 5.2 s | 7.2 s | 8.4 s |

The page waited for every data file, including 1.3 MB of bus stops, before
creating the map, then waited for every basemap tile before drawing any
transit. "Transit visible" here is when the first transit layer was added;
filmed, transit reached the phone's screen with the basemap, at 8.4 s. V2's
step 1 shows it at 6.7 s, measured the same way. Compressed sizes: routes 141 KB, stops 121 KB, boundary 28 KB.

## V2 review (red team, 2026-11-07)

What V2 gets wrong, measured on Chris's phone in dark mode at zoom 10.5 and
on headless captures at 9.2, 10.3, 11.2, 12 and 14 in both themes. V3 fixes
each of these; the roadmap under "Milestones" says in what order.

**Correctness**

- Station marks looked like the other theme's. In dark mode the shared-track
  bars read as bright white pills while single-line dots read dark. Checked
  2026-11-07 with pixel probes in headless captures: every mark is drawn in
  the right theme. The tick's light edge is 1.6 px on a mark 6 to 8 px tall,
  drawn at 60 to 80 percent of its size from zoom 9 to 11, so the edge
  covers most of the mark and a dark fill with a light edge reads light. A
  weight problem, folded into step 2 of the roadmap.
- The Key says "Weekdays, 9am to 3pm" on a Saturday morning, beside a Live
  pill that says now. The two claims sit on one row.
- Live is on at zoom 10 and nothing on the screen is live: trains draw
  from 11 and buses from 13, and nothing says to zoom in. The pill's time
  reads as a clock, not as the age of the data.

**Marks and hierarchy**

- Shared-track stations pile up. Between 10 and 11 the C, E and W corridor
  has five stations within about a mile; each bar is as wide as three lines
  and turned to the track where the track is curving, so they stack as
  rotated pills at the one place people look first. The bar at the B and G
  split sits crooked because the lines it spans aren't parallel there yet.
- Union Station has no mark of its own from 9.75 to 11, and its name sits a
  quarter of the screen west of it, in empty space. "Alameda",
  "Decatur-Federal" and "Sheridan" float with no visible tie to a mark.
- Rail letters were spaced 700 px apart, so the W and the T crossed a phone
  screen with no letter: a color and nothing else. (Fixed 2026-11-07, step
  4: 380 px, "Rail bullets".)
- In dark mode frequent buses are white lines on a near-black ground, and
  the bus network reads as a street grid; the ribbon up I-25 with the 25
  shield on it reads as a freeway. Nothing outside the collapsed Key says
  white means bus. (Fixed 2026-11-07, step 5: a periwinkle, and shields
  give way to bus lines; "Dark mode".)
- At 14 in light mode buses are ink arrows on ink bus lines and vanish into
  the 16th Street grid; their numbers wait for 16. (Fixed 2026-11-07, step
  5: a wide white ring, numbers from 14.5; "Symbols".)
- The Key draws a rail station as a hollow ring; the map draws a dot at 10
  and a capsule from 11, and the dot looks like the Key's bus stop.
- A train in the Union Station yard draws in a park with no track near it
  and reads as an error. (Fixed 2026-11-07, step 5: drawn at 45% when over
  200 m from its line; "2. Live".)

**What holds**

Shared track (C, E and W; E and R; B and G; A and N) reads as separate
ribbons with no overlap in both themes at every zoom. Rail leads buses,
buses lead streets. The overview at 9 is a clean diagram. The train arrows
read as vehicles, not stations, keep their letter upright, and open their
route on a tap. The Union Station capsule at 14 is the mark this document
describes. Live works end to end against the deployed relay, and its stale
and failure states have words.

