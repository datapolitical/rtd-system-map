# RTD system map: design specification

> **Who this document is for.** It is the project's specification and decision
> record. Every change follows the [Principles](docs/principles.md#principles), "Zero
> maintenance", and the evidence bar in "Validation" and
> [docs/evaluation.md](docs/evaluation.md). Some sections also describe the
> maintainer's agent workflow (the status page, review page, agent progress
> files, and the `needs Chris` and `made by:` labels); an outside contributor
> can skip those. If you are sending your first change, start with
> [CONTRIBUTING.md](CONTRIBUTING.md). This file is a reference to search, not
> something to read from top to bottom.

> Current implementation: `main` is the production continuous map, launched
> 2026-12-05. The separate smooth-zoom trial is retired. Classic is preserved on
> `classic-archive`; its older interface details below are historical or planned
> features, rather than a second deployed application. See
> [the development guide](docs/development.md).


This is the source of truth for what this site is, who it is for, and how it
should look and behave. Search it before changing the map, the interface, or
the data pipeline. When a decision changes, update this file and add a file in
[docs/decisions/](docs/decisions/) (one per change).

The design record is four documents (#68): [the principles](docs/principles.md)
(six priorities, in order), this file (the specification), the
[decision log](docs/decisions/) (what was decided, and why), and
[measurements](docs/measurements.md) (what was measured, milestone by
milestone). Update the one a change belongs to; this file stays the
specification.

The deployed front page zooms continuously from the whole district to street
detail, using the build's drawings at several scales ("Five sheets"). Old
`/classic/` links redirect to that page. `/zoom/` is gone, with no redirect.
Classic and fixed-sheet interface details elsewhere below describe the archive,
earlier design stages or planned features.

**Contents**

- [Principles](docs/principles.md#principles) — the six priorities, in order (its own document).
- [Objective](#objective) — what the site is for and what opens.
- [Who it is for](#who-it-is-for) — riders, people on the move, and the people who talk about the system.
- [Why: the research behind these choices](#why-the-research-behind-these-choices) — moved to [docs/research.md](docs/research.md).
- [Zero maintenance: RTD's changes flow through automatically](#zero-maintenance-rtds-changes-flow-through-automatically) — the three build rules.
- [Non-goals](#non-goals) — what the site deliberately does not do.
- [What people can do, in priority order](#what-people-can-do-in-priority-order) — the map, Live, tapping, other times, search, rail and transfers.
- [Data](#data) — where every layer and schedule comes from.
- [Map design](#map-design) — the drawing rules, from colors to labels.
- [Five sheets](#five-sheets) — the five scales and how the page moves between them.
- [Interface](#interface) — layout, opening state, panels, search and links.
- [Installed on a phone](#installed-on-a-phone) — the Home Screen and browser behavior.
- [Voice](#voice) — the words the map uses.
- [Quality floor](#quality-floor) — the minimum for a change to be done.
- [Design review rubric](#design-review-rubric) — the card a drawing change is checked on.
- [Validation](#validation) — how the finished map is tried by a rider.
- [V1 review](#v1-review-red-team-2026-11-01) and [V2 review](#v2-review-red-team-2026-11-07) — moved to [docs/red-team-reviews.md](docs/red-team-reviews.md).
- [Architecture](#architecture) — how the build, the site and Live fit together.
- [Unattended work](#unattended-work) — the maintainer's agent loop.
- [Milestones](#milestones) — the release rules and the Fixes / Next / Later roadmap; the measured record of V1–V3 is in [docs/measurements.md](docs/measurements.md).
- [Open questions](#open-questions) — decisions not yet made.
- [Decision log](#decision-log) — moved to [docs/decisions/](docs/decisions/).
- [Sources](#sources) — moved to [docs/sources.md](docs/sources.md).

## Principles

Moved verbatim to [docs/principles.md](docs/principles.md), with the six
priorities in order. Read it first: every section below is judged against
them. Update it there when a priority changes.

## Objective

**In short:** open to all of Denver's transit, where it goes, how often it
comes, and where you are. One tap turns it into Live, what is running right
now.

Open the site and see **all of Denver's transit** at a glance: where service
goes, **how often** it comes, and where you are in relation to it. That's
what people expect when they look up a transit map, so it's what opens.

One button, **Live**, turns the same map into right now: what's running and
how often it's coming at this moment, where the trains and buses are, and
what's wrong. The full map is the reference. Live is for the trip you're
taking.

The map's main job is to show how often service runs, not just where it goes.
The full map shows a typical weekday; Live shows the next 90 minutes. They differ a
lot: of the 27 lines that run every 15 minutes at noon on a weekday, 5 still
do at 9pm, and 44 routes have stopped for the night (see "Why"). So Live is
always one tap away, and every frequency the map states says when it
applies.

**The map is the interface.** People come with many questions: what's near
me, which lines run near a place, where a route goes, whether a neighborhood
has good service, or just how the network fits together. We don't know yet
which questions matter most, so the design doesn't pick one and funnel
everyone into it. RTD's app does that, with a few fixed views built on
assumptions about what riders want, and it's the thing this site is meant to
fix. Instead, the map reads well at every zoom, and tapping anything (a
line, a station, a stop, a FlexRide zone, a spot on the map) explains it. We
specialize only after seeing what people actually do.

**What the bus lines say.** Two things. How often a bus comes along a
street, at every zoom, by the line's weight. And which routes run on it,
without a tap, from the zoom where a rider is choosing a bus (Chris,
2026-11-10: the map must show which route is which, at the appropriate zoom
level). The first is drawn at every zoom. The second is drawn from zoom
12: each bus street's routes are named beside the street, without a tap,
and from zoom 14 the street's name may lead that list (see "Bus routes",
"Numbers"). Below 12, a tap says which route a line is. Three earlier ways
of numbering the lines failed and were pulled (see "Bus routes",
"Numbers").

**Name what can be read as named.** A train line carries its letter along
it, so any line on screen can be told from the others; a station is named
where its name can sit beside it; a bus street is named, from zoom 12, by
the list of its routes beside it — tied to that one street, and from zoom
14 that street's name may lead the list. A label goes on the map only where a
reader can tell at a glance what it belongs to. Three earlier ways of numbering
shared streets failed that test and were pulled (see "Bus routes",
"Numbers"); below zoom 12, where no number is drawn, a tap names the route,
not an ambiguous label (see "Map design"). Comparing V2 with other agencies'
maps had found unnamed lines its biggest gap (see "Why"); a week of
screenshots found labels that couldn't be tied to their lines a worse one.

**It looks designed, and it is as accurate as it can be while looking that
way.** The map should look as if a person drew it on purpose: lines that run
together are one even pack, they branch off in clean curves, they end
together, and nothing is ragged or accidental. RTD's data is a survey, exact
to the meter, and a survey drawn as it comes looks like a mistake wherever
tracks sit unevenly side by side or platforms are staggered. A rider judges
the map by how it looks, and a map that looks careless isn't trusted on the
things it gets right. So where the exact geometry and a clean drawing
disagree, the clean drawing wins, within reason: a line may sit some meters
from its track, never on another street, past a station, or anywhere that
would send a rider to the wrong place. Everything a rider acts on (which
lines, which stations, how often, where they go) stays exact and is never
set by hand. The cleaning is a rule in the build that works on any network
wherever a place is one case of a pattern; a visual fix for one named place
is allowed only in the way "Rule 1" sets out. (Chris, 2026-11-06: "we want
this to look intentional
and clean, like it was designed by a person ... the goal of this is to look
designed while also being technically accurate as much as possible.")

**Phones first.** Most people will use this on a phone, in their hand, often
on the move. Print transit maps (the NYC subway poster, say) are references
for clarity, not for interaction: big tap targets, one-thumb reach, detail
that arrives with zoom, and panels that never hide what they describe come
first.

**A sense of place.** You should always be able to tell where you are:
which streets cross, which neighborhood you're in, which way the mountains
are. The basemap's colors stay quiet so the network leads, but its words
(streets, highways, neighborhoods, landmarks) stay clear, and "near me" puts
you on the map.

## Who it is for

**In short:** riders choosing service at a place, riders on the move who need
what is running, and the people who explain the system to others.

**People finding out what transit they can use** at a specific place:
everyday riders (at home, at a new job), new residents, apartment hunters,
occasional riders, visitors. They want the whole network and how often each
line comes. That's the map that opens.

**Riders on the move,** at a stop, on a platform, leaving work. They want to
know what's running, when the next one comes, and whether something's wrong.
Live is for them, one tap from the opening view, and any stop's panel gives
its next departures in either view.

**People who talk about the system.** Advocates, journalists, and elected
officials need a clear picture of where Denver has useful transit and when.
The opening picture is one time, weekday daytime (decided 2026-12-13,
#233); a frequency map at another time of the week ("here's Denver's Sunday
network") is a secondary, opt-in view in the Key (#11, built 2026-12-14),
and every view can be shared as a link. They need no extra features.

## Why: the research behind these choices

Moved verbatim to [docs/research.md](docs/research.md). Links are in [docs/sources.md](docs/sources.md).

## Zero maintenance: RTD's changes flow through automatically

**In short:** derive the network from RTD's data, rebuild and look before
publishing, and never let a bad update break the site.

When RTD edits its map or publishes a new schedule, nobody should have to
touch the code for routine changes: new or retired routes, a new rail line,
recolored lines, moved stops, new Park-n-Rides, a new runboard, or RTD
pointing its map at different services. The build draws them all from RTD's
data as it is. Since 2026-11-24 a person starts that build and looks at the
result before it goes live (Rule 2): a new map from RTD's data is where a
drawing fault first shows, and it is ours to fix before riders see it.

### Rule 1: nothing about the network is hardcoded

The code knows how to draw *kinds* of things, never *specific* things.

- **Sources are discovered, not listed.** The build starts from the one ID
  that defines RTD's official map, the Experience Builder item
  `4a812ebf793646be945b7d58dcfbb794`. It follows that item to its current web
  map, then to the feature layers the web map uses, identifying each layer by
  its role (routes, stations, facilities, stops, FlexRide, boundary) from the
  service's own metadata. If RTD points its map at a new web map or new
  services, the build follows.
- **Rail lines, their letters, and their colors come from the data:** the
  route layer plus GTFS `route_color`. A new line appears with its official
  color and bullet without a code change.
- **Side-by-side rail is computed, not assigned.** The build finds where lines
  share track and works out each line's position in the bundle from the
  geometry. Nothing lists which lines share which corridor.
- **Categories come from attributes.** Bus styling is driven by computed
  frequency and by ArcGIS `TYPE`/`SERVICE` values. An unfamiliar value falls
  back to the plain local-bus style and is reported in the build log; it
  never breaks the map.
- **Prominence follows rules, not lists.** For example, "stations served by
  rail show at low zoom." Never a list of station IDs (RTD's own web map
  hardcodes one; we don't copy that).
- **Frequency is recomputed on every build** from whatever schedule RTD
  currently publishes. Representative dates (a typical weekday, Saturday, and
  Sunday) are chosen from the feed's own calendar, skipping holidays and
  one-off exceptions, so a new runboard needs no configuration. They come
  from the schedule in effect when the map is built, not one the feed carries
  for later. Live is
  worked out in the page from the published schedule and calendar, so the
  time of day, holidays, and service changes need no configuration either.

Tables of current values in this document (layer URLs, rail colors, counts)
are a snapshot for reference only. The code must not depend on them.

**Facts are never set by hand. A visual fix for one named place may be**
(Chris, 2026-11-10; until then every cleanup had to be a general rule, which
meant writing an algorithm for any network to tidy a single station).

- *Facts* are routes, stations, frequencies, colors, names and what stops
  where. They come from RTD's data on every build, as above, with no
  exceptions.
- *A visual fix* moves or reshapes what is drawn at one place, within the
  limits "It looks designed" sets: some meters, never onto another street or
  past a station. It cannot add, remove or rename anything.
- Fixes live in one small file the build reads. Each names its place by
  RTD's own ids and records a fingerprint of the geometry it was written
  for. When RTD changes that place the fingerprint no longer matches, the
  fix is skipped, and the build log says so. A stale fix can never draw, so
  RTD's changes still flow through with nobody involved.
- A general rule is still preferred where one place is a case of a pattern.

The file is `scripts/visual-fixes.json`, read by the sheet build. Each entry
must explain the visual fault and link its issue. A missing RTD id or changed
geometry fingerprint skips and reports it; malformed entries and conflicting
pins stop the build. The first supported entry pins a station name's side by
RTD station id. Its optional inclusive `zooms: { "from": ..., "to": ... }`
range covers every zoom between its ends; without one, the pin lasts the
label's whole life. A station id that more than one source feature carries is
ambiguous and skips like a missing one. `sheets.json` reports live and skipped
entries (`applied: false`: the build resolves pins but draws none of them). Applying
those pins to the zoomable map's lettering plan waits for #234 and #156;
until then the register stays empty and every cleanup is still a rule in the
build.

### Rule 2: we rebuild; Cloudflare only publishes

```
every hour   timer on our machine (refresh/watch.mjs)
               │  ask RTD: has anything changed?
               │  (Experience, web map and layer edit dates; GTFS file hash;
               │   the basemap's tile build)
               │  compare with /data/meta.json on the live site
               ▼
   changed?  ──yes──> one phone alert; nothing is rebuilt

when we choose   npm run build:data on our machine (download, checks, sheets,
                 place names, loading pictures) ─> look at it ─> npm run deploy
                   └─> publish check, then wrangler uploads public/ to
                       Cloudflare Pages (from main: the live site)
```

- RTD changes its schedules three times a year (January, May, and late
  August or September), and republishes a feed or edits its map now and then
  in between. Each new map is built here, its pictures checked, and anything
  the new data draws badly fixed before it is committed. The alert says what
  changed and is sent once per change.
- The data is built here and uploaded, not committed (`public/data/`;
  `public/index.html` is committed).
  `npm run deploy` runs the publish check (`npm run build`,
  `scripts/publish-check.mjs`), which downloads nothing, and uploads
  `public/` to Cloudflare Pages with wrangler; a merge publishes nothing. It
  fails, and the live site stays as it is, when a file is missing or the built
  data was not made by the code going live: each build records a hash of the
  modules that made it (`scripts/lib/fingerprint.mjs`), the data build's in
  `meta.json` and the sheets' in `sheets.json`, and the loading pictures must
  show the current drawing. A change to the sheets or the page's drawing code
  needs only `npm run build:sheets` (redraw from the data on disk, new
  pictures), so a drawing fix doesn't bring in RTD's newer data with it.

- ArcGIS reports change dates directly: the Experience and web map items have
  `modified`, and each feature service has `editingInfo.lastEditDate`.
- RTD's GTFS download sends no `Last-Modified` or `ETag` header, but its bytes
  are identical between downloads. The checker downloads the file (about
  11 MB) and compares its SHA-256 hash with the last build's.
- `meta.json`, published with each build, records the version of every source
  the build used. The checker compares against it; the only state it keeps
  is which change it last alerted on.
- Live vehicle data needs none of this. It is always current.
- Until 2026-11-24 a Cloudflare Worker ran this check and called a Pages
  deploy hook, so Cloudflare rebuilt the whole map from RTD's data on every
  change and on every push (about 12 minutes each). See the decision log.

### Rule 3: a bad update never breaks the site

The build checks the data before it deploys:

- Every source downloaded and parsed.
- Counts are plausible: routes, stops, and stations are within a reasonable
  range of the live site's `meta.json`. A sudden drop to zero means a broken
  download, not a network change.
- At least 95% of ArcGIS routes match a GTFS route.
- Every rail line has a color.
- At least half of the map's stations have trains (see "Station service").

OpenStreetMap's shapes are checked the same way (#69). A station or hall whose
box OSM doesn't answer for (an error or a timeout) keeps the last good build's
shapes, roofs included: the committed data's, or on a checkout without it
the published site's. The count checks compare with the
same last good build. So OSM being down costs nothing, and a build fails when:

- OSM answers with much less than before: the stations' shapes (platforms,
  canopies, buildings, hall roofs) or the bus halls, above or below ground,
  fall by more than 30% or to none.
- OSM is down and there is no last build to fall back on either.

A smaller change, such as one station's platforms redrawn or removed in OSM,
is taken as a change in the place and drawn. The drills are in
`qa/drills/mock-fetch.mjs` (`DRILL=osm-down`, `osm-empty`, `osm-half`,
`osm-down-cold`).

If any check fails, the build fails and writes nothing, so there is nothing to
commit and the live site keeps the last good version. A temporary outage at
RTD means building again later. A failure that lasts means RTD changed
something structural, such as renaming fields or retiring the map.

Cloudflare's deployment-failure notification emails the owner when the
publish check refuses a push.

The footer shows when the map data was last updated ("Map data from RTD,
updated Oct 30"), so a stale map is visible to everyone.

## Non-goals

**In short:** the site is not a trip planner, a fare seller or an account
service. It links out for those jobs.

- **Trip planning (A to B directions).** Google Maps and Transit do this well.
  Link out to them instead: place, stop, and "From here" panels have a
  Directions link that opens transit directions to that spot in Google Maps,
  or Apple Maps on Apple devices.
- **Fares, tickets, accounts.** Link to RTD.
- **Looking official.** This is an independent site. No RTD logo or branding,
  and every page says it is not affiliated with RTD.

## What people can do, in priority order

**In short:** six rider jobs, in order: see the whole network, use Live, tap
anything, look at other times, search, and understand rail and transfers.

### 1. See the whole network

This is the map itself: what opens on a wide screen, and one tap ("Whole
network") from what opens on a phone (see "Opening state"). It shows every
route RTD runs, drawn by how often it comes on a typical weekday, 9am to 3pm:

- Routes every 15 minutes or better are bold and unmistakable.
- Less frequent routes get progressively lighter.
- Rush-hour and few-trip routes are dashed or dotted and faint.
- Rail lines are the strongest element, in their official colors.

Rail lines carry their letter, and stations their name, where it can be read
as theirs (see "Map design"). Bus streets carry no number at this view;
from zoom 12 each carries the list of its routes beside it (see "Bus
routes", "Numbers").
Stations without trains for now are drawn gray (see "Station service").

*Done when:* someone who has never seen the map can point to the frequent
routes near a named place within 10 seconds.

### 2. Live: what's running now

**Modes (#400).** One segmented control at the top, always on screen:
**Network | Live | Go**. Network is the map as it always was and the default
when the page opens. Live is the Live described below, under that name; the map
does not move when it is chosen. **Go** is for catching a bus: it keeps Live's
vehicles and alerts and adds, around the rider:

- each vehicle heading toward them as a compact marker, like the departures
  map Chris gave as the reference: a small filled pill with the route number
  inside and a pointer on the side it is heading. Nothing is written beside a
  marker. Its colour comes from RTD's data (a rail line's own GTFS colour; a
  bus's service tier, in the order the data's frequencies give). The first
  marker, the bus being caught, is larger than the rest. Markers never sit on
  each other, on a neighbour's pointer or on the rider's dot; one with no
  clear place is not drawn, and its route is still in the list;
- (hidden for now, 2026-12-12, #468: the code stays behind one switch, `SHOW_LIST` in go-view.js; the map is padded for the mode switch only, and the rider sits in the clear area below it)
  one list at the bottom, "Coming toward you": a row a route, soonest first,
  four at most, each with the marker's badge, which way it is going
  (Northbound, Eastbound…, from the vehicle's own heading), when ("3 min"
  from RTD's prediction at a stop near them where the feed has one; "est.",
  straight-line distance at a walking-pace bus speed, where it does not) and
  how far. Tapping a row says "this is the one I'm catching": it becomes the
  first row and the large marker. Under the rows, one line: how many more are
  heading this way or the nearest stop, the alerts nearby, and why this is from the
  map centre when it is;
- a quiet map: the network's lines, stop rings, RTD's lettered stops (X, Y, Z, #470) and alert badges are drawn at
  under half strength and Live's small marks for other vehicles are left out,
  so the markers are what the eye lands on. Names keep their full strength.
  Leaving Go puts every value back;
- Go-only collision experiment (#496, Chris 2026-12-13): vehicle icons allow
  overlap and ignore placement, including the route text baked into their images.
  Names no longer give way to vehicles; a bus may cover its own stop name.
  This intentionally relaxes Principle 4 in Go to measure Principle 2's refresh
  cost while preserving every reported position and heading (Principle 1).
  Live and Network retain their existing placement. This is a draft experiment,
  pending the measured before/after decision, not approval to extend it to Live;
- less furniture: the search folds to a round button at the top right, beside
  the mode switch, and opens to the full field when tapped; the zoom steps,
  the theme button and the key step aside until Go is left.

Entering Go is the rider's own action, so it uses the opt-in location of #386
under the same rules: the browser is asked once, only on that tap; location
centres the map on the rider once, and panning is never fought. With location
off or denied, Go works from the map centre ("From here") and says so.
Location that Go turned on goes off again when Go is left, so Network and
Live are as they were; location the rider already had on stays on. The
rider's position stays in the page's memory: not in the address, history,
storage or any request. The relay is asked for predictions at the stops
nearest the map's centre rounded to about a kilometre, the same area the map's
own requests already show. The mode is in the share link
(`#14/39.72/-104.99?mode=go`), never Go's rider position; a link that opens in
Go asks for nothing and works from the map centre. The control and Go's list
are keep-out rectangles like every control (#366): names stay out from under
them. The control fits a 375 px phone with the Live age pill inside
its segment.

Live, as before: one button's worth of behavior, now a segment. Turning it on redraws the same
map for right now:

- **Frequency:** lines are drawn by how often they run over the next 90
  minutes of today's service, in the same tiers.
- **Lines that aren't running now** stay as faint hairlines, so the network
  keeps its shape. Each says when it starts again.
- **Calendar:** holidays and service changes come from the feed's calendar,
  so on Thanksgiving Live shows Thanksgiving service.
- **Vehicles:** every vehicle is on the map at every zoom while Live is on
  (2026-12-09): small heading dots when zoomed out, growing without a jump
  into the usual pins; bus route numbers from zoom 12, train letters from
  9.75. Vehicles jump to each newly reported position — no glide, tween or
  easing between reports, in Live, Go or anywhere (2026-12-12; "Smooth in
  use"). Feed updates still land while the map is panned or zoomed, and
  off-screen vehicles are drawn. A fade
  multiplier on route-line opacity (default 1, no fade) sits on top of the
  Live line drawing; Chris picks its value from review captures. Tapping
  Live never moves the camera. The dots are drawn at their own size (about
  6 px at zoom 9 to 8 px at zoom 12, with a long visible heading tip), not a
  shrunk pin. A bus number sits beside its own pin, on the side that is clear of
  map labels (station, place, street and route names); pins may overlap each
  other, numbers never cover a name, and a pin ringed by labels shows no number.
- **Names win over Live's vehicle bodies (#622):** a body is drawn above
  its drawing's lines and under every label in that drawing (station, place,
  street and route names, line letters and badges), so a capsule never covers
  a name. The vehicle's reported position and heading do not move (Principle 1);
  only the paint order changes.
- **Vehicle-marker v5 (choice pending):** Live and Go use level-text capsules
  with slightly tighter, even side padding. At zoom 10 until bus capsules
  take over at 12, a bus dot has a short attached nose on its reported
  heading; an unknown heading keeps a plain circle. Below 10 the dots stay
  round. The circle's centre, radius and service-colour fill stay fixed.
  Dark bus dots use a thinner, softer rim and no shadow so their field does
  not look busier than light; the fill is not faded. Principles 1 and 2 keep
  facts and visibility ahead of the calmer silhouette (5 and 6). Closed-stop
  Xs and route-alert ! marks are unchanged; #447 tracks their prominence.
- **A train off its track is drawn fainter**, at 45%: one more than 200 m
  from its own line's track, as the map draws it (the routes file, read in
  the page and measured at each update; `public/js/track.js`). That is a
  train laid over in a yard or on a tail track past a line's end, or
  running on another line's track to get there, and drawn at full strength
  in a park it read as an error. Measured 2026-11-07 over twenty minutes of
  RTD's feed (952 positions of 52 trains): trains in service came within
  120 m of their line, 83% within 30 (the 120 is the A between 61st / Pena
  and the airport, where RTD's drawn line runs about 100 m off the real
  track); trains at an end platform within 95 m. Trains in the Union
  Station yard were 226 to 310 m off, so 200 leaves 80 m on each side.
  Trains on tail tracks past an end measured 130 to 380 m: past Wheat
  Ridge / Ward Road and Littleton / Mineral (230 to 380) they are faint,
  past RidgeGate (130 to 196) and Lincoln not. A T running on another line's
  track to or from a yard is faint when it is that far from the T's own
  line. A line the map has no track for is never judged.
- **Alerts:** RTD's service alerts are drawn where they apply.
  - A line with no service, a detour, or major delays gets an alert mark on
    its bullet or tag.
  - A closed stop or station is crossed out.
  - An elevator outage shows on its station.
  - Tapping a mark shows RTD's text.
  - Only alerts in effect now that change service are drawn. The rest are in
    the panels.
  - A line whose alert stops all its service draws as not running, but only
    when RTD's alert names the line itself (not one trip, stop or direction
    of it) and is in effect now. A canceled trip leaves its line drawn
    normally, with its alert mark.
  - An elevator badge needs the alert's headline to be about the elevator; a
    closure that only says to use one stays a closure.
  - Marks go under place and station names, which are never covered. A line's
    mark always draws; its tag (the route) shows where there is room, so the
    whole-metro view shows a warning on each affected line and the letters
    appear as the map zooms in.
  - The alert's link is offered only if it is https. The popup's styling is
    its own: other popups look the same with Live off.
  - "Live alerts aren't loading" shows only when positions are fine and there
    are alerts on the map; late or missing positions come first.

While Live is on, the button reads "Live, just now" with the live mark: the
age of the positions shown, never a clock time. Under 30 seconds old it says
"just now"; after that "1 min ago", "2 min ago", and so on, redrawn every few
seconds as time passes, not only when positions arrive. Past two minutes the
dot stops pulsing and dims, and the age stays on the pill. Before the first
positions arrive it reads just "Live". Tapping it again returns to the full
map.

Below zoom 12 the map says once "Zoom in for route numbers." — every vehicle
is already drawn there, only the numbers wait. It never tells you to zoom in
to see a vehicle. It waits for the zoom to rest for a moment, so a pinch
doesn't make it chatter, and goes after a few seconds. A loading or failure
line takes its place.

If RTD's live feeds fail, Live still shows the schedule for now and says
plainly that positions and alerts aren't loading.

**Live 1 (#324)** adds positions to the continuous map; the 90-minute
frequency drawing, not-running hairlines, alerts and vehicle panels follow
later. Line widths still show the usual schedule. The Live button sits
below search, stays available at every zoom and names the age of the feed's
positions. Old positions stay in place with their age and a persistent plain
warning, rather than silently disappearing. A loading/failure warning replaces
zoom guidance until the feed recovers. The zoom guidance waits 600 ms after
zooming stops and fades after seven seconds; panning does not repeat it.
Arrows jump to each reported position, with no extrapolation and no movement
between reports; reduced motion disables the pulse. Their rim separates vehicles
from the network in both themes; trains carry an upright route letter, and
bus numbers yield to each other when they overlap.
Each visible train keeps its upright letter with its arrow, even where
other labels compete for that space. Bus numbers start at the fractional
camera zoom 14.5, independently of the symbol layout's integer zoom. Turning
Live off forgets its snapshot: turning it on again waits for its own first
positions. A warning keeps the stop-group key clear throughout its appearance
and fade, and the words fade with the bubble. First keyboard activation
keeps focus on Live while its optional code loads.

*Done when:* someone can say within 10 seconds which lines near a named place
are running often right now, and whether any of them has a problem.

### 3. Tap anything and it explains itself

One tap opens a panel for whatever you touched. Panels answer "when's the
next one?" and "is anything wrong?" in either view, Live or not:

- **A stop:** its next departures by route and direction. Each is live where
  RTD has a prediction ("4 min", with the live mark) and scheduled otherwise
  ("9:41 pm"). The panel also gives the stop number and whether the stop is
  accessible.
- **A station:** the next trains on each line and direction, then the buses
  that stop there, then parking (spaces, fees). An unserved station says so
  first.
- **A line**, opened from a stop, a station, search, the Lines list, or its
  tag or bullet on the map:
  - It's highlighted end to end and everything else fades.
  - The panel shows where it goes, how often it runs through the week and
    right now, its first and last trips, alerts, and (in Live) its vehicles.
- **A vehicle** (in Live): its route, where it's headed, how late it is, and
  how full.
- **A FlexRide zone:** what it is, its hours, and a link to RTD to book.
- **Anywhere else, "From here":** every route within about a 10-minute walk.
  - Each row shows the route's bullet, where it goes, how often it runs, its
    next departure, and the walk to its stop.
  - Rows are sorted by how often the route runs at the time the map shows,
    then by walking time.
  - Rail within about a 20-minute walk is included.
  - "Near me" does the same for your location.
  - The browser owns the location prompt and how long an answer lasts (iOS Safari's default is one-time, then a 24-hour grant; the rider can change it in Settings), so the map asks at most on a tap, remembers only the rider's on/off choice, and never calls geolocation on load unless permission already reads "granted" (#386).

Built on today's sheets (2026-11-27, #13): a stop's and a station's card
show the next departures, live where RTD has a prediction and scheduled
otherwise (see "Departures", "Live times on a card"). Alerts in panels and
the vehicle panel followed with Live on the zoomable map (2026-12-14, #13):
a stop's, station's and line's card shows every in-effect alert naming its
stops or routes, while alerts are arriving fresh (see "Alerts on a card"),
a line's card lists its vehicles now, and tapping a vehicle in Live opens
its panel — route, where it is headed and its next stop, how late it is
when a prediction matches its trip, and how full. The words are their own
code (`public/js/panel/alerts.js`, `public/js/panel/vehicle.js`), like the
departures panel's.

*Done when:* someone can answer "when's the next bus I can catch from here?"
in under 20 seconds, and "what's the most frequent bus within a 5-minute walk
of this address?" in under 30.

### 4. Other times of the week

Decided 2026-12-13 (#233, Chris): the map stays a picture of service at one
time, weekday daytime (the build's 9am–3pm measure), as it is now. Most
transit maps work this way: it shows what the system offers, not what is
running this minute, and someone looking late at night may be planning the
next day and want the full map. The key says so ("Weekdays, 9am to 3pm").

Other times (Weekday evening, Saturday, Sunday) are a secondary,
opt-in feature in the Key (#11, built 2026-12-14, after PMTiles #297 landed):
the build measures each street at those times as it measures weekday midday,
and the page switches between the measured classes by the chosen time.

- The reader picks the time; the map never switches to the current time
  on its own. (Live is separate: it shows the next 90 minutes.)
- The map redraws for the time chosen, and the Key says which, under its
  title ("Showing Sunday, 9am to 3pm"), with the hours from the build's
  measured windows.
- The choice is part of the link (`?time=sunday`), so "Denver's Sunday
  network" can be shared.
- Turning on Live replaces the chosen time with now (the chooser sleeps).
  Turning it off returns to the chosen time.
- A day and time you pick remains unbuilt: the three typical times above
  are the Key's choices.

### 5. Find anything

One search box for routes (by number or name), stations, Park-n-Rides, stops
(by name or stop number), landmarks, street intersections, and street
addresses.

Built so far: routes, rail stations, Park-n-Rides and transit centers, bus
stops (on the classic map 2026-11-06; on today's sheets 2026-11-27, #238),
landmarks (2026-12-19, #965) and street intersections (2026-12-19, #966).
Street addresses are not built.

### 6. Understand rail and transfers

Stations are clear and labeled. Where several rail lines share track, they are
drawn side by side, never on top of each other.

### Later

- **Places worth going (V3).** Once you're zoomed in to a neighborhood,
  places you might want to go fade in, from the points-of-interest database
  the project has access to. Which database, and how it's updated and
  licensed, is an open question.

## Data

**In short:** RTD's ArcGIS layers and GTFS supply the network, schedules and
live vehicles; OpenStreetMap supplies the ground and place search.

All data is public. The network, its schedules and its live trains come from
RTD. Two things come from OpenStreetMap:

- **The basemap** (streets, water, parks, place names), as OpenFreeMap's
  vector tiles, served by the site itself ("Basemap"). `npm run build:basemap`
  reads the district's tiles out of OpenFreeMap's weekly planet file (one
  PMTiles file anyone may download, read by range requests rather than tile by
  tile from its tile server), keeps only what the style draws at each zoom,
  and writes them gzipped to `basemap/` (about 34 MB, committed). It runs by
  hand, like the RTD data; every build unpacks it into `public/tiles/ground/`.
- **The shapes of stations**, read by the build from OpenStreetMap's map API
  (`api.openstreetmap.org/api/0.6/map`, a box around each station): rail
  platforms, the canopies over them and station buildings
  (`scripts/lib/structures.mjs`, "Stations"), and the halls of RTD's bus
  stations with their roofs (`scripts/lib/footprints.mjs`, "Terminals").
  Nothing about a station's shape is written down here: a station draws what
  OSM has, and one with nothing in OSM is drawn from RTD's data alone.

Nothing depends on a private key, a private server, or the departures project
on mini. The credit names both sources.

### Map geometry: RTD's own system map

The same ArcGIS feature services that RTD's official Experience Builder map
uses. All are public, return GeoJSON, and allow requests from any site. The
build discovers them from the Experience item on every run (see Rule 1). The
table below shows what that discovery currently finds, as of 2026-11-01 (web
map `941d6614b0cf4ece851cad9960e295e7`).

Base: `https://services5.arcgis.com/1fZoXlzLW6FCIUcE/arcgis/rest/services/`

| Layer | Service / layer | Notes |
|---|---|---|
| Bus and rail routes | `RTD_GIS_Current_Runboard/FeatureServer/4` | 131 routes. `TYPE` is LOC, REG, SKY, CNR or LRT (LRT includes commuter rail). `SERVICE` gives the category. |
| FlexRide zones | `RTD_GIS_Current_Runboard/FeatureServer/7` | 13 polygons |
| Rail stations | `RTD_GIS_Current_Runboard/FeatureServer/1` | 77 stations |
| Facilities | `RTD_GIS_Current_Runboard/FeatureServer/0` | 131: Park-n-Rides, transit centers, stations. Parking spaces (`AUTOS`) and fees. |
| Bus stops | `RTD_GIS_Current_Runboard/FeatureServer/2` | 7,555 stops. `BSID` matches the GTFS `stop_id` for 7,497 of them. |
| RTD boundary | `RTD_GIS_Boundaries/FeatureServer/0` | Use the web map's own filter (currently `BND <> 'IN'`) |
| Landmarks | `RTD_Search_Layers/FeatureServer/1` | 371 landmarks, for search. Found through the Experience's search data source. |

Where RTD's web map applies a filter to a layer, the build reads and applies
that filter instead of copying it into our code.

The stops layer is not complete: a stop the timetable calls at that it leaves
out is added from GTFS, at the feed's position, with the drawn lines that call
there (#1203, `qa/1203-missing-stops/REPORT.md`).

The boundary layer RTD's map shows is a mask: a large rectangle with the
district cut out of it. ArcGIS's GeoJSON output lists that cut-out as a
separate polygon, so the build rebuilds polygon nesting from the geometry
for every polygon layer.

The build step downloads these and saves simplified GeoJSON, so the site
doesn't depend on ArcGIS staying up.

**Rail is drawn from GTFS shapes, not from RTD's map.** RTD's map draws some
rail lines twice on slightly different paths, with tail track past the last
station and connecting spurs, so line ends looked wrong and shared track
couldn't be found. Each rail line is drawn from the shape its trains most
often use in each direction on a typical weekday, simplified to about a
meter. A line with no shapes keeps the map's geometry. Then the build:

- keeps a line's track once: the longest direction whole, the other only
  where it goes somewhere the first doesn't
- drops kinks where a shape doubles back over less than 100 m (at a stop or a
  switch), which offset lines would turn into spikes
- cuts the track at each line's end stations, removing tail track
- moves each station onto its lines' track when it's within 200 m, since
  RTD's station points can sit a platform's width off it

### Frequency and schedules: RTD's GTFS feed

`https://www.rtd-denver.com/files/gtfs/google_transit.zip` (about 11 MB).
RTD updates it with each runboard and sometimes between runboards. The build
records the feed's `feed_version` and file hash in `meta.json`.

One non-RTD feed is drawn beside RTD's: the City of Boulder's HOP, run by
Via Mobility Services, whose GTFS Passio publishes is listed official in
Mobility Database (source 2395) with no stated licence
([docs/hop-source.md](docs/hop-source.md), #353; decision
`docs/decisions/2026-12-14-extra-feeds.md`, #347). `npm run build:data`
downloads it and records it in `meta.json` (`sources.hop`), and draws the
HOP — both directions as one line — through the same pipeline as RTD's
routes, credited to the City of Boulder, operated by Via, in its card, the
Key and the footer: never as RTD's. A general parser
(`scripts/lib/extra-feeds.mjs`) takes one config entry per added feed, so
another agency's routes can be drawn the same way later. The feed's
unstated licence stays an open item with the City/Via.

**How frequency is measured.** For each route and direction, take the typical
(median) gap between departures at one representative place within a time
window; a rail line's place is its busiest stop, a bus route's is described
under "Bus routes are measured by stretch". A tier is set by the less
frequent direction. When trips bunch, the average gap stands in for the
median: if the average is more than 1.5 times the median, the average is
used (`BUNCHED` in `scripts/lib/gtfs.mjs`). The threshold comes from the
November 2026 feed, where genuinely bunched pairs ran at 4 times the median
or more and ordinary timetable drift stayed under 1.4. The average also stands
in when the middle half of the gaps spans more than a quarter of the median
(`SPREAD`, #333): a timetable alternating a short and a long gap has a median
longer than its average, so the median would report the worst gap as the
typical one. JUMP on Sunday (25 and 35 minutes, two buses an hour) read 35,
over the 30-minute tier's edge, where its rider interval is 30. Route 8's Broadway
stretch is the one that changed: "every 7 min" became every 30. The window
follows the time the map shows:

| Time shown | Window |
|---|---|
| Weekday daytime (the full map, the default, decided 2026-12-13, #233) | 9am to 3pm on a representative weekday |
| Saturday, Sunday (secondary, opt-in in the Key, #11) | 9am to 3pm on a representative date |
| Weekday evening (secondary, opt-in in the Key, #11) | 7 to 10pm on a representative weekday |
| Live | the next 90 minutes of today's service |
| A day and time you pick (not built) | the 90 minutes from then, on that date's service |

Times are Denver's, whatever time zone the device is set to. Representative
dates come from the feed's calendar (see Rule 1). Live and a picked time use
the real calendar for that date, exceptions included.

**How this compares with RTD's and DRCOG's measures.** The map's measure is
for riders: how often one line comes at one time of day. It is not RTD's
service standard, and the README says so where RTD's staff will look first.

- RTD's *Transit Service Policies & Standards* (revised July 22, 2016, the
  latest version found, see Sources) sets minimum frequencies by service type
  and time of day, "by corridor (multiple routes sharing a segment)" (Table
  1). Its weekday midday is 9am to 3pm, the same window as ours; its peaks
  are 6 to 9am and 3 to 6pm (our "Rush hours only" test uses 3 to 8pm). Rail
  and BRT: every 15 min weekdays 6am to 6pm, every 30 weekday evenings and
  Saturday, every 60 on Sunday and late at night. Local buses: every 30 at
  peaks; every 30 or 60 at midday, by ridership; every 60 evenings and
  weekends. It defines no "frequent" label. Section 2.3.4 says RTD schedules
  on the clock (every 60, 30, 15, 10, 7.5 or 5 min), so our tier breaks at
  15, 30 and 60 sit on RTD's own scheduled frequencies.
- DRCOG's Metro Vision plan calls a stop high-frequency when it has 96 or
  more departures on a typical weekday (an average of every 15 min across
  the day), counted at the stop.

Where the map differs: it measures each route alone (combined frequency on
shared streets is open, see "Corridors by combined frequency are not
built"), and it shows one window, so all-day standards and the map can
disagree about the same route.

| Tier | In the window | How it's drawn |
|---|---|---|
| Frequent | every 15 min or better | bold, full ink |
| Every 30 | 16–30 min | medium |
| Hourly | 31–60 min | thin, light |
| Infrequent | more than 60 min, or a single trip | thin, light (the same look as hourly) |
| Not running | no departure in the next hour (Live, picked time); no trips in the window (the other typical times, #11) or that day (weekday midday) | hairline, faint, no tag |

Hourly and infrequent stay separate in the data (`tier` keeps both) but share
one look and one row in the key, "Every 31 min or more", because the 30-minute,
hourly and less-than-hourly looks could not be told apart on screen.

In the typical views, a route that runs that day but not in the window is
described by when it does run:

- **Rush hours only:** trips both before 9am and between 3 and 8pm. Drawn
  thin, dashed, and faint.
- **A few trips:** any other part-time pattern. Drawn thin, dotted, and faint.

In Live, the same routes are simply running or not, and their panel says
"Rush hours only".

"Rush hours only" is a promise about *when*, so it is used only when the
route really runs in both rush periods. A route whose only trips are early
in the morning is "A few trips"; calling that rush-hour service would mislead.

Every frequency shown to riders says when it applies. Some examples:

- "Every 10 min now"
- "Every 15 min, weekdays 9 to 3"
- "Not running now, starts 5:12 am"
- "No more trips today"

The route panel also shows weekday peak, evening, Saturday, and Sunday
frequency, plus first and last trips, so one number is never read as all-day
service. The peak rows are RTD's own periods, 6 to 9am and 3 to 6pm, and the
evening row is 7 to 10pm (`WINDOWS` in `scripts/lib/gtfs.mjs`; #22). Each is
measured as midday is (the typical gap, the bunching rule, the less frequent
direction), at the stop with the most departures in that window, since a
route's rush-hour trips may not pass its busiest midday stop; where several
stops tie for busiest, the least frequent of them sets the figure, so the
stated frequency holds at every one (#1210). Rush-hour
service often runs one way only, in to the city in the morning and out in
the afternoon. Where only one direction comes twice or more in a window, the
row gives that direction's frequency and says "one direction"; a window with
one trip says "1 trip", and with none "No trips". These figures are in
`directory.json` only (`wk_am`, `wk_pm`, `wk_eve`, `wk_one`, and the hours
themselves in `windows`), so the drawings do not change. Each route entry also carries
`aliases`: the other codes RTD publishes for that route (its GTFS route names for the family
the map draws as one line, such as 228A for the 228 or FF1 for FF), so search finds the code
a rider's timetable prints and leads to the grouped route (#696).

**Bus routes are measured by stretch, not once per route.** A bus route can
come every 15 minutes in one place and a few times a day in another: the
Flatiron Flyer family was drawn as every 15 minutes all the way to Aurora,
where only a few trips a day run, and routes 83, 225, 228, AB, AT and NB had
the same error. So the build (`scripts/lib/stretches.mjs`):

1. cuts each drawn bus line into 50 m cells
2. matches the cells to GTFS shapes (within 50 m, on a similar bearing).
   A shape can pass a cell twice: a loop, or a tail past the last stop where
   the bus runs back empty along the street it came in on (the airport
   routes do). Each trip pattern takes its closest pass that lies between
   its own first and last stops
3. measures the weekday 9am to 3pm gap in each direction at one
   representative place for each stretch, the middle of the stretch's longest
   run; the worse direction sets the tier
4. merges runs shorter than 600 m (300 m at a free end) into their neighbour

In `routes.geojson` each bus feature is one stretch with its own `tier`,
`wk`, `sa`, `su`, trip counts, and first and last times. It also carries
`route_tier` and `route_wk` for the whole route, and `stretch` (0 is the
longest). A stretch's tier can be `none`: no weekday service there, weekend
only. Today 31 of 108 bus routes are split. `directory.json` keeps one
whole-route entry per route. Rail is not split.

Known limit: the worse direction sets the tier even where it is a couple of
stray trips on a one-way roadway. The AL's last 0.8 km into the airport
carries 16 inbound trips a day, hourly, and 2 outbound, so it is drawn "rush
hours only"; the hourly line beside it reaches the terminal. Ignoring a
direction with under a quarter of the other's trips was tried 2026-11-06 and
not adopted: it also relabelled pieces of the 169L, 225 and FF where neither
reading is clearly better.

**What the build publishes for this.** The build doesn't fix one answer. It
publishes:

- **The weekday daytime tiers** on the route lines themselves, as now, so
  the full map draws with nothing else loaded.
- **Shared-street labels** (`busnames.geojson`, built and tested, not loaded
  by the page since 2026-11-06; see "Bus routes", "Numbers"): where several
  routes share a street (within 35 m, within 25 degrees of bearing), one
  label run naming them, strongest tier first and then in number order, at
  most four, with a "+" for the rest. Fields: `pills`
  (`"0:frequent 15:frequent 9:slow +:more"`: each route's look, the two main
  tiers and one look for every slower tier, so a route's hourly and
  rush-hour stretches share a row), `text_main` (the routes every 30 minutes
  or better, as text), `more` (1 when the row doesn't name every route),
  `routes`, `tier` and `n`. This is naming only: the drawn lines are the
  streets of `streets.geojson` (see "Bus routes").
- **Stops** with `lines`, the drawn map routes that actually stop there
  (families mapped to the drawn code, so FF1 is FF), and `heading`
  ("Northbound", "Southeast-bound", and so on). Stop popups used to list
  routes that pass a stop but do not stop at it, with no direction. A stop
  only trains call at carries `platform`: it is a platform of its station,
  which the station's mark stands for, and is not drawn as a stop (the small
  dot is a bus stop, and these stood on the rail line beside the mark).
- **`meta.json`:** besides source versions and bounds, `window` (`{"from":
  "09:00","to":"15:00"}`, from which the page words "Weekdays, 9am to 3pm"),
  `rail[].ends` (each line's two end names, from what trains there say
  they're going),
  and `counts.busnames`. `tiers` counts the routes with at least one stretch
  in each tier.
- **FlexRide zones** carry `url`, which is null for every zone today: RTD's
  layer and GTFS have no per-zone link. The page falls back to RTD's general
  FlexRide page (a named constant in `public/js/select.js`).
- **A schedule summary:** each route's departure times at its reference stop,
  for each direction and service pattern, plus the calendar with its
  exceptions. It loads in the background after the map draws, so Live
  switches instantly. (The other typical times, #11, are measured in the
  build into the tiles themselves, like weekday midday, so they switch
  with no download at all.) It must stay small: tens of KB
  compressed, measured on every build.
- **Per-route timetables:** compact stop patterns with trip start times and
  offsets, one small file per route. They load when a stop, station, or route
  panel opens, and give scheduled departures where there's no live
  prediction.

The page works out the tiers for any moment from the summary. In Live it
recomputes every minute and fades a line to its new tier when it changes.

### Departures: every stop's timetable, in small files

The build writes every stop's departures from the feed's `stop_times.txt`
to `data/departures/` (`scripts/lib/departures.mjs`; #13): one small file
per group of stops and an index, so a card fetches a few kilobytes, not the
timetable. A trip's last stop is not a departure, nor is a stop where it
only sets down; a stop where trips only end is marked, and its card says
"Trips end here". Each departure belongs to a pattern (the map's route, the
name on the bus, where it is headed, and the service it runs on), and the
index carries the feed's calendar and its exceptions and each rail station's
platforms. The page works out "next" itself for today's real date
(`public/js/panel/departures.js`): the services running today, and
yesterday's that run past midnight, in the timetable's own time zone
whatever the device is set to. So a holiday shows its own timetable, and
nothing is rebuilt each day. Measured on the November 2026 feed: 791,758
departures at 7,468 stops in 128 files, 2.8 MB in all and about 460 KB
compressed, the largest 58 KB; `qa/departures.mjs data` recounts every
stop from RTD's raw file by a second reading.

A card shows the next two departures for each route and destination within
three hours, soonest first, at most six rows, trains first at a station,
as clock times ("9:41pm"): a count of minutes is kept for RTD's live
predictions. It is headed "Next departures, scheduled" and redrawn each
half minute, so a bus that has left drops off. Stops in RTD's stops layer
that its timetable does not carry (64 in November 2026) say "RTD's
timetable lists no trips here".

When the timetable at a stop has ended (#1198), the card says so instead of
reading as a quiet hour: "The schedule may be out of date: this map's
timetable runs through <date>. Check RTD's site for current times." The date
is the latest service end among the card's own lines' services, so another
feed running later (the City of Boulder HOP beside RTD's) does not hide it.
Before 3 a.m. the service day in progress is yesterday's, so its last trips
still show. A date before the feed starts keeps the plain "doesn't cover
today" line.

The panel is its own code and reads nothing of the sheets; the sheets' page
only says which stop or station a card is for (`leaves` and
`showDepartures` in `public/js/sheets/main.js`).

**Live times on a card.** While a stop's or a station's card is open, the
page asks the relay for RTD's predictions for that card's stops, and only
those (`public/js/panel/live.js`; the relay's side is under "Live data").
There is no Live button on the sheets: an open card is what asks.

- A prediction takes the place of its own scheduled departure, matched by
  trip, and reads as minutes ("4 min", "Now") with the live mark, the amber
  dot of "Visual tokens". From an hour away it reads as a clock time, still
  marked. A scheduled time stays a clock time with no mark. So a late bus
  stays on the card past its scheduled time, and one that left early drops
  off.
- A call RTD marks skipped, or a cancelled trip, is left out: its scheduled
  time would be wrong.
- The card always says which kind it shows. With any live time its heading
  is "Next departures, live" and a line under the rows says "Minutes are
  RTD's live predictions. Clock times are scheduled." With none it is "Next
  departures, scheduled".
- Nothing stale is shown as live. Predictions count as live only while the
  relay has answered in the last 50 seconds, RTD's feed could be read, and
  the feed's own time is under two minutes old (`fresh` in `live.js`).
  Otherwise the card is the timetable, and after 20 seconds without live
  times, or at once when the relay says RTD's feed failed, it adds "Live
  times aren't loading. These are scheduled."
- A relay that knows nothing of predictions, or no relay, leaves the
  timetable: the page works with either.

**Alerts on a card (#13, 2026-12-14).** The same card connection carries
RTD's in-effect alerts, in either view: a stop's or station's card asks for
its stops' predictions as above, a line's card asks for alerts alone
(`{"watch": [], "alerts": true}`), and the relay answers with the alerts it
holds (`public/js/panel/live.js`, `alertsFresh`). An alert belongs on a card
only where RTD names it: a stop it lists, or a route it lists (resolved
through the same learned alias table as the map's marks). Nothing stale is
shown: the relay sends alerts only while its own fetch is under twice the
minute cadence old, and the page only while they keep arriving; while only
cards watch, the relay refreshes its stored alerts on that cadence itself
and never fetches vehicles or TripUpdates for them (`live/src/worker.mjs`,
`refreshAlertsOnly`). The card caps the alerts in a scrolling list, in the
departures list's own pattern. A vehicle's lateness on its panel is the
same match the card makes: the vehicle's trip's prediction at its next
stop against the timetable there (`scheduled` beside each live time in
`public/js/panel/departures.js`), said only when matched.

To match by trip the build keeps each departure's trip id beside its time,
in files of their own (`data/departures/trips-N.json`, about 1.7 MB
compressed in all, 13 KB a file) that only a page showing live times reads.
A trip's id is stored as its distance from the smallest id
(`index.tripBase`). The same trip runs every weekday, so a prediction
belongs to the departure of its trip scheduled within 90 minutes of it.
Measured 2026-11-27: RTD's TripUpdate feed held 375 trips, all in the
timetable, at 5,571 stops, with absolute times and no delays, and marked
159 calls skipped.

### Station service: also from GTFS

RTD's station layer lists every station, including ones with no trains right
now. Today ten stations on the downtown loop and Welton Street (16th &
California, 16th & Stout, 18th & California, 18th & Stout, 20th & Welton,
25th & Welton, 27th & Welton, 30th & Downing, Theatre District, Colfax at
Auraria) have no rail trips at all, but RTD's map draws them like every other
station. Service will return to them, so the build must notice both the loss
and the return on its own.

On every build:

1. Find GTFS stops served by rail trips and group platforms by their
   `parent_station`. Each group keeps its child stops and the lines that call
   at each, so the map can mark a station at more than one platform (see
   "Platform groups" under "Stations").
2. Match each group to the nearest station on RTD's map within 300 m.
3. For each map station, check the feed's calendar (with its exceptions):
   - **Served:** trains call there in the next seven days. Its lines are the
     rail routes that call there in that window.
   - **Returning:** no trains this week, but the feed has trains there on a
     later date. The map says "Trains return Nov 23".
   - **No current service:** no trains anywhere in the feed.

When RTD's feed brings trains back downtown, those stations draw as normal
stations on the next build, with no code or data change. The build reports
GTFS rail stops that match no map station, and fails if fewer than half of the
map's stations are served (a broken join, not a network change).

### Trains that aren't a line

RTD's feed can list trips under a line that RTD doesn't advertise. Today it
has five early-morning "D Line" trains a day, all southbound from Englewood
to Mineral, stopping only at C Line stations: trains getting into position
for their first runs. Drawn as a line, they put a D on the map that riders
can't use.

So a rail line whose trips all run in one direction, and which stops only
where another line also stops, is not drawn, listed, or shown at stations.
The build reports it ("not drawn, one-way trains on other lines' track: D").
A line that runs both ways, or serves a station no other line does, is drawn
as usual, so a real D Line returns to the map on its own.

Routes are matched between ArcGIS and GTFS in this order:

1. By route number or ID: ArcGIS `ROUTE` against GTFS `route_short_name` or
   `route_id`. For example, the map's `FREE` is GTFS route ID `FREE`, whose
   short name is `FreeRide`.
2. As a family RTD draws as one line, such as `FF` for FF1 to FF5. Family
   members share the map route's prefix and have exactly the same route name.
   A route RTD's map draws on its own is never another's family member. A
   family's frequency is measured across all its members, as riders on the
   shared trunk experience it, unless the family is drawn as separate lines
   (below).
3. Map routes that share a code with a FlexRide zone (`BMFX` and so on) are
   on-demand service with no timetable. The zone layer draws them, and they
   are left out of the route lines and the match check.

The build reports any map route that still doesn't match, and stops if more
than 5% don't. It reports any GTFS route RTD's map doesn't draw (none today)
without stopping.

**Family members that are lines of their own are drawn apart.** Where two or
more members of a bus family each go more than 500 m from every other
member's way and each run all day (on the typical weekday, in each direction,
never more than 3 hours between departures from 9 to 6), each of them is its
own route: its own line, clipped from RTD's line to where it runs, its own
frequency, lists, pick, card, directory entry and departures. Any other
member stays with the rest of the family as one more line; a family with only
one such member, or none, stays one line. Each separated line keeps the map's
code as `code`, so a search for it finds them all, and RTD's stop lists are
rewritten to the lines whose trips call there (`scripts/lib/forks.mjs`, with
no route named). The build prints each family it separates. A street's list
names each separated line that runs there; only where a list naming all of a
family can't be set does it give their common name, the map's code, once
(`scripts/lib/common-names.mjs`), and a pick or a tap still means both. Line
styles are the same as any bus route's (#306).

**An old name still works.** An address or saved link naming a route the
sheets no longer draw is looked up as a `code` in the directory: where one
drawn route carries it, that route is picked ("BOND" for the Bound); where
several do (a family drawn apart), the map opens at the link's view with a
card that offers each, nothing picked, since picking one for the reader would
be a guess. Search for the code finds them all. Where one of the separated
lines goes by the code itself, the code is that line.

**Routes go by their timetable names.** ArcGIS `ROUTE` is RTD's own code
for a route, and it is not always the name riders know: the map layer's
`BOND` is the Bound, `FMR` the MetroRide, `FREE` the FreeRide, `LD` the LD1.
Everything a rider reads (map labels, panels, the Lines list, stops,
stations, search results) shows the name on the bus and the timetable, by
this rule in the build (`riderNames`), with no list of routes:

- A map route that matches exactly one GTFS route takes that route's
  `route_short_name`.
- A family drawn as one line keeps the map's code, which is the part its
  members' names share (FF for FF1 to FF5).
- A route keeps the map's code if the timetable name has a space (routes are
  listed with spaces between them) or another route already goes by it.

The map's code is kept only as `code` in the route's directory entry, so a
search for "BOND" or "FMR" still finds the route. RTD's stop layer lists
routes by the map's codes; the build translates those too. The build reports
each change ("shown by their timetable name: BOND as Bound, ...") and
`meta.json` lists them under `renamed`. Checked 2026-11-06: four routes
change, and the other 113 already had the same code in both sources.

### Live data: RTD's GTFS-realtime feeds

`https://open-data.rtd-denver.com/files/gtfs-rt/rtd/VehiclePosition.pb`, plus
`TripUpdate.pb` and `Alerts.pb` in the same folder. Keyless and updated about
every 30 seconds. VehiclePosition is about 32 KB and covers about 380 vehicles
with route, trip, position, heading, and occupancy. TripUpdate is about 340 KB.

These feeds don't allow cross-site requests (no CORS headers, and the
browser's preflight check gets a 403), so the page can't read them itself. The
site relays them, and the relay pushes rather than being polled: one
Cloudflare Durable Object (`live/`, class `LiveRoom`) fetches the feeds
all day and night and sends each change to every open page over a
WebSocket (`/live/stream`, a Pages Function that hands the socket to the
object; same-origin only). The object polls RTD for vehicles every 10 seconds
(see "Vehicle positions: GraphQL first" below), sends the cards' predictions on the
same 10-second beat (the TripUpdate feed itself is read at most once every 15), asks for
alerts once a minute, stores the latest decoded state, and keeps polling when
the last page leaves, at the `POLL_IDLE_SECONDS` setting (30 in production, set
in `live/wrangler.toml`; 0 turns it off, and then polling stops when the last page
leaves, as it did before 2026-12-29). RTD sees a fixed, small number of requests
a minute from the whole site, whoever is watching, and the stored state is never
more than one idle interval old, so a page opened after any quiet spell is not
drawn on old positions. A page that connects
gets the current state at once; one that sees nothing new gets a small tick
so it knows the relay is alive. The object decodes the protobuf
(`live/src/gtfsrt.mjs`, a hand-written reader of the few fields used, no
dependencies) and sends compact JSON, so the page has no decoder to load.

**Optional fleet acknowledgements (schema 2).** Each new viewer socket
starts with a full snapshot as before. Only report a revision applied on
that socket. A saved fleet, an HTTP response or a previous connection
cannot establish its baseline. No URL or gateway changes are needed.

- Send `{"type":"ack","v":2,"seq":420}` after applying a complete snapshot or
  update, including removals. The first matching ack opts that socket in.
  An ack has no reply unless a newer poll was held back. Late or future
  numbers are ignored. Ticks require no ack and never refresh a vehicle fix.
- On foreground return with the same socket, or after missing a change,
  send `{"type":"sync","v":2,"seq":420}` with the last fully applied revision.
  The relay replies with a tick if the number matches both the socket and
  the stored fleet. Otherwise it sends the latest snapshot on that socket.
  Send `"seq":null` to force a snapshot if local state was lost or damaged.
  A sync also opts in. Acknowledge the replacement after applying it.
- Wait for the repair before applying more deltas. Sync requests during a
  repair or within two seconds of a previous sync are ignored. Reconnect for
  the normal first snapshot if a repair never arrives, including on an older
  relay. Report only on viewer sockets, in text frames of at most 128 characters.
- The relay holds further changes for an outstanding revision. A late ack
  after a held change gets the newest snapshot immediately. On the first
  poll at least 15 seconds after an unacknowledged update, the relay sends
  a replacement snapshot. If that replacement remains unacknowledged for
  another 15 seconds it closes the socket on a poll. Regular periodic
  snapshots follow the same rules as updates.

Viewers that send neither report keep the original push behavior. Card
watches, trip replies and HTTP snapshots are unchanged. See
[the recovery decision](docs/decisions/2026-12-29-live-applied-revision.md).

This replaced the first plan, a pull relay (a Pages Function per request with
a 10-second edge cache). That costs a Pages Function invocation for every
poll by every viewer, about 240 an hour per person with Live on, against a
free allowance of 100,000 a day. A push relay costs about one request per
page per visit plus a fixed four a minute, however many people are watching;
the nextride departures board uses the same shape of relay.

RTD's realtime feeds name some routes differently from its GTFS: its trains
report as 101E, 103W, 107R and so on where GTFS says E, W and R, and some
bus variants (83L, FF1, AB3) report under names GTFS folds into one route.
The build reads the vehicle and trip-update feeds and learns the table from
the trips both feeds name (`scripts/lib/realtime.mjs`), writing it to
`meta.json` as `live.routes`; nothing is listed by hand, and a feed that's
down at build time teaches nothing that day without failing the build. The
page puts a vehicle on its route by that table, and for an id the build never
saw, tries the pattern the table shows (the leading number removed) if that
names a route on the map; otherwise the vehicle isn't drawn.

**Vehicle positions: GraphQL first, public feed as the fallback** (decided
2026-12-09). When the Worker has the secret `RTD_GRAPHQL_API_KEY`, it reads
vehicles from RTD's GraphQL `vehiclesInBounds` (`live/src/graphql.mjs`) every
10 seconds (`VEHICLE_POLL_MS`), in seven tiles that cover the district. Those
positions are about three times fresher than the public feed (each vehicle
reports every 10-15 seconds against about 30) and carry headsign, direction and
occupancy; the relay passes on the same columns as before. The key is the one
RTD's NextRide app uses, not a public API, and can be rotated without notice;
browsers are refused by it, so only the relay calls it. It lives only in
Cloudflare's secrets, never in the repo, a fixture or a log. Rules:
- **One source per cycle.** If there is no key, or any tile errors, times out
  (10 seconds) or comes back `truncated` (a query silently stops at 500
  vehicles), the whole cycle uses `VehiclePosition.pb` instead; the two are
  never mixed. With no key the relay behaves exactly as it did before.
- Each cycle logs one line: `live vehicles: source=graphql count=N`, or
  `live vehicles: source=public reason=no-key` or
  `reason=graphql-failed detail=<what> (tile <name>)`. A truncated tile's name
  says where the grid needs splitting.
- Only vehicles with a trip are drawn (GraphQL also returns parked and garage
  vehicles, about 713 against about 380). A `2070` timestamp means "no fix time":
  the vehicle is kept, dated to the snapshot, and listed in the snapshot's
  `uncertain` ids. GraphQL's `routeId` is the route's short name, which differs
  from GTFS for a few routes (BOUND where GTFS says "Bound", route id BOND), so the
  build adds each GTFS route's short name and the last part of its NextRide
  `route_url` (upper-cased) to `meta.live.routes` (`routeNames` in
  `scripts/lib/realtime.mjs`; derived, never listed by hand). The page logs each
  realtime route name it can't place once per page load, and the relay logs each
  GraphQL route name it sees once per object start (names only). `*LX` routes are
  unpublished tripper buses with no headsign and are not on the map.
- **Back-off.** After a 401/403 or a bad reply (a rotated key), GraphQL is skipped
  for 5 minutes, doubling to 30 while it keeps failing, and the public feed serves
  meanwhile (log: `reason=backoff`). The first 401/403 aborts the other tiles'
  requests. This is the vehicles' back-off: a bad reply to a trip request holds
  only that trip (Trip stops, below). The back-off is kept in storage when it is
  set or cleared (`graphql-backoff`: when it ends, the current wait, the detail) and
  read back when the object starts, so an object dropped from memory between idle
  polls does not forget it. A stored value that does not read as a back-off, or ends
  more than 30 minutes ahead, is ignored, and a fresh object then tries GraphQL once straight away.
- **Batch timing** (`BATCH_PROBE`, decided 2026-12-30, `live/src/batch.mjs`). RTD's GraphQL republishes about 90% of
  the fleet at once every 10.1 to 11.2 s, on a clock of its own. With a page open and GraphQL serving, the relay waits
  until just before the next batch is due, asks one small tile (id, label, timestamp) about once a second until most of
  its vehicles carry new times, then fetches everything and pushes. 14 s after the last batch it fetches anyway; two
  failed probes in a row, a tile with fewer than 8 vehicles, or three odd cycles in a row (cap hit, failures) put the
  relay on the fixed 10 s cadence (for a minute, or 5 minutes for the odd ones). Idle polling, first frames, the
  back-off, the alert and the message format are unchanged. `BATCH_PROBE = "0"` restores the fixed cadence exactly.
  Decision: docs/decisions/2026-12-30-relay-batch-timing.md.
- **Positions first** (decided 2026-12-30, `live/src/stop-feeds.mjs`). A GraphQL vehicle's next stop comes from
  VehiclePosition.pb and its stop sequence from TripUpdate.pb, which used to be downloaded one after the other after
  GraphQL answered (median 0.46 s, over 1.5 s in 3 of 10 tries, from mini). The two downloads now start at the beginning
  of the cycle, before any batch wait, and run at the same time. When GraphQL has answered, each file is used if it has
  arrived; if not, the copy from an earlier cycle is used while it is under 45 s old, cut down to the vehicles still on
  the same trip of the same route (a file downloaded for this cycle loses only the rows of vehicles GraphQL has on a
  different trip id, since it can be older than GraphQL's reply); only with neither (an object's first cycle) does the cycle wait, so a first frame still
  has next stops. A file that fails or hangs delays nothing, drops nothing and is not a GraphQL failure; the other file
  still counts. The TripUpdate download is the shared one the delays use (read at most every 15 s), so it is downloaded less
  often than before; the rtdnerd backup, when it is on, uses the same rule for its stop sequences. The names GraphQL gives
  routes and directions (below) are learned from the whole VehiclePosition file the cycle used, this cycle's or the held copy,
  before any row is cut, so a cut never costs a name; a failure in learning them changes nothing else. A cycle the public
  feed serves is filled in with those names whether its file was downloaded for the cycle or reused. Rows are compared by id,
  which since the train ids is the same string in both feeds. A batch wait lasts a second to several seconds and RTD can
  publish a newer VehiclePosition.pb during it, so (measured 2026-12-30 on the live relay over 20 minutes: 11 of 113 updates
  carried the previous file) a cycle that waited downloads VehiclePosition.pb a second time after the wait, beside GraphQL's
  full fetch, and uses the newest copy of the cycle that has finished: the second if it is in, else the first, else the
  rules above. It never waits for the second when the first is in, so positions go out no later than before. The second
  download is skipped when the first began under 300 ms ago, is still running, when no wait ran, or when GraphQL was not
  expected to serve; TripUpdate.pb is downloaded once per cycle; the public fallback takes the cycle's newest download.
  Decision: docs/decisions/2026-12-30-relay-positions-first.md.
- **Train row ids** (decided 2026-12-30). A row's id is the fleet number, except for a train (a vehicle whose id is its label behind
  a service date and route): `21~0k3ax`, the number, a `~` and five characters of a hash of RTD's vehicle id, identical from
  GraphQL, rtdnerd.com and the public feed, so trains that share a number across lines (A, B, N; G, R) each keep a row. A page shows
  the part before the `~` (`plainNumber`, public/js/realtime.js). Decision: docs/decisions/2026-12-30-relay-train-ids.md.
- **GraphQL's names in a fallback cycle** (decided 2026-12-30, `live/src/names.mjs`). The public feed calls the E Line
  `101E`, gives a direction as 0 or 1 and has no headsign. Every cycle GraphQL serves also reads the public feed (for the
  next stops), so the relay learns from the trips in both what GraphQL calls each public route and each route's two
  directions, and keeps that in storage (`graphql-names`, written only when it changes). A cycle the public feed serves is
  filled in from it: the route name, the direction name, and for a trip that was in the cycle before, its headsign.
  Nothing is listed by hand, and a name that was never learned, or on which trips disagree, stays as the feed gave it.
  Ids, positions, times and stops are the public feed's. Decision: docs/decisions/2026-12-30-relay-names-in-fallback.md.
- **rtdnerd.com as a backup is built and off** (`RTDNERD_BACKUP = "0"`, `live/src/nerd.mjs`). Its copy comes from the same
  GraphQL, so when RTD's is down it goes stale with ours; it could only help when the relay alone is refused. Turned on,
  the relay tries it before the public feed when GraphQL fails or is backed off, at most once per 10 s, never while GraphQL
  works, and only if its own `as_of` is under 25 s old. The cycle still counts as a fallback cycle for the Pushover alert.
  Decisions: docs/decisions/2026-12-30-relay-rtdnerd-backup.md and, for turning it off, the one above.
- The snapshot's `at` is never more than 60 seconds ahead of the relay's clock,
  so one vehicle with a bogus future time can't date the whole snapshot. The
  `uncertain` list is sent but nothing in the page reads it yet.
- **Polling with nobody connected** (`POLL_IDLE_SECONDS`, decided 2026-12-29).
  Polling no longer stops when the last page leaves: with nobody connected the
  object runs the same vehicle cycle every `POLL_IDLE_SECONDS` (30 in
  production, never faster than the 10 seconds a connected page gets), and
  every cycle sets the next alarm even when it fails, so RTD or GraphQL being
  down, or an exception, does not end the polling; a page's connect also
  restarts it. With a page connected the pace is 10 seconds as before (a card
  alone: 15). Cost: the object is awake for part of every cycle all day, which
  needs a paid Workers plan; the setting is the knob. The object is dropped from
  memory between idle polls, so after each cycle that worked out route guesses and
  delays it stores them (`derived`, one value), and a first frame on an object
  that has just started reads them back instead of waiting for route inference.
  A new socket is sent the stored state at once when it is no older than one idle
  interval plus 15 seconds (one slow or missed cycle), and a poll starts right away so
  the fresh update follows in a second or two; an older state keeps the wait
  for a poll (up to 2.5 seconds), and `GET /snapshot` follows the same rule.
  A cycle with nobody connected records nothing for the backup-feed alert below.
  TripUpdate and Alerts are unchanged.
- **Backup-feed alerts** (`live/src/alerts.mjs`, decided 2026-12-09). The relay
  keeps the last 30 vehicle cycles' sources in Durable Object storage and
  pushes Chris a Pushover when at least 24 of the last 30 fell back to the
  public feed (whatever the reason; one bad request never alerts), then
  nothing more while it stays bad. After 30 GraphQL cycles in a row it sends
  one recovery push and resets, so a later outage alerts again. A polling gap
  over 10 minutes clears the window. Sends are time-boxed at 5 seconds, run
  after the cycle has published, retry at most once a minute after a failure,
  and never log the Pushover token, user key or request body. Without
  `PUSHOVER_APP_TOKEN`/`PUSHOVER_USER_KEY` alerting is off (logged once per
  object start) and the relay behaves as before. Only cycles with a page open
  (or a snapshot request) are recorded and checked: the polling that runs with
  nobody connected is never entered in the window and never sends a push, so
  RTD's overnight maintenance cannot wake Chris. (A cycle after a snapshot
  request counts as watched, as it always did.)
  A back-off cycle (above) counts as a fallback cycle, carrying the failure that
  started it. The state is written at most once per cycle, and only when the
  push bookkeeping or the count of fallback cycles changed or five minutes have
  passed, so a steady run costs about 300 writes a day, not 8,640. A pending
  alert still unsent when GraphQL has been back for 30 cycles is dropped, so it
  can't arrive after recovery. A failure in alert bookkeeping is logged and
  never fails the cycle. Known behaviour: an outage that lasts through a polling
  gap over 10 minutes (nobody has Live open) clears the window and the "already
  alerted" flag, so it can alert again when polling resumes.

- **Trip stops** (`live/src/trip.mjs`, decided 2026-12-20). Over the page's
  Live WebSocket (any socket, viewer or card) the page sends
  `{"type":"trip","tripId":"<id>"}`; the relay answers on that socket only with
  `{"type":"trip","tripId":"<id>","stops":[{"stopId","stopName","stopSequence","status","predictedArrival","predictedDeparture","scheduledArrival","scheduledDeparture","lat","lng"}],"at":<ms>}`,
  or `{"type":"trip","tripId","error":"<short reason>"}` (`unavailable`,
  `timeout`, `too many requests`). Stops come from RTD's GraphQL `tripTimes`
  (same key, header and 10-second timeout as the vehicles; the key never reaches
  a log or a message). `status` is RTD's `tripStopStatus`; times are epoch
  milliseconds as RTD sends them, or null; an unknown trip is `stops: []`.
  If RTD's schema refuses the departure fields the query is retried without them
  (departures null). A failure that is neither the key's (401/403) nor a timeout
  is retried once, 250 ms later, inside the same request (decided 2026-12-20,
  #1047). A 401/403 starts the vehicles' key back-off for every trip at once
  (5 minutes, doubling to 30). A bad reply that survives the retry holds only
  that trip for 60 seconds (a repeat tap gets `unavailable` without a call to
  RTD; the memory is size-capped like the cache); three different trips in a
  row ending in a bad reply, with no success between, start a short wait for
  every trip, 30 seconds doubling to 5 minutes, and any success resets the
  count and the wait. A call's outcome counts once however many sockets waited
  on it. Every refusal is logged with its reason (`no-key`, `backoff wait=Ns`,
  `held wait=Ns trip=ID`, or the failure detail), so an `unavailable` reply is
  never silent; a bad reply's line also names its kind (`not json`, `graphql
  errors`, `no data`, `times not a list`) and the trip id, and a GraphQL error's
  code or type only when it is a short identifier (never RTD's message or
  anything that could carry the key). One shared cache per trip for 15 seconds
  (`at` is when RTD was asked), at most 200 trips, and one in-flight call per
  trip however many sockets ask, retry included. Each socket may ask for a trip
  once every 2 seconds. A GraphQL vehicle row also carries its headsign as
  element 12 (after `VEHICLE_COLUMNS`; the page ignores it).
- **Vehicle row fields (live/src/graphql.mjs).** Elements 0-11 are
  `VEHICLE_COLUMNS` (id, route, trip, direction, lon, lat, bearing, at,
  occupancy, stop, status, stop_sequence); 12 is the headsign or null; 13 is
  GraphQL's `directionName` (as RTD sends it, such as "North" or "Inbound")
  or null. Element 3, GTFS-RT's numeric direction, stays null from GraphQL.
  Occupancy (element 8) is GTFS-RT's number 0-8, mapped from RTD GraphQL's
  names in order: Quiet, MildlyFull, ModeratelyFull, VeryFull, Crowded, Full,
  NotAcceptingPassengers, NoDataAvailable, NotBoardable (the names are in
  rtd-departures `src/lib.mjs`, checked there against RTD's schema; the
  GTFS-RT spec's names such as ManySeatsAvailable are still accepted but RTD
  does not send them). An unknown or missing name is null.
- **No-trip vehicles, only on request.** GraphQL also reports vehicles with
  no trip (deadheading, between runs, parked). A socket opened with
  `?all=1` (`/live/stream?all=1`, passed through by `functions/live/stream.js`)
  is sent them in the same `vehicles.list`, as rows with element 2 (trip)
  null; element 1 (route) is RTD's value or null. The relay knows no garages,
  so none are left out: the page filters. Every other socket, including this
  map's, is sent only trip vehicles, byte for byte as before: the no-trip
  rows are kept apart from the stored state (`live/src/worker.mjs`,
  `NOTRIP_KEY`) and added per socket. Delta messages to an `all` socket carry
  elements 12 and 13 too, and a route or trip that became null is sent as an
  empty string; other sockets' deltas still carry only the twelve columns.
- **Inferred routes, only on request (`?all=1`).** RTD sometimes sends a bus
  with no trip, or with a Loop Extra route (`MLX`, `CCLX`, ...) that appears
  in no feed. The relay guesses the route such a bus is running, with the
  rules and thresholds of Next Ride's server (rtd-departures
  `src/trip-inference.mjs`), ported to `live/src/inference.mjs`. A row gets
  three more elements, only on `all` sockets (rows with no guess are
  unchanged, and elements 1 and 2 are never altered):
  - 14, `inferredRouteId`: the route id the vehicle feeds and the page's
    colours use ("C", not GTFS's "101C"; derived from `routes.txt` at build
    time, not listed);
  - 15, `inferredHeadsign`: the matched trip's headsign or null;
  - 16, evidence: `{ source, confidence, tripId, ... }`. `source` is
    `gtfs-rt-tripupdate` (RTD's TripUpdate feed names this fleet number on a
    trip running now; `fleet`, `startsInMin`; confidence high), `gtfs-block`
    (the bus's last real trip, within the hour, is followed by a trip of the
    same block that is running or about to start and the bus is at it;
    `startsInMin`, `previousRouteId`; medium) or `movement` (the last 15
    minutes of positions follow a static shape on a running trip that has no
    bus: `followedKm`, `deviationMin`, `tripHasNoVehicle`; medium, or low when
    other routes also fit). `retained: true` marks a guess kept by hysteresis.
  Candidates are rows with no trip or no route, and Loop Extra rows: a route
  not in the GTFS the index was built from, a trip not in it, an empty
  headsign and direction "Unknown". A page shows the guess marked as one
  (Next Ride: badge "101E?" style, dashed outline, "Likely Route X to Y").
  A bus is left unguessed when it is parked, its fix is old, the TripUpdate
  read is over 5 minutes old, its shape fits no running trip, the trip
  already has a bus, or several routes fit about equally.

  How it runs: after each cycle's message is sent and the next alarm set,
  and only while an `all` socket is connected, `live/src/infer-run.mjs`
  feeds the cycle's rows to the matcher (the TripUpdate feed is read at most
  every 30 s, with a 3 s timeout) under a 4 s cap, so it never delays the
  vehicle cycle. Its answer is attached to the next cycle's rows, one cycle
  (10 s) behind. Position history, last-trip memory and hysteresis live in
  object memory. The object is dropped from memory soon after the last page
  leaves, and at every deploy, so the first two are also stored: once a minute
  while pages are open and once more when the last one leaves. A new object
  reads them before its first pass, and they age by the same rules (15 minutes
  of positions, one hour for a last trip). Guesses are not stored: a bus that
  was out of sight for more than two minutes has to be seen on a trip's street
  again before what it did earlier counts. The index
  (`live/src/trip-inference.json`, about 9.4 MB, 1.5 MB gzipped, git-ignored)
  is built from the GTFS `build:data` already downloads, or alone with
  `node scripts/trip-inference-index.mjs` (`npm run deploy:live` does that and deploys the relay); it holds shapes (3 m simplified),
  per-trip timing profiles, block ids, calendars and the published route
  names. It is bundled into the relay and loaded once, on first use, and
  prepared once per isolate: the bundled module outlives a Durable Object, so
  each object the isolate starts shares the one prepared index and route
  table, and the raw arrays are dropped once it is prepared (128 MB). History,
  last trips and matcher state stay per object, and each object checks the
  feed's last day on its own. Rebuild it and redeploy the relay (`npx wrangler deploy --config
  live/wrangler.toml`) when RTD publishes a new schedule; past its last
  service date inference turns itself off. The relay has no garage list, so
  a parked bus is excluded only by the not-moving rule.

### Live data: the TripUpdate feed for other apps (`GET /gtfs-rt/TripUpdate.pb`)

Decided 2026-12-31 (Chris: "Transitous should use the relay for live times"). The relay serves RTD's trip updates as a
standard GTFS-realtime file, so a trip planner that reads RTD's feed (Transitous, which runs MOTIS) can read Denver's live
times from a stable address of ours instead of RTD's own, which now redirects twice (308 then 307) where that planner's
proxy follows one. The live map's Pages site passes it through at `/live/gtfs-rt/TripUpdate.pb`
(`functions/live/gtfs-rt/TripUpdate.pb.js` in the live map's repository); the Live room answers
`/gtfs-rt/TripUpdate.pb` itself (`live/src/trip-feed.mjs`).

- **What it contains: RTD's own file, byte for byte.** The relay already downloads `TripUpdate.pb` for its cycles (delays,
  stop sequences, route inference, cards) and keeps the newest download that decodes whole, with its bytes. The feed is
  those bytes. The relay holds no predicted times of its own for the rest of the network (a trip's stop times from GraphQL
  are asked for only when someone taps a vehicle), so a file built from its state would lose most trips (678 trips and
  19,552 stop times in RTD's file at the check; the relay's state has about 380 vehicles with a trip, each with one next stop), and
  re-encoding the decoded copy could drop a field its reader does not use. So nothing is added, dropped or recomputed:
  delays, canceled trips, skipped stops, added trips, `NO_DATA` stops and trips with no live data come out exactly as RTD
  wrote them, and a trip is never marked on time or canceled for want of data. `trip_id`, `stop_id`, `stop_sequence`,
  `start_date` and `start_time` are RTD's own, which is what a planner must match to RTD's own schedule. Decision and
  measurements: `docs/decisions/2026-12-31-relay-gtfs-rt.md`.
- **Time.** The data's time is the file's header timestamp. `Last-Modified` is that time and the `ETag` is
  `"<timestamp>-<length>"`, so both change only when RTD's file does; `If-None-Match` and `If-Modified-Since` get a 304.
  A copy whose header timestamp is more than five minutes old (the limit the delays use) is a 503 with `Retry-After`,
  and so is an empty relay; the old bytes are never given a newer time. `Cache-Control: public, max-age=15`.
- **Cost to RTD and to the map: none added.** Serving never downloads from RTD, never starts a poll and never waits for
  one. The copy is kept in memory and in storage (one write per new file, `allowUnconfirmed` so no pushed message waits for it),
  because the object is dropped from memory between idle polls. If nobody is connected and `POLL_IDLE_SECONDS` is 0
  the relay stops reading RTD, the copy ages, and the feed turns to 503 after five minutes. The Pages Function keeps the answer at the edge for 15 s.
- **Not covered.** Vehicle positions and alerts are not republished; the feed is TripUpdate only. Nothing here changes what
  the map sends or draws.

### Live data: the relay is the source of truth (`?all=1`)

Chris decided 2026-12-20: what is happening on the network is worked out on the
relay side; a page only draws. This applies to the rows and messages sent to a
socket opened with `?all=1` (Next Ride's map). Every other socket, including the
map's own, is sent exactly what it was before: fourteen-column rows, no route
table. New data is only ever extra columns after the existing ones, which a page
that does not know them ignores.

**Row columns.** Every vehicle row on an `?all=1` socket is 23 wide
(`ALL_COLUMNS` in `live/src/infer-run.mjs` is the list the tests read):

| # | column | meaning |
|---|---|---|
| 0-11 | id, route, trip, direction, lon, lat, bearing, at, occupancy, stop, status, stopSequence | as in the map's decoder. Route and trip are RTD's, except on a *known* row (below). |
| 12 | headsign | GraphQL's; on a known row with none, the known trip's headsign |
| 13 | directionName | GraphQL's ("North", "Unknown"...) |
| 14 | inferredRouteId | the route a no-trip bus is *guessed* to be running (the page marks it as a guess), else null |
| 15 | inferredHeadsign | |
| 16 | evidence | `{source, confidence, tripId, ...}` for the guess, else null |
| 17 | tripSource | null = the trip (or absence of one) is as RTD's vehicle feed gave it; `"vehicle-position"` or `"trip-update"` = the row had no trip and the named feed says which running trip this fleet number has. The row's route and trip (columns 1, 2) are then that trip's, and it is **known, not inferred**: no "?" |
| 18 | atGarage | true when the bus is at a facility (below) |
| 19 | garageName | `"Platte"` for the Platte yard (the page draws one count), else null |
| 20 | freeRideTarget | `"union"` or `"civic"`: the end a FreeRide is heading for. For a FREE vehicle RTD gave the route for, and for a bus with no route that is *guessed* to be a FreeRide (column 14 is `FREE`) once the relay is fairly sure; else null |
| 21 | delaySec | seconds late (negative: early) for the bus's own trip, else null |
| 22 | positionUncertain | true when the position carries no real fix time (the row is dated to the snapshot) |

**Known trips (column 17).** For a GraphQL row with no trip, the relay looks its
fleet number (the GraphQL label) up in VehiclePosition (`vehicle.label`), then in
TripUpdate (`vehicle.label`). A label of `""` or `"0"` names no bus, and
`vehicle.id` is never used on its own. The trip is taken only if the schedule
index says it is running now and no other row already holds it (a trip never goes
to two buses). Measured 2026-12-21: 1-6 of about 68 no-trip rows have one per
snapshot. Rows neither feed names keep going through inference (columns 14-16:
block continuation, then movement matching; `live/src/inference.mjs`).

**Inference is always current.** It runs on every vehicle cycle while any socket
is open (not only `?all=1` sockets), after that cycle has been sent and the next
alarm set, so it can never hold a cycle up (4 s cap; a pass that outlives the cap
keeps running and its answer is kept). Its latest answer lives in the object and
is in the very first snapshot a new `?all=1` socket gets; the object works it out
before that snapshot when it has none yet (3 s cap).

**Garages (18, 19).** `live/src/facilities.json` holds RTD's facility footprints
and the four contract-operator yards (OpenStreetMap, verified against real vehicle
positions; ported from rtd-departures `RTD_FACILITIES`, which says how each was
found; Longmont and Englewood, whose lots OpenStreetMap does not draw, are boxes
around where buses stand parked). They are the one RTD fact here that no feed or GTFS carries, so they are
data, not code. A bus inside a footprint (20 m edge buffer, 100 m at Platte) is
flagged. Platte takes every bus inside it (RTD leaves route ids on buses staged
there). Any other facility takes only a bus that looks out of service: no route,
or direction `"Unknown"`. A deadheading bus away from a yard is never flagged and
stays on the map; there is no density rule.

**FreeRide target (20).** From the headsign when it names Union or Civic, else
from the bus's last six positions (kept in the object, five minutes after it
leaves): the end it moved at least 25 m closer to, by at least 10 m more than the
other. Kept while the bus sits.

A bus RTD sends with no route can be guessed to be a FreeRide (columns 14-16), but
the guessed trip's headsign alone is not trusted: a bus that has finished that trip
and sits at a terminal can only leave toward the other end. For such a row column 20
is filled only when the relay is fairly sure, in this order, and is null when none holds:

1. *Recent real movement.* The rule above, measured against the guessed trip's own
   two terminals (the first and last points of its shape in the schedule index, so
   no stop is named in code), over the positions since the bus last paused for a
   minute, and only while its position is still changing (changed within the last
   minute). Movement beats the guess.
2. *At a terminal* (within 90 m of a terminal point: RTD's terminal stops lie up to
   52 m from it, and the nearest ordinary stop on the street is 125 m from the Civic
   end). The other end, once the guessed trip should be over by the schedule, or has
   not begun, or the bus has sat there (within 15 m for a minute); while the trip is
   under way and the bus is still arriving at that trip's end, the end it is
   arriving at.
3. *Mid-street, no movement yet.* The guessed trip's headsign, only if the schedule
   index says that trip is under way now.

Rows with RTD's own `FREE` route are worked out exactly as before. The answer costs
about ten microseconds a cycle and no new request (the schedule index and the
guesses are already in the object).

**Delay (21).** RTD's TripUpdate gives predicted times and no delay figures
(0 of 421 trips on 2026-12-21), so the delay is the prediction at the first call
not yet passed minus the schedule for that call, from the same GTFS index
(trip start plus the call's offset; RTD's stop sequences run 1..N and match the
index). A delay RTD does give on the call or the trip is used as given. It is for
the bus's *own* trip (the row's trip, which may be a known one, never a guess),
and null when the prediction names another bus, the feed is older than five
minutes, the trip is cancelled, prediction and schedule are more than six hours
apart, or there is no schedule: never a guess. The TripUpdate feed is read at most
every 15 s, shared with inference.

**Route table.** One field, `routes`, on the first snapshot of an `?all=1` socket
and on each full snapshot after (every 30th update, so a change reaches a page
within minutes; the table itself changes only when the map's data is rebuilt):
`{ columns, rows }`, columns `id, shortName, longName, routeType, mode, kind, of`.
It lists every route id a row can carry: the GTFS routes under the id the vehicle
feeds use (`"C"`, not `"101C"`), with their GTFS short and long names and
`route_type`; `mode` is `rail` (types 0-2), `bus` (3), `ferry`, `cable`,
`gondola`, `funicular` or `other`. `kind` is `""`, `"alias"` (GraphQL's upper-case
short name where it differs from the id, e.g. `BOUND`, with `of` the real id,
`BOND`) or `"loop-extra"` (the division ids such as `MLX`, long name "MOG Loop
Extra"; the divisions are RTD's own naming, in `live/src/loop-extra.json`, since
no feed carries them). It is built by `scripts/lib/trip-inference-index.mjs` from
the GTFS `npm run build:data` already downloads (`gtfsRoutes` in the bundled
index), so it follows every rebuild. **No colours**: colour is each page's own
display choice. Bustang routes (CDOT's separate GTFS, not in RTD's) are not in the
table.

Cost: the added work on the vehicle cycle itself is the row columns, 0.4 ms per
700-row cycle (bounding boxes keep the polygon maths to the few buses near a yard).
Everything else runs after the cycle is sent. The TripUpdate decode (about 20 ms) now
happens every 15 s while a page is connected, rather than every 30 s while an `?all=1`
page was.

### Fault reports: the page reports its own faults (#305)

The continuous map watches itself while it moves and posts at most one
report per kind per page load (`public/js/sheets/faults.js`, beside the
map in `main.js`; `?faults=off` in the address, or the `__rtdFaultsOff`
flag set before the page loads, turns it off entirely, and the map is then
exactly as it was). Scripted checks that open the live or preview site set
that flag through `qa/lib/faults.mjs`, so a test browser's failed request
never pages Chris (#1183); checks of fault reporting itself keep it on
against the local stub. The kinds are `transit-gap` (the
#304 rule: base map drawn, no `rail-*`/`bus-*` transit, sampled on render
frames while the camera moves, sustained over 3 frames), `tile-failed` and `tile-slow` (a tile
request that fails or takes over 3 s), `data-failed` (a data file's request
fails: the report names the file, such as `data/departures/index.json`),
`js-error` (a JavaScript error or
unhandled rejection; only the error's name is sent), and `stall` (the
camera moved but no frame arrived for 5 s). A report carries only: the
kind, zoom, centre (rounded to 3 decimals), the drawing, tiles loaded
and pending, theme, viewport size, the browser family (Chrome, Safari,
Firefox, Edge, Samsung, Opera or other — never the full user agent), the
build commit from `/deploy-manifest.json`, and for tile and data kinds a short
detail (the file's last path parts) and duration; the alert text names that
file. No personal data, no
IP address (the collector buckets its rate limit by a hash of the
address and never stores it), no cookies, no message text.

Reports go to `/faults`, a Pages Function forwarding to the LiveRoom
object beside the Live relay (`live/src/faults.mjs`), which allowlist-
validates (4 KiB cap), dedupes by kind and build, rate-limits per
reporter, and keeps reports for 14 days (at most 200) so one can be
pinned as a find in `qa/recall/finds.json` on its build. A kind seen for
the first time, or a burst of 8 in 10 minutes, pushes the same Pushover
the Live watcher uses, at most once an hour. This serves Principle 1
(nothing a rider acts on is wrong — a silent fault is how wrongness
would otherwise go unheard) and changes nothing on the map (Principle
5: the watcher draws nothing and adds no marks).

What each feed is used for:

| Feed | Used for |
|---|---|
| VehiclePosition | Vehicles on the map, with heading and occupancy |
| TripUpdate | Predicted departures in stop and station panels (built 2026-11-27, below), and how late a vehicle is |
| Alerts | Alert marks on the map, and alert text in panels |

**Predictions for a card's stops.** A page with only a stop's or a
station's card open connects as a card (`/live/stream?for=card`) and says
which stops it shows (`{"watch": [...]}`, at most 40). It is sent those
stops' predictions and nothing else (`kind: "stops"`): each call's trip,
time and route, and the trips RTD says will skip the stop. It is not sent
the vehicles. The object asks RTD for `TripUpdate.pb` only while some card
is watching a stop, at most once a poll, and reads it into memory, not
storage (it is 340 KB). A feed it cannot read is said (`problem`), never
sent as empty predictions. An empty watch list means the card closed; when
no card watches and nobody has Live on, the relay polls at the idle pace
(`POLL_IDLE_SECONDS`; with that set to 0, polling stops as it used to).
Vehicle positions are not sent to cards.

The page listens only while Live is on and the tab is visible; a hidden tab
closes its socket and reconnects, getting the current state at once, when it's
looked at again. A dropped connection is reopened with a growing wait, up to
half a minute, spread so a relay restart isn't met by every page at once.
Predictions (TripUpdate) are not relayed yet; they will be asked for per stop
over the same socket while a stop or station panel is open. Vehicles jump
to each update, updates landing while the map moves too; there is no movement
between reports ("Smooth in use"). A vehicle whose own
report is more than two minutes old is not drawn, and when the newest feed the
relay has is that old, Live says positions aren't loading and shows the map
without them. A departure is called live only when it comes from a prediction.
Otherwise it's scheduled, and looks it.

### Trip planning: the relay asks RTD's planner for the iPhone app

The iPhone app reads the rider's next calendar event that has a place and asks for the transit trip there. RTD's own
trip planner (its GraphQL `otp2_gtfs_plan`) answers; the relay holds the key, so the app and the site never do. The
request is `POST /live/plan` on the site, which passes it to the relay's `POST /plan` (`live/src/plan.mjs`). The body is
`{"v":1,"from":{"lat","lon"},"to":{"lat","lon"},"arriveBy":true,"time":<unix seconds>,"n":3}`; the answer is
`{"v":1,"at":<unix seconds>,"trips":[...]}`, each trip with its start, end, duration, walking meters and legs (mode, times,
whether the time is live, meters, route, trip, service date, and each end's name, place and stop). Trip and stop ids lose
RTD's `1:` feed prefix. A trip with no transit leg is left out, so no service reads as `"trips":[]`. Errors are
`{"v":1,"error":CODE}`: 400 `bad-request`, 405 `method`, 422 `outside-area`, 429 `busy` (with `retryAfter` and a
`Retry-After` header), 503 `planner-unavailable`. Everything is `cache-control: no-store`.

- The query is fixed. Nothing from a request goes into its text: the places, the Denver date and time, and the count go in as
  variables. The time is converted from the unix instant to Denver's wall clock (the planner reads local time), rounded
  toward the rider's safe side (arrive by rounds down, leave rounds up), so midnight and the clock changes come out right.
- Both places must be inside the service area: the bounding box of the relay's own query tiles (`live/src/tiles.json`, built
  from RTD's route geometry plus padding), so it grows with the network. Coordinates are rounded to 4 decimals first.
- Limits protect the key the map's bus positions share: 10 a minute per person, 30 a minute overall and 3,000 a Denver day
  (the named constants at the top of `plan.mjs`). The person is a daily-salted hash of the client address, made by the site
  and held in memory for a minute; the overall limits hold whatever that header says. The day's count is the one stored
  value, so it survives the object restarting.
- One upstream try, 8 seconds, no retry. The planner has its own back-off for a refused key and shares nothing with the
  vehicle polling: its failures never touch the vehicles' back-off, and the vehicles' back-off blocks it only when RTD
  is refusing the key itself (a 401 or 403).
- Privacy: no coordinates, place names, request bodies or answers are logged or stored, and nothing is cached by place. A log
  line carries a code and a count.

### Addresses

Street-address search uses Photon (`photon.komoot.io`), an OpenStreetMap
geocoder that allows cross-site requests, limited to the Denver region. RTD's
own address layer covers only RTD facilities.

## Map design

**In short:** four drawing rules serve the principles: trains in color, buses
in ink; name what can be read as named; every mark earns its place; no name
covers a line.

Four rules shape the drawing, and each serves one of the numbered principles
at the top of this document (see "Principles"): trains in color, buses in ink
serves 3, so frequency and mode read at a glance; name what can be read as
named serves 4; every mark earns its place serves 5; and no name covers a
line serves 3, since the lines carry how often service comes and a name can
move where a line can't.

The V2 principle: **trains in color, buses in ink.** Rail is the only color
on the map, so a rail line can be found at a glance. Buses are drawn in a
single dark ink, and how often they come is shown by weight and darkness.
Everything else (streets, parks, water, labels) steps back.

The second principle is **name what can be read as named**. A label is on
the map only where a reader can tell at a glance which line or place it
belongs to (Imhof's second aim, "Where the labeling rules come from",
below):

- Rail carries its letter along the line, on the line itself, at least once
  a screen. Only below zoom 9.75, where there are no letters along the lines
  yet, the letter sits at each end instead: both at once said the same thing
  twice. The letter is the whole label: where a line goes is in the key, the
  Lines list and the line's panel, not on the map.
- Buses carry their routes beside the street, from zoom 12 (Chris,
  2026-11-10: the map must show which route is which, without a tap, at the
  zoom where a rider is choosing a bus). The list names every route on that
  street, so it is tied to one street, not to one line picked out of the
  lines sharing it; from zoom 14 the street's name may lead the list. Three
  earlier schemes that tried to tie a number to one line came off the map
  (see "Bus routes", "Numbers"). Below zoom 12 a tap says which route it
  is: no number is better than one that can't be read as named. The lines'
  weight says how often a bus comes at every zoom.
- A station's name sits within about two ems of its mark, or isn't drawn at
  that zoom. The one exception is the hub where most lines end (Union
  Station), whose name may go further out until every station is named.

The earlier form of this principle, "name what you draw" (every line
identified at the zoom where it appears), put numbers on the bus lines from
2026-11-02 to 2026-11-06. They were read but not understood, which is a
label failing at its one job.

The third is **every mark earns its place**. A label is on the map at a
given zoom because someone looking at that much of the city needs it, not
because there's empty map to put it in. The test for each one: would a rider
miss it? If not, it waits for the zoom where they would. Applied
2026-11-06, after the phone's opening view named four stations on the empty
north end of the N line and almost none downtown, repeated each line's
letter three or four times, and set town names where they read as stations:

- **A label's side is chosen once across the drawings (#331).** The build
  records the sides each drawing can actually set — for a station name, a route
  list and a street name alike — and chooses one side for the label's whole
  life, then records any forced change with its reason. Where the wider
  drawing's place is still clear on that side, it is kept, so a name does not
  cover its own line letters.
- **Station names go to the ends of the lines.** Until zoom 11 the only
  stations named are where a rail line ends (the build marks them, `end`;
  Union Station among them), the station with the most routes first: at
  the metro zooms the question is where the trains go. The first rule,
  naming the stations where six or more routes meet (bus routes counted),
  was dropped the same day it was applied: on Chris's phone it named
  Decatur-Federal, Alameda, I-25 / Broadway, Englewood and Olde Town Arvada
  and left Union Station and every line's end bare, which read as a random
  handful, because the count is of lines a reader can't see at that zoom.
  Union Station, where more lines end than get a sign (`hub`), is the one
  name these zooms must have and the one with the least room beside it,
  so until 11 its name alone may sit further out, in the first clear space
  around the knot of lines. Every station is named from 11, the busiest
  first. Every station can be tapped at any zoom.
- **A line's letter is in every phone view of it, and never three times in one.**
  A phone view is 390 x 844. Two copies of one line's letter are kept out of a
  box just under half that each way (380 x 422 px at the drawing's own zoom),
  so a gap between copies is under the view's span: wherever a rider looks at a
  line, a letter is in the view. Two such gaps cannot both fit a view, so a
  view holds at most two copies; a third is refused outright, because a bend
  can let three pass the pair rule. Two copies is the calm cost accepted:
  Principle 1 (a rider can name the line) is above Principle 5 (no repeat)
  (#951). Until 2026-11-06 a line alone was lettered every 200 px, which put
  three C's on one phone screen; to 2026-11-07 every 700 px, which was 990 px
  at the far end of each zoom and left the W and T crossing a phone with no
  letter; then 190 to 420 px by drawing, which repeated the same letter up to
  five times in a view. The build places them (see "Rail bullets").
- **Places are named by cities until zoom 11.** Towns and villages start
  there, in the same small capitals as cities, so a place name is never
  taken for a station.
- **FlexRide zones start at zoom 11.** Further out their outlines are boxes
  around nothing and read as city limits.
- **Highway numbers:** until zoom 11, only the main Interstates (one or two
  digits). Spurs (I-270) and US routes start at 11.
- **A button shows only while it does something.** "Whole network" hides
  while the whole network is on screen.

The fourth is **no name covers a line**. The lines are what the map is of,
and a name can sit a little to one side where a line can't. Chris asked for
this 2026-11-06 ("Aurora could go a little further down ... to avoid sitting
on top of the 15"). How it works (`public/js/basemap.js`, "keep-out"
layers):

- Every rail and bus line that is drawn takes up its own room, and names
  are placed after it. Only what names a line sits on it: a rail letter or a
  bus number.
- Rail and the frequent buses are kept clear at every zoom. The lighter bus
  lines are kept clear from zoom 11.5: further out they are closer together
  than a word is long, so a name that had to clear them all would have
  nowhere to go.
- A name whose own point is taken moves to the nearest clear spot, up to
  3.4 em away (a city, town, neighborhood, landmark, airport or water name).
  If there is none, the name isn't drawn at that zoom: a line is worth more
  than a place's name. Today DENVER and AURORA are not drawn in the phone's
  "Whole network" view or a laptop's opening view for this reason.
- Street names sit beside their street, never on it, at every zoom. A name
  is only drawn on a stretch no bus line crosses, so most main streets get
  their name from about zoom 13.5.
- One exception: a station's name stays off rail and the frequent buses but
  can cross a lighter bus line. Downtown those are a block apart, and a
  station with no name is worse than a name across one of them.
- Highway shields give way to lines like any other name.

### Where the labeling rules come from

Chris, 2026-11-06, after the bus numbers came off: "there have to be best
practices that should inform what these rules should be." There are, and
the rules above are checked against them. What the literature settles, and
what it leaves to us:

- **Imhof's three aims** (1962, 1975), which every later placement rule is
  built on: names should be legible, easily associated with the features
  they describe, and should not overlap other map content, in that order of
  priority; and "names should not be evenly dispersed over the map, nor
  should names be densely clustered." The bus pills failed the second aim
  (a row of numbers beside a gray street belonged to nothing a reader could
  see); three C's on one screen failed the third and the density rule. So:
  a label that can't be unambiguously associated with its line is dropped,
  not nudged, and no name covers a line.
- **Point labels** (Imhof; Brewer, *Designing Better Maps*; Penn State's
  ranking of positions): up and to the right first, then the other corners,
  then the sides; "as close as possible to their symbols without touching
  them"; a point beside a line takes its label on the point's side. So:
  station names sit in the corners first, the name's nearest corner at most
  1.4 ems across and 1.4 down from the station (under two ems, about 25 px
  at zoom 14), and a name that would have to go further isn't drawn. The
  hub's name keeps the same distance, but is placed first, before every
  other name and before the frequent buses claim their room, because at the
  metro zooms the map must have it: it stays off rail and may cross a bus
  line. From zoom 15 there is room, and it stays off rail and the frequent
  buses like every other name, with one more ring (1.8 ems) to find its
  place in: the lines end at the hub's mark, so the ground past their end is
  on no line. (Until 2026-11-07 it could go six ems out and sat a quarter of a
  phone's width from the knot, in empty space.)
- **Line labels** (Imhof): follow the line; if repeated, the copies are
  evenly spaced; on long lines in dense networks a label "may be repeated
  occasionally," and "too much repetition can be overwhelming." So: a
  letter at least once a screen, evenly, on shared track at the same rate
  per line as alone.
- **A list with no spaced place** (#321): where spacing leaves a run
  homeless, its list may still be set grown along its stretch, only where
  the figures' stretch carries every route it names, clear of neighbouring
  lists' figures and of station-name ink (Principles 1 and 4 over 5). The
  page lets those tagged lists stand over padding alone; every other list
  keeps off. Measured on RTD's data (2026-12-14): 15 lists gained at
  zoom 12 and none lost, the Nine Mile list among them.
- **Transit maps name their termini** ("Route termini should be clearly
  marked, especially if trains or buses refer to those endpoints on their
  signboards," Railway Technology on transit map design; Nöllenburg & Wolff
  2011 make non-overlapping station labels a hard constraint and prefer
  horizontal labels kept to one side of a line). So: at the metro zooms the
  stations named are the ends of the lines and the hub, and they win every
  collision; every station from zoom 11, which is also where Mapbox Streets
  begins its transit stop labels.
- **Frequency maps are read by tracing lines** (Walker; TriMet's 2015 map,
  whose base labels are a brown close to the background; Spokane's). Walker
  on his own Seattle map: "I try to keep the labels to a minimum, sufficient
  to connect the dots." So: labels exist to connect dots (which line, where
  it ends, where am I), not to annotate every stretch.
- **Bus numbers work only with an unambiguous line.** Halifax's redesign
  draws one black line per street with one box of numbers for it; the
  Glasgow taxonomy of bus maps notes that numbers beside lines make readers
  "read the number above each line to tell routes apart," which only works
  when each number has its own line; a 2021 study (MDPI, IJGI 11(6):338)
  found map-style bus layouts impose more cognitive load than linear ones.
  Our pills sat on streets shared by two to four routes of different tiers,
  the known-bad case. So: numbers only where each is tied to
  one line or one street — Halifax's one line and one box per street is the
  form the sources support, and ours, beside each bus street from zoom 12.
- **Density by zoom** is an industry convention, not a measured rule: Mapbox
  tiers its data by zoom and shows transit stops from 11; the Google and
  Apple transit patents keep line colors at every zoom and hold station
  detail for high zooms. No source gives a tested spacing for repeated
  labels or a tested zoom for bus numbers, so those numbers (700 px, zoom
  11) are ours, and are judged on the fixed phone views below.

What the literature does not have: a controlled test of where route numbers
belong on a street-geography bus map, and a public TfL standard for bus
maps (its published standards cover line diagrams and stop graphics).

**How a label change is judged.** Before and after, the same four phone
views (390 × 844, dark where the night screenshots came from): the metro at
10.5 over downtown, the west side at 10.7, the south at 10.2, downtown at
14.3 (`node views.cjs` in the session scratchpad takes them headless). The
change gets a file in docs/decisions/ that says what the views showed.

### Hierarchy (strongest to quietest)

1. Rail lines, in their official hues, always heavier than any bus, with a
   white casing
2. Bus streets, by how often a bus comes along them with every route
   counted: the busiest (every 10 minutes or better) in full ink, as wide
   as or wider than rail close in, but under it and in no hue
3. Stations and Park-n-Rides
4. In Live, vehicles and alert marks
5. Quieter bus streets, lighter and thinner by class, and part-time routes
   dashed or dotted
6. FlexRide zones, as a light hatch with a dashed edge
7. Lines not running at the time shown, as faint hairlines
8. Basemap: streets, water, parks, labels, the same inside RTD's district
   and out, to the edge of the pannable rectangle

### Basemap

Our own style on OpenFreeMap's vector tiles (`public/js/basemap.js`), not
Positron with tweaks. Its colors are quiet (pale cool-gray land, soft blue
water, white streets with light casings) so the network leads. Its words
carry the sense of place:

- **Street names** on main streets from zoom 12, darker than the rest, so you
  can find an intersection; smaller streets from 14.5. They sit beside the
  street rather than on it (1.3 em off, 1.45 em by zoom 17), so they don't
  cover the bus line down its middle, and are drawn only where no line
  crosses them (see "no name covers a line"). In practice most main streets
  are named from about zoom 13.5.
- **Interstate and US highway numbers** in quiet gray shields: the main
  Interstates from zoom 8.5, spurs and US routes from 11
  ("east of I-25" is how people say where they are). The shield shape keeps
  them from being read as bus route numbers. A shield never sits on a bus
  line that is drawn, at any zoom: a bus route that runs up a highway
  would wear that highway's number, and a bus line with a shield on it
  reads as the highway. So where buses run on a highway, its shield gives
  way to them (I-25 through central Denver has none from 10; US 6, I-76,
  I-270 and US 285 none at 11 over the metro, where they had three to
  five a phone screen). From 11.5 the lighter bus lines' own room does
  this, as for every name; below it, copies of that room are placed just
  before the shields and street names and hold back only those. Interstates have their own
  shield and fade out from 14.5 to 15. US highways have a notched US-route
  shield, so "40" on Colfax doesn't read as a bus tag, and fade out from 13
  to 13.5. State highway numbers are not drawn.
- **Neighborhood names** in plain sentence case, from zoom 12. A place whose
  name is a served station's label (the Union Station neighbourhood, the
  Central Park suburb) is left out: the map reads the served stations'
  own labels from `data/stations.geojson` when it loads and passes them to
  the basemap's place layer, so a place never reads as a second name for the
  station (from 2026-11-08; nothing is written down about any one place).
  **City names**,
  and town names from zoom 11, in
  small, letter-spaced capitals in the same quiet gray, the convention for a
  name that covers an area rather than marks a point, so "DENVER" reads as
  background and not as a place to tap. At every zoom a city name gives way
  to the lines, stations and station names, and is set beside its point (up
  to 3.4 em off) rather than on the lines that meet there; with nowhere
  clear that near, it isn't drawn (see "no name covers a line"). City names
  fade out from 12.5 to 13.5 and town names from 13.5 to 14.5 (the "Denver"
  label used to sit on Colfax and Broadway through 14.5).
- **Water names** skip intermittent water bodies (this removed an
  OpenStreetMap joke name on a gravel pit).
- **Street level, zoom 15 and up (#387).** Street names are bold, 12 to 14 px
  and brighter from the drawing that serves zoom 15 (zoom 14's is as it was), so the streets around a stop read at a glance (they still sit
  beside their street and give way to line labels and station names). A bus
  stop shows the way its buses go with a mark ahead of its ring, along the
  street it sits on. The direction is GTFS's: the way the trips that call there
  go (the build, `travelDirections`); a stop where they disagree (a terminal, a
  loop), or that is on no street, has no mark, not a guess. The build then
  takes the street's way at the stop, the end the buses face. Landmarks are RTD's own
  list (the Experience's search layer, `RTD_Search_Layers`), names only in a
  warm italic, placed after every other name so each gives way to the rest: the build drops those
  the map already names as stations or facilities and doubles, ranks the rest
  by the bus stops within 250 m, and shows the best-served third from zoom 15,
  the next from 16 and the rest from 17.
- **Landmarks people give directions by** from zoom 14: hospitals, campuses,
  stadiums, museums, theaters, libraries, city halls, and the larger parks
  (parks in green italics). Names only, no icons.
- **Landmark grounds** are tinted, both themes: a hospital's, a campus's or a
  stadium's grounds, and the airport, in a pale warm wash. Which grounds count
  is a rule over OpenStreetMap's tags, not a list of places: an OpenMapTiles
  `landuse` area whose class is `hospital`, `university`, `college` or
  `stadium`, or an `aeroway` area whose class is `aerodrome` (the airport). A
  new or renamed place RTD serves is picked up the next time the ground tiles
  are rebuilt. The wash stays close to the land's lightness, so a transit line
  drawn over it keeps its 3:1 contrast.
- **Buildings** from zoom 16: only the major ones. Ordinary building outlines
  are dropped; what stays are the buildings tall enough to be points of
  reference — a `render_height` of 24 m or more, OpenMapTiles' reading of OSM's
  `height`/`building:levels` tags. Nothing names a building: a new tower shows
  on the next tile rebuild.
- **Relief** for the foothills, soft hillshade from free elevation tiles,
  because "the mountains are west" is how the region orients itself. It loads
  after the network so it never delays it. **Planned:** no hillshade layer
  exists in the build or style yet; the classic map's hillshade is not ported.

It drops what competes with transit: basemap railways (they look like RTD's
lines), POI icons, road colors, and ordinary building outlines.

### Rail line colors

Each line's hue comes from GTFS `route_color` on every build. Several
official colors are too light to see against a light map: a map line needs a
contrast of at least 3:1 against the land color, and today A (1.85), G (1.67),
R (1.45), C (2.07) and W (2.94) fall short. White letters on the A, G and C
bullets fail too (2.06, 1.86 and 2.30).

So each line keeps its official color as its fill, and gets a thin outline in
a darker shade of the same hue (OKLab lightness × 0.72, and never under 3:1
against the land). The outline gives the contrast; the fill keeps the brand.
Darkening the fills themselves was tried first and failed: G and C both turned
the same brown and R went olive. Each bullet's letter is white or ink,
whichever has more contrast. A new line with a light color is handled the
same way, in the browser (`public/js/color.js`). Current official values, for
reference:

| Line | Official | Line | Official |
|---|---|---|---|
| A | `#57C1E9` | N | `#9F26B5` |
| B | `#4E9D2D` | R | `#C4D600` |
| C | `#F79239` | T | `#B71318` |
| D | `#008348` | W | `#009DAA` |
| E | `#552683` | G | `#F6B221` |

Some lines are close in color (B and D, E and N). Rail is never identified by
color alone: every line carries its letter in a round bullet, along the line
from zoom 9.75 and at each end below it (see "Symbols").

### Rail frequency

Rail stays heavier than any bus at every tier. 15-minute rail is full width;
30- and 60-minute rail is a step thinner; rail with only a few trips or
rush-hour trips is dashed and drawn *beneath* full-service rail, so on shared
track the line that actually runs wins. The exact weights are settled on
screen in V2 step 3.

### Stations

| State | How it's drawn |
|---|---|
| Served | no mark below zoom 9 (stations a few pixels apart read as noise); from 9 to 10.25 a small tick across the track, or a dot (see "From far out"); from 11 a white capsule with an ink edge laid across the track, as wide as the lines it serves and half a line's pitch past each of them, so it crosses every line that stops there and never reaches one that passes without stopping (a circle where one line stops), turned to the track's direction, crossfading with the tick from 10.25 to 11. The hub has a ring from 9.75 |
| Returning | hollow gray ring and gray label, both from zoom 13. Panel: "Trains return Nov 23" |
| No current service | hollow gray ring and gray label, both from zoom 13. Panel: "No train service right now" |

The state comes from GTFS on every build (see "Station service"), so stations
that lose or regain trains change on their own. The key shows the gray
station only when at least one station is unserved.

**From far out (zoom 9 to 11).** One mark per cluster of stations, square
to the lines it spans, and one mark that says "this is where the lines
meet". The build decides each station's mark from the drawn track
(`scripts/lib/stationmarks.mjs`, with `test/stationmarks.test.mjs`), so a new
station, line or split needs no change:

- *The tick spans its lines only where they run together.* A tick is turned
  across the lines it serves only if, for the tick's own length either way
  along the track, the lines stay the same distance apart as drawn (within
  a pixel), checked at zooms 9, 10 and 11. Where they part within that
  length (a split, a line easing out of a pack) the station is a dot
  instead. The tick is turned to the track's direction over that whole
  stretch, not at the one point the station stands on, so on a bend it isn't
  crooked. On RTD's network today this makes Pecos Junction (B and G part
  there), Auraria West, Empower Field, I-25 / Broadway, Alameda,
  Belleview and RidgeGate Parkway dots; 41st / Fox, where B and G still
  run together, a tick square to both.
- *Stations too close to tell apart collapse to the strongest.* A station
  waits (`tickFrom`, in quarter zooms) until it is the longer mark's length
  plus 4 px from every stronger station along the track. Stronger is more
  lines, then the hub, then more routes. A station waits only for one that
  every one of its lines also stops at, and the end of a line never waits,
  so no line loses its mark where it stops alone or where it ends. Every
  station has its mark again from 11, with the capsules.
- *The hub has a ring.* The place where the most lines meet (`meet`; Union
  Station) is found from the data, not named. From 9.75, where its name and
  the lines' letters arrive, it is drawn as a ring as wide as a tick across
  its lines plus 12 px of the widest zoom (about 17 px at 10), not turned,
  since lines leave it every way. Nothing else is a ring that size. It
  crossfades into its capsule from 10.25 to 11, as ticks do.
- *Edges are drawn for the size they're seen at.* Station marks are drawn at
  the widest zoom's spacing and scaled with the lines, to under half size at
  9. A tick's edge is 1.1 px before scaling (about half a pixel at 9 to 11),
  a capsule's 1.5 (0.8 px at 11, 1.5 at 16), the ring's 2.6. At 1.6 px on a
  6 to 8 px tick, the edge was most of the mark, and a dark-mode tick (dark
  fill, light edge) read as a light pill. Ticks across lines are 10 px
  before scaling (5 at zoom 10), a dot 8.

**Platform groups.** A station whose lines stop in places too far apart for
one mark gets a mark at each group, joined to the station's own mark by a row
of dots, the walk between them. Union Station is the one place this happens: its light rail ends on the
west side and its four commuter lines end 273 m east, where RTD's single point
for the station cannot stand for them. The build finds the groups from the
GTFS child stops it already collects under each station (`parent_station`) and
knows nothing about a station, a platform or a line
(`scripts/lib/platforms.mjs`, with `test/platforms.test.mjs`):

- *One group or two.* Child stops up to 100 m apart are one place whatever
  lines call there, since two sides of one platform are one platform. Up to
  250 m apart they are one place when a line calls at both, since RTD puts a
  line's two directions' platforms up to 200 m apart along the street. Beyond
  that, or at that distance with no line in common, they are two. A stop
  between two others makes one group of all three, so a long platform is not
  split in two.
- *One group or two, by track.* Lines of one place whose drawn tracks are
  more than 20 m apart where they stop are two groups (`splitByTrack`): one
  mark can't stand across both tracks, and the line left out ran past the
  station with no mark on it. Peoria is the case: R ends at its own platform
  and A passes 30 m north. Lines that share track are drawn on one path and
  are never split.
- *Where a group's mark goes.* In this order. (1) In line with the hall:
  where a bus terminal's hall lies between a station's groups, the marks
  stand where the hall's long axis crosses each group's track beside its
  stops (`walkAxis`; the axis is carried 80 m past each end of the hall, and
  a hall counts when it is at least twice as long as it is wide), so the two
  marks, the walk between them and the hall are one straight line. Union
  Station's two marks are at the two ends of its bus concourse, and the walk
  runs down the middle of it. The marks used to stand at the lines' ends,
  one at the north end of the light-rail platform and one at the south end
  of the train hall, and the walk between them ran at an angle across the
  hall: "you would never draw it that way if you were just drawing this by
  hand". A mark on the walk lies along it, not exactly across its own lines,
  when the two are within 25 degrees (`alongWalk`), so the marks at the two
  ends of the walk are parallel and in one line with it; the light rail
  comes in 14 degrees off square to the concourse, and its mark was tilted
  that much against the other. (2) At the lines' end, where every line of the group ends there, so
  each runs the length of its platform and ends at the mark. (3) Abreast of
  the station's own mark, where the platform reaches that far (within 40 m of
  one of the group's stops), so two marks of one station stand side by side
  (Peoria). (4) Otherwise on the track beside the group's stops, and only
  when the stops are nowhere near the drawn track at the lines' ends, so it
  never stands in the air. A line that ends at the group ends at its mark
  (`endAtMarks`), never past it. It is a station mark like any other, the
  same image at the same size, turned across its lines, as wide as the lines
  that stop there, so a group reads as a station, not a new kind of thing.
- *When it comes.* A group whose lines run on through waits until its mark
  clears the station's own (`clearFrom`), so a group a few metres from the
  station never doubles it, and a group that never clears gets no mark. A
  group its lines end at does not wait: the lines end at its mark, and with
  the mark held back they ended at nothing (the light rail at Union Station
  at zoom 13). It is marked from zoom 11, where stations become capsules, and
  overlaps the station's own mark until it is clear of it; further out the
  hub's ring stands for both. `tickFrom` is a whole zoom, and the map shows
  the mark by a filter on it: a paint property that reads both the zoom and
  the feature is worked out at whole zooms and blended between, so a mark
  due at 13 was nothing at 13 and a ghost until 14. The mark and the walk
  take their room before any station's name, the hub's included, which sat
  on the second mark. The station's own mark stands for the group its point
  is on, if it is on one.
- *One station.* A row of dots from the station's mark to each group's, in
  the station's edge ink (dots 1.4 px across at zoom 10, 2 at 13 and 2.6 at
  16, a little over two dots apart), says the marks are one place and the way
  between them is on foot. It was a hairline at 55%, which read as a scratch
  across the blocks. No name sits on the dots (`keep-out-walk`). The name is
  still drawn once, on the station's own mark.

Union Station and Peoria have more than one group in RTD's feed today. The build
reports every station it marks at more than one group, so a change in RTD's
data shows in the build's output instead of going unnoticed. At zoom 15–16.6
Union Station's line letters stay in one row per group rather than one
combined row (Chris, 2026-12-14, #584; `docs/decisions/2026-12-14-584.md`).

**The station's real shape.** A station is a place with a building, platforms
and a roof, and at the zooms where it is bigger than a mark the map draws
those, from OpenStreetMap, at build time (`scripts/lib/structures.mjs`, with
`test/structures.test.mjs`). Nothing about a station is written down: the
build asks OSM for the box around the station's own platform stops and picks
the shapes by tag and by where those stops are, so a station RTD adds, moves
or loses draws itself.

- *A platform* is a `railway=platform` area holding or touching one of the
  station's platform stops. A platform tagged `public_transport=no` is not
  one (Track 3 at Union Station, out of service).
- *A canopy* is a `building=roof`, `man_made=canopy` or `amenity=shelter`
  area over a platform, and *the station building* is a
  `building=train_station` area touching one. A block that happens to be
  called "... Union Station", such as an apartment tower or an office, carries
  none of these tags and is never drawn: the match is on tags and stops, never
  names.
- *Lines run the platform's length.* Where a line ends at a station whose
  platforms OSM draws, it runs along the platform it stops at to the
  platform's real end, instead of stopping at RTD's single point
  (`extendLineToPlatforms`). At Union Station that fills the train hall with
  A, B, G and N and the light-rail platforms with C, E and W. A station with
  no platform in OSM is left exactly where RTD's data puts it.
  The line runs on parallel to its platform, from where it meets it, to
  abreast of the platform's far end (`platformEndFor`). Bent toward the
  platform's middle line it kinked just before its mark; carried straight on
  along its own bearing it drifted across the platform, where RTD's line
  comes in a few degrees off it (the airport, 4 degrees over 120 m: "not
  parallel with the platform which is obviously wrong"). A line that only
  crosses a platform (more than 30 degrees off it) is not turned along it.
- *Under the roof.* A roof at least 10 m wide and 600 m2 is a hall, not the
  awning along a platform: it is drawn like the station building (kind
  `hall`), whole, and where one stands over the end of the platform (its
  middle abreast of a point 5 to 60 m short of the lines' end) the station's
  mark is on the track abreast of the roof's middle and the lines end there.
  The airport's A line ends under its canopy, 15 m short of the buffers; run
  to the platform's very end it came out past the canopy's tip. The pale
  wash a canopy gets made a hall's roof paler than the building the basemap
  draws there, so it looked as if the roof had been taken away.
- *The mark is at the end of the line.* A train runs the whole platform it
  stops at and stops at its head end, so the platform's far end is the one
  away from the side the line came in on. A station a line ends at is marked
  there, at the line's end, one line or several, whether or not other lines
  run on through it: Westminster's mark is at the far end of its platform,
  and Lincoln's, where T ends and E and R run on, at the south end of its
  platform. Lines that end at a station from the same side end together, in
  one row (ends within 60 m of each other, `ROW_METERS` in the build), and
  the mark is drawn across the row. A mark left back at the stops had the
  line cut there, short of the platform drawn beside it, and the rest of the
  platform showed past the mark like the ghost of the line.
- *A line ends at its station's mark.* Where the mark stands short of the
  line's end all the same (a platform group's mark in line with a hall, see
  "Platform groups"), the line is cut where the mark crosses it (`endAtMarks`
  in `sharedtrack.mjs`), so no line runs on past the station it ends at. A
  piece wholly past the mark goes; an end with no mark of its line within
  150 m, or a mark more than 25 m off its track, is left as it is.
- *Nothing stands past the mark.* Where every line at a mark ends there, the
  station's platforms and the roofs over them are drawn only as far as the
  mark (`platformsToMarks`; 2 m past it, so they tuck under it), and one
  wholly past it is not drawn; the station building is left whole. A rail
  letter past the mark, on the side the line doesn't come from, is not drawn,
  nor one within 24 px of the mark at the zoom the letter comes in, which
  crowded it.
- *The station's point moves to its building.* A station whose OSM has a
  station building takes the platform group nearest that building as its own
  point (`geo.stations`), so its mark, its ring and its one name stand at the
  station's building and hall, not at whichever platform RTD's point fell on.
  Union Station's name is on the train hall and the historic building; the
  light-rail platforms carry a group mark joined to it by the transfer line.
- *Drawn quiet.* The building is a faint neutral fill with no outline, the
  same as a bus hall, so it never reads as a line round its block; the
  platforms are a step off the land; the canopy is the palest wash on the map,
  over them. Platforms and canopies arrive at zoom 14.2, where they are more
  than a smudge; the building from 13, with the halls. The roofs the build
  finds over the bus halls are in the same layer (`structures`), drawn the
  same way, and the Key has a row for platforms and their roof.

### Shared track

Where lines share track (today, for example, C, E and T in the south, and
A, B, G and N leaving Union Station), they are drawn as parallel lines, never
on top of each other. When trains return downtown, the loops run on one-way
couplets (California and Stout, Welton), so each direction is its own track:
the algorithm must treat a line's two directions on separate streets as one
line, not as two lines sharing a corridor.

**Reading right comes before matching the survey** (the Objective's "it
looks designed", applied to rail). RTD's geometry is exact: each line on its
own track, stopping at its own platform, drawn with a corner every hundred
meters or so. Drawn exactly, that looks wrong, and a rider reads the look.
So the build may nudge a line a little (tens of meters, never to another
street or past a station) where that makes the picture say what is true:
lines on the same track are one pack, lines that end at one station end
together, and track curves. By a rule in the build wherever the place is one
case of a pattern; a fix for one named place goes in the fixes file "Rule 1"
describes, never into the data. (Chris, 2026-11-06: "It's more important
that it visually
makes sense. And if that means nudging things a little bit so that they line
up properly, that's actually better (within reason).")

The build works this out from the geometry every time
(`scripts/lib/sharedtrack.mjs`):

1. Clean each line's path: drop spikes, a stretch that runs out and back
   over itself, and a sideways hop of a few meters between two tracks (RTD's
   T line had both at I-25 / Broadway, drawn as a blob). Then level the ends:
   lines whose ends are within 150 m of each other and run the same way
   (within 20 degrees) end at one station, at platforms staggered by a
   train's length. Each is carried on to where the furthest of them stops,
   square across the track, so the ends line up. No line is cut short. At
   Union Station the N was drawn about 75 m short of the A, and B and G
   about 7 m short. Lines that end facing each other (light rail and
   commuter rail at Union Station) are left alone.
2. Find where two or more lines run within 20 m of each other, point by point
   along each line. Sharing carries across: if C is within 20 m of E and E
   of T, all three share the track there, even where C and T are 25 m apart.
   Runs shorter than 200 m are smoothed away.
3. Group the shared runs into *places*: runs of the same set of lines that
   touch. The same lines can share track in more than one place.
4. Decide, for each pair of lines, which is on the left. Each place says
   which side each line leaves toward, measured over 1.2 km past each end.
   A pair is ordered once for all the places it runs through in a row, on
   what those places say together, so two lines never swap sides between one
   place and the next and never cross where a third joins or leaves (E and R
   stay side by side south of Lincoln, where the T ends).
4b. Order the whole network at once (issue #16, LOOM's idea from Bast,
   Brosi & Storandt 2018, reimplemented in `scripts/lib/lineorder.mjs`;
   the #15 benchmark found LOOM's exact ILP too slow for the build, so
   this is a deterministic hill-climb, not an ILP and not LOOM's code).
   Each place is a bundle (an edge), each handover between consecutive
   places along a line a node. From step 4's orders, moving one line to
   another position in one bundle is kept only when it lowers LOOM's
   penalty at that bundle's two ends: same-segment crossings x4, fork
   crossings x1, separations x3 for buses; rail runs 0 / 0 / 1, so on
   rail the pass may only remove separations and may never raise a
   crossing count. A line that ends at a place must sit outside the
   lines that run on past that end (the periphery, or no-stubs, rule);
   a move that stubs one between two running-on lines is refused
   outright. Buses draw one line per street today ("Bus routes"), so
   they carry no bundle order for this pass to climb and their street
   lists stay in number order by design; the 4 / 1 / 3 weights are in
   `lineorder.mjs` for any future bus bundle, and the airport pair
   (#346) keeps its fixed side. The build logs the penalty before and
   after (`rail line ordering: ...`); on RTD's network at the time of
   writing that is same-segment 0 -> 0, fork 0 -> 0, separations
   0 -> 0, periphery 4 -> 0 in 3 moves and a few milliseconds.
5. Point every shared piece the same way, and save each line's slot in its
   place. The map turns the slot into an on-screen offset that stays the
   same width at every zoom.
6. Draw each place as one pack. Tracks side by side are anything from 0 to
   20 m apart (at Union Station B and G are on one, N and A on another 20 m
   away), so lines drawn on their own tracks, each a slot to the side, sat
   unevenly: two tight, a gap, two tight. Every line of a place is moved
   onto the middle of the place's tracks, where the slots space them evenly.
   A line that has started to leave counts for less and less toward the
   middle (from 20 m away to 40 m), so it doesn't pull the others after it.
   Where a line joins or leaves a pack, the piece with fewer lines swings
   between its own track and the pack's middle over 300 m, so the lines
   leave together and then part, with no sideways jump.
7. Round every line. Each point goes to the average of the path for 60 m
   either side, nearer path counting for more, so a corner in RTD's path, or
   one made by a line swinging into a pack, is drawn as a curve. A sharp
   corner is cut by a few meters. The ends of a line don't move.
8. Ease each line between slots. Where a line leaves others, it starts in
   the slot it had beside them and moves to its new one in steps of a
   thirty-second of a line's width (a sixteenth until 2026-11-11: at a phone's
   pixel density each step showed as a notch in the line's edge), over up to
   1.5 km, finishing before the next
   station, and over all of that room: the move used to finish as soon as
   the other lines were 250 m away, which at a junction where they turn
   sharply aside is within 300 m, and a slot sideways in 300 m is a kink at
   zoom 11 (10 px along, 6 across) that read as the line breaking (C south
   of I-25 / Broadway, where E and T turn east). Only the piece with fewer
   lines moves; lines still together stay put. So a line never steps sideways at a junction, and isn't drawn over
   another while their tracks are still close. The one exception is where
   the line that leaves does so by ending: a station's mark lies across the
   pack at that very place, so the lines that run on take their own places
   abreast of the end (`atLineEnds`), under the mark, and are straight on
   both sides of it. Eased over the next few hundred metres they bent away
   from the mark for no reason a reader could see (E and R south of Lincoln,
   C and E north of Alameda, where T ends: "they don't look straight",
   "jerky rather than clean and hand drawn"). The join check
   (`routeJoins`) allows a step abreast of another line's end.

9. Put the lines of a pack on one path (`aligned`). Steps 6 and 7 leave them
   up to a metre apart, most where one of them ends, and a metre is a pixel
   at zoom 16: one gap in a pack came out wider than the next (T beside E and
   R at Lincoln). Each line is moved onto the path of the lines before it, in
   the order of their names, where it shares their track: all the way within
   1 m, less and less out to 2.5 m. The lines are written to six decimals
   (0.1 m) and keep every point more than 0.1 m off the straight line past
   it; at five decimals and 0.5 m each line was rounded and thinned its own
   way. On RTD's network 2026-11-11 the mean distance between two lines'
   paths where they share track went from 0.36 m to 0.06 m, for 64 KB more
   rail data.

Checked on RTD's network 2026-11-06: no two joined pieces of a line differ by
more than a sixteenth of a width, and no two lines within 20 m of each other
are drawn less than 0.88 of a width apart. In the pack leaving Union Station
the four lines are within 0.8 m of one path all the way (they were up to
20 m apart). `test/sharedtrack.test.mjs` holds these rules on a made-up
network.

Where a line ends, it ends on a mark: at Union Station the four commuter
lines end 273 m from RTD's one point for the station, so the build marks their
platform group and joins it to the station's own mark (see "Platform groups"
under "Stations"). Nothing in the shared-track work treats the place
differently.

A new line, a rerouted line, or a new shared corridor is handled with no
changes. Never fix a corridor by hand-editing data or hiding a line, and
which lines share which track is a fact, never listed: improve the algorithm
first. (This is a studied problem; see LOOM by Bast, Brosi and Storandt.)
Where one place still draws badly, a visual fix for it may go in the fixes
file "Rule 1" describes, tied to RTD's data so it drops out when RTD changes
the place (#64). Geometry edits still need an applying build pass; the
register's first supported override is a station-name pin.

### Bus routes

**Each street a bus runs on is one line, and its width says how often a bus
comes along it, every route on it counted together.** Chris, 2026-11-08: "the
trunks are not gonna work... show the frequency of the section of road and
just have it scale up, so it's a single line but very thick". A downtown
street with twelve routes is one very thick line; a street with one hourly
route is a hairline; a route's own weight no longer exists on the map. The
build (`scripts/lib/streets.mjs`, from the per-stretch departures
`stretches.mjs` measures) does this:

- **One street graph from RTD's own lines** (#80). RTD draws its bus routes
  on one street network: routes that share a street share its line (on
  2026-11-10, where another route ran within 50 m of a route it was within
  1 m for 86% of the length; most of the rest is the two carriageways of a
  divided road, 12 to 24 m apart, each carrying every route on that road).
  So the build doesn't guess which routes run together: it joins RTD's
  lines where they meet. Vertices within 1.5 m are one node, a node lying
  on another line's segment splits it, and each edge between two nodes
  carries the route stretches drawn along it (`streetGraph`). A street is a
  run of edges with one set of stretches (route, tier and headway), through
  every node where that set goes straight on, so a crossing street doesn't
  cut it, and cut where a route joins or leaves (`runsOf`). Each street is
  drawn once, so nothing overlaps and nothing darkens: on RTD's line, or,
  for a divided road out to zoom 16, down the middle of its two
  carriageways (see "Readable geometry, on the street graph").
- A street's buses per hour are the rider's rate, not a sum: the weekday
  9am–3pm departures of every all-day route on it, merged each way along
  the street, the busier way counting (a one-way street has one). The gaps
  between the merged departures are the waits a rider can get, and the
  street is as fast as the gap that nine in ten gaps are at or under — the
  90th percentile, an hour over it (`rate`). The class is read from that
  wait rounded to whole minutes, the number the street's panel shows
  (`classOf`), so a 15-minute route whose stop times come out a few seconds
  over 15 is still "every 11 to 15". So the wait the map promises
  is a wait it keeps: evenly spaced buses give their plain headway, two
  every-30 routes that leave a minute apart stay "every 30" (nine waits in
  ten are the long gap), two that interleave are "every 15", and a bunch of
  four buses is one bunch, not four times the speed. Summing routes, and
  the interleaving rule of the corridor prototype (`feat/v2-finish`,
  `corridors.mjs`: routes add up only where the longest wait is at most 1.5
  times the combined median gap), were rejected because both credit a
  street with buses a rider cannot catch. The cost is honest: the top class
  is now rare, because a downtown street with 25 buses an hour over nine
  routes whose timetables leave holes of more than three minutes reads
  "every 4 to 5", which is what a rider there waits nine times in ten. A run has one set of routes, so its rate is read once, from each
  all-day route's measured cell nearest the run's middle on its own line
  (`stretches.mjs`), and a width can't flicker along a street.
- Part-time routes (rush hours, a few trips) are listed on the street but
  add nothing to its rate, and keep their own dashed and dotted lines.
- Six classes, each a width and a key row (`public/js/frequency.js`,
  `STREET_CLASSES`); discrete rather than continuous because the key must
  be able to name every width, and six steps of about 1.4 times are the
  most a reader can tell apart. Width grows about with the square root of
  frequency at the overview and faster close in, so the busiest downtown
  streets are unmistakable at 14 and up without swallowing the overview. A
  class that holds for under 200 m with the same routes, or one step from
  its neighbour where routes join one after another, takes its neighbour's
  class (`CLASS_MIN`), so a width doesn't flicker along a block.
- Each shared run carries its routes (`routes`, `n`, `bph`, `hw`, `cls`),
  so a tap on a street names every route along it and the highlight follows
  the open route through every street it uses.
- Streets meet at the graph's nodes: a branch starts on the trunk's own
  line where its route leaves it, at the same point the trunk's run ends,
  and street lines have round ends, so a turn shows no notch at its corner.
  A loose end whose own route has another line within 30 m ahead of it
  (within 60 degrees of the way it came in), or within 15 m in any
  direction (where the bus turns round), stops short of where its buses
  go: a gap in RTD's lines, or a terminal loop drawn open. A short edge
  joins it to that line (`closeGaps`). A street is simplified between
  junctions only, so a node where another line meets it (a branch, a
  part-time route's dashed line) stays exactly where it is and that line
  still meets the street. The build reports the loose ends
  left, and those within 30 m of their own route's line (`streetGraph` in
  meta.json): 4 and 2 before loops were tidied, and about 35 and 25 since
  (2026-11-11), most of them short ends at the Park-n-Ride or station they
  serve.
- **Strands.** From zoom 13.5, a hairline a shade off the ink runs along
  the inside of a shared street between each pair of routes, like the
  strands of a cable, so a reader can see that several routes run there
  without the street breaking into separate lines (Chris: "you can draw a
  very thin dividing line inside the line or something... you can indicate
  the fact that there are multiple lines without having to have like
  visibly separate lines"). No land shows between strands. A seam is drawn
  only where each strand would be at least 2.6 px wide at that zoom, so a
  four-route every-10 street gets its seams at 17, a two-route one at 14.
  Every route on the street has a strand, part-time ones too (`pt`, after
  the all-day ones), and a seam that bounds a part-time strand is dashed.
  Until the strands have room, a part-time route rides beside the street
  from 14, a dashed hairline a shade off the ink with 2.2 px of land between
  it and the street's edge (so it reads as a second line beside the first,
  not as the first line's edge), on a street at least 25 m long (on the few
  metres where a route turns round or two junctions nearly meet, a dash
  that short is a speck); the gap is measured from the street's edge
  at that zoom and grows with the strand, so the two never touch. Chris, on
  round three: "the dashed part-time strand rides the edge of the solid line
  instead of sitting beside it."
  Streets with more than six routes don't get strands (Chris: "something
  special on the places where there's just like too many lines to have a
  divider"): a core line a third of the width, in the strand color, runs
  down the middle instead, which says "many" without counting.

*One-way arrows*: the build marks a street `oneway` where departures one
way are no more than 15% of the other's, read once for the whole run, and
draws it the way its buses go (`streets.mjs`). A divided road drawn as
one line reads both carriageways' buses, so it is two way. Drawn as its
two carriageways (from zoom 16, or where the merge leaves a pair alone),
each reads one way but the road is two way: a one-way run with a twin (a
one-way run of one of its routes the other way, parallel and within 60 m,
the widest median the build treats as one road) carries no arrows. The page draws chevrons from
zoom 14 (`street-oneway` in `network.js`), about 300 px apart: one glyph at
one size on every street, a light chevron in the arrow tint cased in the
darkest street ink, so it reads inside a wide line and over a hairline
alike and two arrows never differ (round two's chevron-in-the-line and
arrowhead-on-a-hairline came in pairs of two sizes on 15th). None on a
one-way piece under 250 m, where it would sit at a junction. Two-way
streets have no arrows. The Key has a row for them.

*Readable geometry, on the street graph* (`streets.mjs`; #81, #82). RTD
draws each bus as driven: both carriageways of a divided road, round a
cloverleaf's circle, a lap round a block to turn back. Drawn as they are,
several routes doing that at one place are a knot (Chris, round two: "I
can't tell which bus goes which direction, where it's making turns"). The
graph is tidied once for every route on a street, so the streets still
meet (tidying each route's line alone, as round two did, left shared
streets that no longer met):

- *Divided roads* (`carriagewayCentres`): two lines 4 to 60 m apart,
  parallel within 20 degrees and square across, sharing three-quarters of
  their all-day routes (or the routes of one all on the other and each
  measured running both ways on both lines: routes that run up one
  carriageway only, as the 10, 16 and 20 do on Federal by Colfax, don't make
  it two roads), along 60% of an edge and 100 m in all, not
  measured running the same way (those are lanes), are one road. Each node
  moves halfway to the other carriageway and the lines are joined again,
  up to three times (a highway drawn as two carriageways and an express
  lane). The road is one two-way line out to zoom 16, smoothed to 8 m, and
  its two carriageways from 16 in, where one line would sit in the median
  off both (Chris, 2026-11-11). The build tags each street that differs
  between the two graphs `zoom: 'far'` or `'near'`; a street the same in
  both is drawn once at every zoom.
- *Ramps* (`simplifyLoops`): a stretch of one set of routes between two
  junctions, 2.5 times longer than the straight line between them, its
  ends within 100 m and no wider than 220 m, is the turn from one road to
  the other and is drawn straight. Where riders board on it (a bus stop
  within 30 m of it and more than 60 m from its ends) it stays as drawn:
  the bus leaves the street to stop there. The same rule at three times
  the straight way, ends within 300 m and reach within 500 m, where a
  frequent line (headway 20 minutes or better) uses the stretch, is a
  *lap* round the block: where nobody boards on it and no place is served
  by it, it is drawn straight; boarded or place-served, it stays as drawn. A *spur* (one
  loose end) under 300 m curling at least 1.6 times the straight way to a
  place it serves ends at the place along the spur; an ordinary L-turn
  and a spur nobody boards on stay as drawn. A ramp drawn straight across
  a concourse is the exception to "turns are drawn square": there is no
  street grid inside a bus concourse to be square to.
- *Loops*: a stretch that leaves a junction and comes back to it, no
  farther from it than 220 m, is a turn there. If riders board on it (a
  stop on it, or a station or Park-n-Ride within 60 m of it), it is the
  terminal loop of the station or Park-n-Ride within 250 m and becomes a
  short end, the shorter way round to its point nearest that place, so the
  line ends at the place; with no place near, at its stop farthest out. A
  short end that doubles back on the street it came along within 40 m (a
  barb) stops at the tip. A loop no rider boards on goes, and a stem under
  120 m with it. Not a stretch under 60 m (a street corner), nor a loop
  that is all of its line (a circulator).
- *Widths near stations*: a street's class holds into a station's junction,
  not just along a chain. The `CLASS_MIN` chain stops where more than two
  streets meet, which is exactly a station's junction, so within 250 m of a
  station or Park-n-Ride a piece under `CLASS_MIN` that shares a route and an
  endpoint with a neighbour one class stronger takes that neighbour's class,
  so the width doesn't step down at the place riders transfer. Only the class
  changes, and only toward a measured neighbour one step away; a long street
  keeps the frequency measured on it.
- Every count of the streets at a junction follows the graph as it is
  tidied (edges are emptied and added as ramps are drawn straight): counted
  from the graph as it first was, a ramp drawn straight was missed where it
  ended, and the street beyond it taken for a loop's stem and dropped.
- Gaps are closed before loops are tidied (a terminal loop RTD draws open
  is one), and again after, onto a line ahead only (a ramp whose circle
  went stops short of the road it led onto). Each pass that merges a divided
  road's two ways into one centre builds the graph again from RTD's pieces,
  so the graph is tidied again after every pass: a terminal loop a pass
  brings back is made a short end too (#102; the 120's loop at Eastlake /
  124th had come back as a spike).
- A street with only part-time routes is drawn from the graph too, as their
  dashed or dotted line (`n: 0`, `tier`), so it meets the streets it joins
  and moves with a divided road.

*Route accuracy* (`qa/accuracy.mjs`, `npm run check:accuracy`; #117): every
sheet's bus lines are checked against both of RTD's sources, its route layer
(the lines the sheets are drawn from) and its GTFS trip shapes. The two agree
to a metre (p99) for every route, so a difference between the map and either
is the map's. For each sheet the check reports pieces carrying a route on a
street it doesn't take, stretches of a route with no line carrying it, and how
far lines sit from their route, and fails on any fault. "Near" on a sheet is
what it draws as one street: the fold distance (`busMerge`) plus a street's
width plus 30 m. What a sheet may leave off or draw simpler, by design:
- a loop, ramp or divided road the street graph draws simpler (above), within
  250 m of the route's own street, on every sheet;
- a short end that leads nowhere, with a terminal loop too small to read as a
  ring drawn as the point where it meets its street, only while it is both
  under 25 px (a loop under 24 px across) and under 250 m on the ground
  (`busEndKeep`): a rider must see where the bus goes, so on sheets 1 and 2
  an end of 250 m or more is drawn however few pixels it is, and a ring is
  gathered to a point only while half round it is under 250 m. An end whose
  loop was drawn simpler is kept when a stop of its routes is within 320 m
  plus 250 m of it;
- a route's end led to its station's mark (within 110 m);
- two ways round a strip drawn as one street only where the way not drawn
  lies within the street drawn (the fold distance plus a street's width): a
  route is never drawn on another real street, even if keeping it on its
  own adds a small jog;
- a junction branch is kept when a shared connector and two different
  single-route legs would otherwise fold its route onto both legs, and both
  legs leave its own RTD source guide by more than 2.5 pixels; a missing guide
  leaves the ordinary strip rule unchanged. This guards the source-backed
  route 11 branch at Monaco/Leetsdale without applying a route or place rule;
- another branch is kept when both alternative streets are individually
  readable, exactly one end shares onward service with one alternative, and
  both alternatives leave the branch's source guide by more than 2.5 pixels.
  The test uses whole sides rather than how RTD cut them into edges; this
  protects the route 135 branch at Chambers/Quincy on zoom 10;
- one route's own branch is also kept where a leg of its three-sided junction
  is no longer than the slim-strip width plus one pixel: the branch lies
  within 2 pixels of its source guide, each of the two legs carries one other
  route and gets more than 2.5 pixels from that guide, and at most one end
  shares onward service with a leg. The branch is then held against the wider
  strips round the junction, and a leg route's single-route sides there may
  ease toward their source as below. This protects the route 135 branch at
  Chambers/Quincy and the route 11 branch along Mississippi at
  Monaco/Leetsdale on the widest drawing. The route 11 case is a recorded
  exception to source coverage: four neighbouring source samples (routes 10,
  3, 3L and PD) move just past the two-pixel tolerance, to at most 2.16
  pixels (decision log, 2026-12-04);
- one route's own branch is kept, not moved onto a chain of other streets,
  when it runs on none of the retained sides, those sides carry three distinct
  route sets (of one, two and two routes, one pair sharing none) and at least
  two sides leave the branch's source guide by more than 2.5 pixels. A
  neighboring single-route side may then move at most 0.15 pixels toward its
  own guide, only where no sampled point gets farther from it or drops out of
  two-pixel coverage. This protects the route 483 branch at Chambers/Pheasant
  Run on the widest drawing; the test is deliberately narrow because broader
  ones removed valid coverage elsewhere;
- a divided road drawn down its middle, and corners rounded within the fold
  distance. On sheet 4, 67% of drawn route lies on its street (within half
  its drawn width), 31% down the middle of a divided road and 2% rounded.
Anything else is a fault and is fixed at its cause, not allowed for here.

*Terminals* (`footprints.mjs`; `scripts/build-data.mjs`, `shortenAtHall`;
#82, #78): a terminal is where buses lay over — where RTD's lines end.
The build counts distinct bus lines whose GTFS last stop (either
direction, `lineEnds`) falls within 120 m of each bus-station facility
(class `BUS` or `STN`); at least three lines ending there makes it a
terminal candidate (`terminalCandidates`, `TERMINAL_MIN_LINES = 3`).
No name or drawing artefact (a dangling street end) decides it, so the
set moves with RTD's service, not with the drawing. A rail station
where buses end is not a bus terminal by this count: its shape is
already drawn as the station. Each candidate is
drawn as the hall its bus gates stand in, from
OpenStreetMap at build time (`terminalShapeOf`): its `amenity=bus_station`
hall, above or below ground; else the `public_transport=platform` +
`bus=yes` platforms at its gates; else the station building holding them;
else the building holding the most of its stops. A parking structure is
never the terminal, and at a rail station only a bus hall or bus platforms
are (the rail station is already the place). A hall above ground is a faint
fill with no edge (`bus-terminal`), one below ground a quieter fill a shade
under the land (`bus-terminal-under`; the paler wash it first had could
not be seen on the light map), from z13. A bus that boards in
a hall is drawn only as far as its edge: where its line comes to the hall,
goes away round the block and back (to and from the ramp), the stretch
between is the approach, not the route, and goes; and no line is drawn
through a hall. The halls are drawn beneath the bus lines, so a line ends
on its hall with its round end whole. A stop inside a hall is one of its
gates, shown from z17 (`stops-gate`); a stop within 80 m of a hall that no
drawn line comes within 30 m of (it stood on the approach) is shown with
the hall, not left as a dot beside nothing. Last build's halls stand in
for a station OSM doesn't answer for, with their stops marked as they
were: this folder's `terminals.geojson`, or on a fresh checkout (the daily
build) the published site's. The build says so in capitals and records it
(`halls` in meta.json: `drawn`, `fellBack`, `lost`), so OpenStreetMap not
answering never passes for a change in the place. A tap on a gate or a
stop over a hall opens that stop; elsewhere on the hall, its station. On 2026-11-11: Union Station Transit Center and Civic Center
(below ground) and Downtown Boulder.

Widths at zoom 9, 11, 13 and 16 in px, on the light ground (`#f5f3ef`,
`PALETTES.light.ground` in `public/js/sheets/style.js`); dark mode uses the
same steps from `PALETTES.dark`. A street's width is `busStreetWidth` from
`BUS_WIDTH` (style.js), and the build places lines at the same widths
(`busWide` in `scripts/lib/sheets.mjs`; `test/sheets.test.mjs` checks that the
two agree on the five sheets). Sizes run straight between the five sheets
(#155), so the columns are fractional sheet ids: z9 is 0.2 (a fifth of the way
from 8.75 to 10), z11 is 1.5, z13 is 2.5 and z16 is 4.

| Key row | Buses an hour | Ink | Width z9 / z11 / z13 / z16 | From zoom |
|---|---|---|---|---|
| Every 3 min or better | 20 or more | top | 4.06 / 5.2 / 6.5 / 8 | 0 |
| Every 4 to 5 min | 12 to 20 | top | 4.06 / 5.2 / 6.5 / 8 | 0 |
| Every 6 to 10 min | 6 to 12 | top | 3.12 / 4 / 5 / 8 | 0 |
| Every 11 to 15 min | 4 to 6 | mid | 2.23 / 2.86 / 3.57 / 5.71 | 0 |
| Every 16 to 30 min | 2 to 4 | quiet | 1 / 1.36 / 1.96 / 3.12 | 9 |
| Every 31 min or more | under 2 | quiet | 1 / 1.36 / 1.96 / 3.12 | 10.5 |
| Rush hours only (a route) | | mid, dashed | at least 1.64 / 1.9 / 2.1 / 2.6 | 11 |
| A few trips (a route) | | mid, dotted | at least 1.64 / 1.9 / 2.1 / 2.6 | 11 |

The Ink column is `busInk` (style.js): the `top`, `mid` and `quiet` OKLCh
tones in `PALETTES.busTone`, at `busHue`, the middle of the widest gap between
RTD's rail colours (so the hue follows RTD's palette, not a fixed hex). The
quiet step is a hairline on sheets 0 and 1; at the overview (sheet ids under
2, z9 and z11 here) it is drawn solid in the mid ink. An express street takes
the same width in the rose `expressInk`, an airport bus in the indigo
`airportInk`. A part-time-only street keeps its own dashed or dotted line in
the mid ink, at its class width but never under `WIDTH_FLOOR`.

Hierarchy against rail: rail is `RAIL` = 3 / 3.6 / 4.4 / 5.6 / 8 px on the
five sheets, which at these columns is 3.12 / 4 / 5 / 8. A street with a bus
every 10 minutes or better is exactly rail's width, and the busiest few
streets (a bus every 5 minutes or better) are 1.3 times rail on sheets 0 to 3
(4.06 / 5.2 / 6.5 against 3.12 / 4 / 5) and rail's width on sheet 4 (8 against
8). Rail still leads, by what width can't give: its saturated hue against the
buses' one hue, its white casing, and its place above every bus layer. The
middle step is rail over 1.4, and the quiet step is 1 px at sheets 0 and 1 and
rail over 1.6 twice from sheet 2.

The route tiers in the table above (frequent, every 30, hourly...) remain
what a route *is*, for its panel, its tag, its part-time line and the Lines
list; the map's bus lines are streets.

**Numbers.** The map must show which route is which without a tap, at the
appropriate zoom (Chris, 2026-11-10; see "What the bus lines say" under
"Objective"). It now does, from zoom 12 (`public/js/sheets/style.js`, the
`bus-number` and `bus-stack` layers, drawn only from sheet 2 — zoom 12 in
both that file's and `scripts/lib/sheets.mjs`'s `SHEETS`): beside each bus
street, on the side the build chose for that stretch, sits the list of
every route that street carries, in one row, or in two stacked rows where
one row is too long for its stretch, set clear of the line itself so no
figure is cut by it, and never laid across another street's line, so its
figures cannot read as that street's (#952). A stack's side is judged over
the whole band its rows
take, not the middle row alone, so a parallel street under either row
counts as crowding it; where neither side is clear, the list is set in its
shorter form in one row if that fits, else the street is not labelled on
that sheet and a tap gives the list. A list that leaves out routes the same
stretch carries ends in `+N`, so it never reads as the street's whole list;
a tap still gives the full list. A street carrying more than six routes is
lettered in pieces along it (#1100): each piece names up to six of them in
full, and the pieces together name every route the street carries, so no
block becomes a wall of digits and no route is left unnamed. Below zoom 12 there are no such
layers, the lines' weight says how often a bus comes, and a tap on a line
says which route it
is and where it goes. The list is tied to one street, not to one line
picked out of the lines sharing it, which is what the earlier schemes
could not do. From zoom 14 (`scripts/lib/sheets.mjs`,
`SIZES.streetNameFrom: 14`) that street's name may lead its list, and bus
streets are named beside the street from their stops, in room the numbers
left (`style.js`, `bus-street` from sheet 3). From zoom 16 each stop names
the routes that serve it. Numbers on the lines were tried three ways over a
week and pulled on 2026-11-06, when Chris's phone screenshots of downtown
showed that even the best of them could be read but not understood: a
reader could see "0 0L 83 +" and not know what it was telling them.

- *One number per frequent route, where it ran alone* (from the opening
  zoom): which routes got a number was whatever the packing left room for,
  so at the metro scale the 0L and 15L were named and the 15 and most trunks
  were not, and "FreeRide", a mile of shuttle, was named at a 30-mile view.
- *Rows of numbers knocked out of the line* ("0 • 15 • 15L +13", 11.5 to
  13): the dots read as stops, the box's outline was the color of the
  streets on the dark map, nobody can act on a count, and because every
  downtown block gains or loses a route the same three numbers sat in three
  boxes within four blocks.
- *Rows of pills, one per route, filled by tier* (from 13): the way bus maps
  number their lines, and still wrong here. Short rows are short because
  they run between intersections, so their one label sat on the
  intersection, covering the crossing line; one-way pairs (Broadway and
  Lincoln, Kalamath and Santa Fe) were labelled as two streets a block
  apart; and on the dark map a frequent pill and an every-30 pill were both
  near white, so the fill said nothing.

The scheme that passed ties every number to one street, shown from zoom
12, the zoom where a rider is choosing a bus, placed clear of the line
itself and shown to pass on the rubric's fixed views. Below that zoom a
tap says which route a line is, and no ambiguous number is drawn in its
place. Where routes share a street the build still reads the street as one
(`scripts/lib/busnames.mjs`: routes within 35 m and 25 degrees of each other
are one run, named strongest tier first, a route's per-tier stretches joined
end to end, neighbouring stretches with the same names merged); the file it
writes is not loaded by the page. The drawn streets come from
`streets.mjs`, and `scripts/lib/sheets.mjs` sets each street's routes
beside it.

**Streets by combined frequency are built** (above); the earlier plan to
count only stops both routes serve was dropped in favour of the rider's
rate, which asks only whether the buses interleave.

### By zoom level

Each bus tier fades in over about a zoom level rather than popping on.

| Zoom | Shows | Also in Live |
|---|---|---|
| Below 9 (the overview: a phone's "Whole network") | Relief (planned). Rail, with each line's letter at both ends and nothing else on it. Bus streets with a bus every 15 minutes or better, with no numbers. City names where they clear the lines. Main Interstate shields. No station marks, no FlexRide zones. | Alert marks on rail |
| 9–11.5 (phones open at about 10, laptops at about 9.4) | Station ticks from 9. The letter at each rail line's end stays until 9.75. Every-16-to-30 streets from 9, fading in. From 9.75: rail letters along the lines, in place of the ones at the ends, and the names of the stations where lines end. Streets with a bus every 31 minutes or more from 10.5. Stations are small ticks (or dots, where lines part) to 10.25, one per cluster; capsules from 11. The hub's ring from 9.75 to 11. From 11: every station's name, town names, FlexRide zones, Interstate spur and US highway shields, and part-time buses. | Train positions from 9.75, closed stations |
| 11.5–13 | Names keep off every bus line, not only the frequent ones. Main street names from 12, beside the street, where no line crosses them. Park-n-Rides and transit centers from 12.5. Bus route numbers along bus streets from 12 (see "Numbers"). | |
| 13–14.5 | Most main streets named from about 13.5. Closed stations, ring and name together, from 13. Bus-only halls are named beside them from 13 (#578). Landmarks from 14. From 14, bus streets are named beside the street, and a street's name may lead its route list. City names are gone by 13.5, towns by 14.5. | Bus positions, alert marks on bus routes |
| 14.5 and up | Smaller streets. Bus stops are loaded from zoom 14, when first needed, and drawn from 15. | Buses' route numbers, closed stops crossed out |
| 16 and up | Stop names, with the routes that serve each stop | |

### Symbols

Every symbol below is drawn once, by `addSymbol` in `public/js/symbols.js` or
by its layer's paint, and the key shows that same drawing at the size the map
draws it at its zoom (see "The key"). Nothing in the key is a second drawing.

- **Park-n-Ride:** a small slate "P" sign drawn as an icon, not a text
  square, set just up and to the left of its spot so it never covers a
  station. One size for all; the panel gives the number of spaces.
- **Line-end signs**, below zoom 9.75 only: each line's letter, alone, just
  past each end of the line. From 9.75 the letters along the line take
  over; a letter at the end beside one on the line a little way along was
  the same thing twice. No destination name: the letter says
  which line this is, and the end station is named by the same rule as any
  other station. Where the line goes is in the key, the Lines list and the
  line's panel. Lines ending together share one sign ("E R"). Where more
  than three end together (Union Station), there is no sign. The build
  picks which side of the end each sign sits on, all together: the
  arrangement that covers the least track and reaches least past the
  network's edges, with no two signs meeting at any scale from the smallest
  phone's opening view in to where signs give way. It still sizes that
  check for the wider sign with a name that the map used to draw, so
  letters have more room than they need. The page sets the letter 14 px
  from the end on that side. A phone's "Whole network" view shows every
  letter whole, from 360 px wide; its opening view is closer in and has the
  letters along the lines instead. Signs and rail letters claim their space
  first, then station names, then every other name. `meta.rail[].ends` still carries each line's end names,
  worded from the GTFS headsign without the line's own name ("W-Line Jeffco"
  becomes "Jeffco"), for the key and the Lines list.
- **Rail bullets** ride along each line from zoom 9.75, so a line can be
  named anywhere on screen, not only in the key. The build decides where
  (`lettersAlong` in `scripts/lib/sharedtrack.mjs`), once for each whole
  zoom from 10 to 16; the map shows the set for the zoom it is at (the
  zoom-10 set from 9.75, the zoom-16 set from 16 in).
  - A letter sits just past each fork (90 px), where a line leaves the
    others it shared track with: that is where the branches have to be told
    apart, and on this network, nine lines radiating from one station, it is
    the downtown view's only chance at a letter for each. Transit diagrams
    label lines at their branch points for the same reason.
  - Between the forks, letters come about every 380 px along the line,
    spread evenly: once a screen wherever the line is looked at, repeated
    occasionally (see "Where the labeling rules come from"). The 380 is the
    spacing at the middle of the zoom the set is shown for. The map can
    change sets only at a whole zoom (a filter sees the zoom as a whole
    number), and on screen the same letters are 1.4 times as far apart at
    the zoom's far end as at its middle and 0.7 times at its near end: 270
    to 540 px. A phone screen is 844 px tall and 390 wide, so a stretch of
    line as long as the screen is never lacks a letter. A new place is only
    added for a full spacing of extra track, not a half one, so a line alone
    on a stretch shorter than a spacing of track is named once, not twice
    (2026-11-08: rounding counted half a spacing over as a second place, and
    Union Station's tails, each a platform short, were named twice: a second
    B beside its first, with A, G and N between). (At 700
    the far end was 990 px: the W and the T crossed a phone with no letter.)
    A stretch with no fork is lettered from its middle out; one shorter than
    60 px gets none of its own. Until 2026-11-06 a place came up every
    100 px and a line alone took every other one, which put three C's,
    three T's or three E's on one phone screen.
  - On shared track the spacing is 380 px divided by the lines there, and
    the lines take turns: each place goes to the line whose nearest letter
    (on any stretch) is furthest away, but only among lines with no letter
    yet on this stretch, until every line on it has one (the stretch gets
    at least a place for each line, as far as they fit 28 px apart). So
    every line is named on every piece of track it shares, before any is
    named twice, and then at the same rate as a line alone. Each line's
    first letter on a stretch has `rank` 0 and the rest 1; the layer's
    `symbol-sort-key` is the rank, so where the map is short of room the
    first letters are drawn before the second ones. A line's letter claims
    its space before a station's name does (letters are placed before names
    in `lettersFirst`). A line with a letter of its own within a spacing
    (380 px) of a place counts as named there, on a neighboring stretch too:
    where branches bunch at the approach to a station (Union Station's), the
    same letter shows once, before the next station, and not twice
    (2026-11-08: the guard keeps its screen distance and gains a floor of
    200 m in metres, the whole approach a couple of branches bunch at. The
    screen rule alone, a third of a screen, left two B's 180 m apart with
    A, G and N between on the hall's approach at 16). Letters are kept
    clear of each other by
    28 px as the map shows them at the near end of their zoom (where the same
    meters are fewest pixels), not at its middle: at the middle they were 22
    px apart at the near end and the map drew one of two.
  - Each letter moves along its line, up to 60 px (120, if it must), to sit
    clear of stations (16 px) and of other letters (28 px). The map draws
    only one of two symbols that touch, so a letter placed on a station was
    a letter not drawn.
  - A line too short to have come up gets one letter mid-way along its
    longest stretch. So every line has a letter at every zoom
    (`test/sharedtrack.test.mjs`).
  - The letter sits on its own line, not on the middle of the track. The
    build gives each letter the side its line is drawn on (`sx`, `sy`, in
    line widths), and the map moves it there. On track four lines wide the
    gold G used to sit on the purple N.

  Letters are placed before station names, so lines keep their letters at
  middle zooms. A line too short to have come up anywhere gets one letter
  mid-way along its longest stretch, so every line has a letter at every
  zoom (the test above). The build can't know where the screen is, so a
  line that only clips a corner, or whose nearest letter is just off an
  edge, is covered by edge letters (below).
  Measured 2026-11-06 on a 390 × 844 phone: the opening view (zoom 10.1)
  has every line's letter once (the E twice); at 10.5 over the metro the W
  and G, which enter from the west edge, have theirs just off it; downtown
  at 12.3 every line but the N has one.

  **Edge letters** (`public/js/edgeletters.js`, layer `rail-edge-letters`,
  from the letters' zoom): after each move settles, each rail line on
  screen that has no letter drawn gets one, a little in from where it
  enters. Lines and where they run are read from what the map has drawn (the
  rail layer, and the letters drawn by `rail-bullets`), so nothing about the
  network is written into the code. Where the screen holds a line's visible
  length as several pieces, the longest takes the letter, 18 px in from the
  edge (the bullet's radius and 8 px, so it isn't clipped); a line wholly
  inside the screen with nothing to enter from gets it mid-way. Letters are
  kept 28 px from each other and from the letters already drawn: a line is
  pushed further along its track until there is room, and lines that enter
  together on shared track are done in route order so they stack the same
  way each time. The layer copies `rail-bullets` (image, text, size, offset
  by zoom, fade when a route is open) so an edge letter and an ordinary one
  look alike, and the build's `sx`/`sy` are worked out from the line's slot
  and direction on screen. It draws over other symbols (overlap allowed) but
  does not ignore placement, so station names placed after it keep clear.
  "On screen" means the part of the map no control covers: the search and Key
  cards, the Live, locate and whole-network buttons and the panel are read
  from the page, and the map less a full-width band for each of the top and
  bottom ones is where a letter counts, so a line seen only under a card gets
  none and a letter hidden under one does not name its line.
  It runs on a short debounce after `moveend`, again when the routes source
  reports its data, and on later frames until the drawing settles, only over
  the rail layer (1 to 2 ms at zoom 12 on the phone profile); it never waits
  for the map to go idle, because a slow renderer can draw frame after frame
  without ever reporting idle. A pass writes only when the letters change,
  and a letter already placed by this layer names its line, so the passes
  stop once everything on screen has one. Why not more letters in the
  build: a set is shown across a whole zoom, so the spacing runs 270 to
  540 px, and a stretch of a line under 300 px or a stub at the edge can
  fall between two (measured 2026-11-07: 16 of 20 random phone views;
  2026-12-15: 20 of 20 in light and 20 of 20 in dark with the edge pass).
- **Not running** (at the time shown): a hairline in the lightest bus gray,
  with no tag, so the network keeps its shape without claiming service.
- **Vehicles** (Live): a small rounded arrow pointing where the vehicle is
  heading. Trains in their line's color with the letter, on a thin ring of
  land color. Buses in ink (the light theme's text ink, near-white in dark)
  on a wide ring of the casing color, white in light and near-black in
  dark, 2.5 px all round, with the route number under it from zoom 14.5.
  A bus is almost always on a bus line, and in light its line is the same
  ink: with a hairline ring of land color (until 2026-11-07) an arrow on a
  frequent line read as a bump in the line, and downtown at 14 the buses on
  the 16th Street grid could not be counted. A fill other than ink was the
  other way, and was not taken: a white arrow with an ink edge is the
  station capsule's look, and the arrow should stay the strongest mark. So
  the ring is what cuts the arrow out of the line: 13.5:1 against a
  frequent line in light, 10.3:1 in dark, and wide enough to see at a
  glance.
  The body is 11 px across at 14, three times a frequent line's width. Two
  buses at one stop keep both arrows; the second number waits until they
  part. A train more than 200 m from its own line's track is drawn at 45%
  ("2. Live"). A vehicle running late says so in its panel, not on the map.
- **Alert mark** (Live): a small triangle on the line's bullet or tag, or on
  the station. It's identified by shape, never by a color that could be a rail
  line. A closed stop or station is crossed out. The exact color is settled on
  screen.
- **Highway shields:** see "Basemap".
- **Transit centers:** a rounded square with a bus glyph. Never a "T", which
  reads as the T Line.
- **FlexRide:** a light diagonal hatch with a dashed edge, never green (green
  reads as a park).
- **Outside the district:** nothing. The basemap runs on unchanged to the
  edge of the map's pannable rectangle; the network itself shows where RTD
  goes.

### Visual tokens

| Token | Value | Use |
|---|---|---|
| Ink | `#17222E` | primary text |
| Ink 2 | `#4C5A69` | secondary text |
| Ink 3 | `#7E8B98` | tertiary text, disabled |
| Rule | `#E2E7EB` | dividers |
| Surface | `#FFFFFF` | panels |
| Wash | `#F1F4F6` | pressed states, chips |
| Focus | `#1F6FEB` | keyboard focus ring |
| Live | `#E89A00` | the Live button when on, and the mark beside live times only (amber, like an LED departure sign) |

Basemap tints (light theme; `PALETTES.light` in `public/js/sheets/style.js`):
land `#f5f3ef`, water `#d3e1ec`, parks `#e7ecdf`, roads `#e9e6e0` (streets
`#ebe8e3`, freeways `#e0dcd4`), main street names `#4a4f59`.

**Type:** Overpass, a descendant of Highway Gothic, the US road-sign face.
Weights 400, 600 and 800, tabular numerals. Scale: 13, 15, 17, 22, 28 px.
The site serves the font itself (from the `@fontsource-variable/overpass`
package), with no request to Google. Map labels use Overpass too: the build
generates MapLibre glyph files from the same font (`scripts/glyphs.mjs`), so
the map and the interface share one typeface. Of general punctuation they
hold only what a label can use (spaces, dashes, quotes, the bullet, the
ellipsis and a few more); the canvas would draw the rest from another font.

**Route bullets:** rail lines are a circle with the letter; bus routes are a
pill, a rounded rectangle filled in the tier's color for routes every 30
minutes or better, outlined in the slow tiers' color for the rest. They are
the only strongly colored elements in the interface itself.

### Dark mode

The Classic map follows the system setting (`prefers-color-scheme`). The
sheets start with that setting too, and have a 44 px circular sun/moon button
in the lower-right corner. It switches the map and interface together and
remembers the reader's choice locally. Until a choice is made, system changes
recolour the open map. Theme changes preserve the view, card and picked route.
A saved choice is applied before paint, including to the loading placeholder.
The button has a stable accessible name, “Dark mode”, and reports its pressed
state; its icon and tooltip show the mode a tap will choose.

- **One palette, two themes.** Every map color, including the symbols drawn
  on canvas (tags, shields, station capsules, signs, key swatches), comes
  from `public/js/palette.js`. Every interface color is a CSS custom property
  in `app.css`, with a dark set under the media query. No color literal sits
  in a layer definition.
- **The hierarchy is the same, inverted.** On dark land (`#0E141D`) the most
  frequent buses are the brightest and thickest, with the same widths and the
  same dashes and dots as the light theme (against the light land 6.2, 4.8 and
  3.7:1, busiest to quietest; #585).
- **Buses are a hue, not white.** On a dark map, near-white lines are what
  streets look like, and a white bus grid read as a street grid: the bus up
  I-25, with the 25 shield on it, read as the freeway (V2 review). So the
  dark tiers are one periwinkle, OKLCH hue 265, lighter and stronger by
  tier: `#90AAE1`, `#7D92BE`, `#5D6C89`. Against the land 7.9, 5.9 and
  3.5:1; against a dark road (`#131A25`) 7.5, 5.6 and 3.3:1, so even the
  quietest tier stands off the street it runs on. In the light the same
  steps are `#405990`, `#556B9A`, `#6D7D9F`: against the land 6.2, 4.8 and
  3.7:1; against a light road (`#E9E6E0`) 5.5, 4.3 and 3.3:1. Every tier,
  in the bus blue and in the express rose and airport indigo drawn the same
  way, stands at least 3:1 against both the land and a road in both themes
  (#585, replacing the quiet step's 2.4:1 light and 2.8:1 dark against the
  land, under which route 120 at #13/39.9146/-105.020 read as its road, old
  #34; `test/bus-tier-contrast.test.mjs` asserts it), and each step still
  stands at least a quarter again above the one below, so the quiet step
  gained contrast without joining the frequent ones. The one-pixel hairline
  the opening sheets draw the quiet step in stays nearer the land, as
  before: there it is the whole outer street grid. The hue is the light
  theme's navy ink (hue 251) turned a little toward violet, so the two
  themes' buses are one family, and it sits in the widest gap between rail
  colors: the A's sky blue is 226 and the E's purple, lifted, 303. It is not
  amber (Live) or green (parks). Frequent buses are no longer brighter than
  the rail lines (dark lightness 0.74, where the A is 0.76 and the G 0.81), so
  rail still leads. Roads keep their dark gray and draw under every bus line,
  and a highway shield gives way to any bus line drawn ("Basemap").
- **Rail colors still come from RTD's data.** In dark, a line whose official
  color is under 4:1 against the dark land is lifted in lightness, keeping
  its hue, until it reaches 4:1 (today the E, N and T). Brighter colors are
  left alone. The rule is applied in code; no line's color is written down.
- **Text** meets 4.5:1 in both themes, each label against what it sits on
  (land, road, water, park, shield). Five light-theme labels were under it
  until 2026-11-06 (neighborhood 3.9, minor road names 4.0, shield numbers
  3.0, water names 2.8, park names 4.2) and were darkened just to the line,
  so they stay the quietest text on the map. On 2026-12-19 (#948) place
  words, street and bus-street names, water names and landmark names were
  set to clear 4.5:1 on every ground in both themes, and the hall's length
  label got its own ink and a ground halo; place words remain quieter than
  city names and transit (`test/place-label-contrast.test.mjs`).
- A chosen route's casing is the dark land color instead of white, and the
  20% fade is unchanged.
- `color-scheme` and `theme-color` metas cover both themes.

## Five sheets

**In short:** five drawings anchor the continuous map, from the whole district
to street detail. The page cuts between them and interpolates widths and type.

The five sheets are the cartographic anchors for the front page's continuous
map. The build draws the whole district at 8.75 and the network at every
whole zoom from 10 through 16. Each drawing serves from its own zoom to the
next drawing and is published as vector tiles. The camera can rest anywhere.
The page cuts between drawings and interpolates widths and type sizes. Rail
uses shared track centre lines with offsets in screen pixels, so a pack's
spacing and its station bars follow the zoom together. New stop and street
labels grow over half a zoom. Wording and sides are assigned by each drawing.

The sheets are `public/index.html`, the only deployed application. Classic is
preserved on `classic-archive` at commit
`811135ffe4230f598082667c7fda20994d1bd97d`; its source page remains at
`public/classic/index.html` on that branch. Main redirects `/classic/` and
`/classic/*` to `/`, preserving view fragments. The current page asks for
files from the site's root, including at addresses the host answers with it.

The trial remains on `zoom-154-merge` with its separate `/zoom/` entry point.
`npm run check` exercises the production page in both themes, including both
sides of drawing boundaries. Historical browser checks and renderer fixtures
live outside `public/`, under `qa/classic/`.

| Sheet | Zoom | What it adds |
|---|---|---|
| 0 | 8.75 | The whole district on one screen: every rail line and bus street, the hub and each line's far end named, the towns in RTD's district. |
| 1 | 10 | The network: rail lines whole, every bus street by how often a bus comes, the hub and line ends named. Tap a line for its routes. |
| 2 | 12 | Every station named, route numbers along bus streets. |
| 3 | 14 | Divided roads as one line, one-way pairs on their own streets, names of the main streets. |
| 4 | 16 | Every stop, buildings, platforms apart from each other. |

**Truth across zooms.** A zoomed-out drawing may leave information out, but
what it does show must not be untrue at a closer zoom. A bus line makes
claims about its route and corridor, the points it connects, its ends, its
shared streets and junctions, its branches and loops, and the routes named by
its labels. A closer drawing and the applicable GTFS shapes and trip endpoints
are evidence for checking those claims. Compare positions using a tolerance
expressed in pixels at the coarser drawing's zoom; an apparent difference
within that tolerance is not by itself a contradiction. A missing feature at
the closer zoom is not proof that the feature does not exist: check the source
data, and report missing or ambiguous evidence separately. In particular, a
geometric crossing alone does not establish a transfer or a junction, and a
shape endpoint alone does not establish that every trip terminates there.

The selected bus route is checked against its own RTD source guide after
street generalization, bridging and smoothing. Its path stays inside a
one-pixel source envelope at the drawing's zoom. Where the street drawing
leaves the envelope, the build draws the route's own source there, following
it only where one source path fits locally (source pieces are not joined
across unrelated parts), and keeps the street drawing everywhere else. Runs
and source links are emitted as separate touching pieces so a spliced line
cannot cross itself. A source link is taken only where its whole length
stays by that source. Where the source has no line near a stretch and the
route's stops are known, the street drawing stands and the stretch is
counted in the build's report (`sourceGap`), because RTD's guide has gaps
and a route's shape can stop short of a stop or loop past it; without stop
data the stretch is left out and the line breaks. With stop data, a short
tip at an end of a path also joins its neighbor so it is not a stub, and any
part left apart is tied along the route's own source. A secondary street
part wholly off the source is dropped; a route wholly off its source draws
its source paths, simplified by at most a quarter pixel, with duplicate
paths removed. A narrow out-and-back
retrace in the result is cut: it runs along ground the line already covers
and names no place the line does not reach, while a loop that encloses
ground stays. This applies to every route from the data. Visual review
remains required on the Mac.

**The whole district** (#152, #158). The page still opens at 10. The
whole-district button fits the network into the available view above the
zoom controls, with 44 px at either side. A turned phone or a resized window
fits it again if the rider has kept that view. An address can also open a
specific centre and zoom in the whole-district drawing.

- The letters under a name are held to the name in pixels, at its station
  (`held`, `px`, `em`), and drawn as a disc image the page inks with the
  line's colour (`letter-chip`). A letter set on the ground, as on the other
  sheets, drifts off its name once the sheet rests closer than it is drawn.
- It names the hub and each line's far end only: of the stations a line ends
  at, the one farthest from the hub (`nameFar`). A far end within
  `nameHubClear` (60 px) of the hub is left unnamed: the B and G lines end
  so near Union Station that their names stacked against its own, and one
  step in names them. Such a line's letter goes on the hub's name, since
  it ends there too (the B). Every far end's name carries its lines' letters in a
  row, since no letter fits on the lines at this scale; a line's letter is
  set on the line only where its far end goes unnamed. A name costs
  `nameSpill` for each pixel it reaches past the rail network's lines and
  stations, so names turn inward and the network fits the phone's width:
  Golden's name sits under its station on two rows, not 170 px west of it. Every place round
  the hub is nearer some other station than the hub at this scale, so a
  name's cost there grows with how much nearer (`nameStray` a pixel), and
  the hub's name stands where it reads as the hub's. A name set where its
  line leaves the frame pays no such cost: it names no station there. It
  stands level with that line, its arrow along it toward the end (#579),
  and the page holds it whole or not at all at the screen's edge: zooming
  in on a phone drops it — name, arrow and letters — rather than showing
  half a word past the line's drawn end. A station's own name keeps its
  built place at the boundary, as before.
- It names only the towns inside RTD's district, so Greeley and Loveland
  are not lettered over a map that doesn't reach them. The district is RTD's
  boundary layer turned from its mask into the cut-outs, with the places
  inside them that are not in the district as holes, simplified to 250 m
  (`districtShape`, about 10 KB in `sheets.json`). A town's name may stand
  to a side of its point, so Lakewood and Thornton find room between the
  lines. Denver and Aurora have none at this scale: their points sit among
  the lines, and Union Station names the centre.
- As on sheet 1, the quiet bus step is a hairline and the ground draws only
  freeways.

`qa/wholecheck.mjs <base>` checks it in a browser: framed on screens from
360 px wide to a desktop, resting where MapLibre's own fit of the frame
(32 px at the sides, 16 above and below) puts
it (and again when a phone is turned), centred to 2 px, every name and held letter the build
set drawn, towns only from the
district, + back to where the reader was, stepping out from the network's
far corners, links and their addresses, a wheel and a pinch, a tap and a
pick, the bounds put back on sheet 1, and the labels a screen reader hears.
At zoom 8.75 a pixel is about 140 m, and `npm run check:accuracy` finds bus
routes there a few pixels off their street, where streets closer than
`busMerge` are drawn as one; the other sheets are unchanged.

**Tap a route to highlight it** (#118). A tap on a street, its route numbers,
a line letter, a rail line, a station or a stop opens the card, which lists
each route there as a button. A tap on a line or a street that has only one
route picks that route at once and opens its own small card, since there is
nothing to choose between; a station or a stop keeps its own card. Picking one draws that route whole and every
other street and line faded; the same button, or a tap on empty ground,
clears it. A picked bus route is one ink and one weight from end to end (the
sheet's rail width, near-black in the light, near-white in the dark, no rail
line's hue) on a rim of ground, so it reads as one line however many streets
it takes; picking a line shows all its stops at every zoom, and place names step off
it rather than cut it. It is drawn from the route's own line on each sheet,
which the build composes from the street pieces the route takes
(`scripts/lib/routeline.mjs`): pieces whose ends meet are joined, gaps up to
`SIZES.pickBridge` closed, the main path taken end to end, a second street
kept only where it stands more than `SIZES.pickApart` off the main path (so a
one-way pair the sheet can't tell apart is one line, and an end loop stays),
dead ends shorter than `SIZES.pickStub` dropped, and every path smoothed over
`SIZES.pickSmooth` px, so a jog between near streets is a bend, not a stair
step, with round ends. The smoothing moves the line off its street by under
a line's width; check:accuracy measures the street pieces, which stay true,
and the smoothing is the only tolerance the picked line gets. No station
name sits on a picked bus route: where a route runs under a name, the build
gives the name (and its row of line letters) a second place off that route,
which shows only while that route is picked; where there is no such place
that reads as its own station's, the picked line runs on under a tight halo
round the lettering, and the name's row of line letters steps aside while
that route is picked, so the line reads unbroken and the name printed over
it. A picked route's card is two short lines: its number's chip and RTD's
name for it, then its two ends and how often it runs, all from the directory
(`pickCard`). While a route is picked, other lines' letters on their lines
are not drawn, since one on shared track would sit on the picked line; the
small letters beside station names stay. A picked rail line keeps its
own colour and its stations' bars; the other stations fade, and only half as
far while a bus is picked, so the places a bus passes still read. What is
faded is inked nearer the ground, not made see-through, so overlapping
pieces show no darker knots. Ground, streets' names and place names stay as
they are. The pick is MapLibre global state (`bus`, `rail`) that each sheet's
layers read, so it holds on every sheet and through zooms with no tile made
again (`public/js/sheets/style.js`, `pick.js`).

If the settled view has a picked bus but its composed line did not draw, the
map highlights that bus's matching street pieces already in the drawing on
screen (#288). The composed geometry takes precedence whenever it draws.

How it is built:

- **One procedure, run once per sheet.** `scripts/lib/sheets.mjs` draws a
  sheet from the build's own files (`routes`, `streets`, `stations`) and
  writes `sheet-<n>.geojson`. Its rules are sizes in phone pixels, so the same
  rule gives a different drawing at each scale. No rule names a place, a
  line or a sheet.
- **The build decides where things go; the page only inks them.** Rail pieces
  are joined into whole lines and set side by side; a station is one white bar
  across the lines that stop there; each line's letter sits where the line
  runs alone, or among its neighbours where it shares track for a long way;
  each station's name goes on the clearest side of its mark. A second track
  of the same line is not drawn, the shared track is rounded before lines are
  set beside it so a pack turns as one (lines on one track share one rounded
  track, and a line leaves it at the fork, not before), and a line ends square at its last
  station. A bend that moves the track less than about two thirds of a
  line's width (a line and its gap) is too small to draw on that sheet: the
  track is drawn straight through it, the station bars with it, and it
  arrives at its end the way it was heading. A turn that moves it further
  keeps its place, so the same S-bend that is gone on sheet 1 is drawn on
  sheet 2. Where a line at the side of a pack ends, it just stops: the lines
  beside it carry straight on in the places they had, until the lines on
  their track next change. They do not move over to the middle of the track
  as they do on the main map. Where a line in the middle of a pack ends, the
  lines either side close up. Track that runs on past a station no farther than a walk (600 m),
  with none of the line's stations beyond it, is tail track: the line ends
  at that station's bar. A line never ends at a station while another of
  its stations lies beyond, however little track is left. On the first sheet the hub and line ends are named large and other
  stations small, where a name has open ground.
- **Drawn, not traced.** Where the true position of a thing makes an ugly
  drawing, the drawing wins by a few pixels. A station bar is square across
  its lines. The platforms of one station where lines end are drawn parallel,
  and each ending line is led into its bar in a smooth curve so it arrives
  square. The curve never reaches back to the line's station before: there
  the line is where its track is, under that station's bar. Lines that end at one bar coming in from either side meet back to
  back on it, each set centred: that bar is drawn about half again as thick,
  with a thin divider down its middle, so the sets read as one station's two
  platforms and not as lines running through. Where two or more lines end
  together at a bar, no letter can sit on a line near it, so the station's
  name carries their letters in a small group beside it (a row beneath it
  where that is clear, else the clearest side that a phone can show), in
  balanced rows of at most four, each chip spaced by its disc as drawn, rim
  included: each side's lines
  together, by letter, the side with the first letter leading (a list, read
  as one, not the order the lines lie across the bar); a bar far from the station's first is named again with
  its own lines, and a near one puts its letters on the first name. A hall
  long enough is lettered down its length with what it is ("Bus concourse"
  where the data says underground, "Bus station" otherwise), and street
  names give way to it. From zoom 13 (the zoom-13 drawing, the earliest the
  whole-zoom redraw allows) a bus station that is not a rail
  station's (Civic Center, Downtown Boulder) is named beside its hall, as a
  station is, on whichever side has room once the route numbers are
  placed (#578; below 13 the hall stays unnamed). A place that shares a station's name is not
  lettered twice where that station stands at it (within 2 km); a station of the same name
  elsewhere is another place, and the town keeps its name (#1147). Places are named by rank: cities and towns on
  sheets 1 and 2, a city's neighbourhoods on 3 and 4 (its own statistical
  neighbourhoods before smaller ones), the most important first. A place's
  name gives way to rail, line letters and station names, but not to bus
  streets: it sits over them on its halo, and route numbers give way to it.
  The largest cities (Denver, Boulder, Aurora by the tiles' rank) are set a
  size up and a step clearer than the busiest bus street. A register entry
  ("... Historic District") is not a place name and is not set.
  From sheet 3 a bus street is named from its stops: the street most of
  the stops its routes serve along it give (RTD names a stop "Colfax Ave &
  Hudson St"; a stop that leaves the kind off, "Colfax & Elati", counts for
  the same street, and the name is set in its full form, so a sheet names a
  street one way), set beside the street like its route list, in a quieter
  grey, on a stretch no list is on, about once a screen (on sheet 4 a little
  more often than a phone is wide, so a street across the screen is named
  on it). Where a list's block holds both, the street's name leads the list
  ("Colfax  15, 15L"), the name in the names' grey; otherwise the name takes
  a stretch of its own, half a line of type clear of any list, sliding along
  its street to the nearest stretch between stop rings (which keep lettering
  off them) and inside one of the page's tiles (MapLibre may drop a label
  across a tile's edge). Route lists are placed first, and a list a name
  leads stays in its block, so a name never costs one. The streets between bus streets
  keep the ground map's names, shortened ("W 13th Ave"), on the centreline,
  at about 3:1. A ground-map name for a street one of our labels names on
  the screen (a bus street's name, a list it leads, a picked route's label)
  is hidden while that label shows, so a street is not named twice. Lines that end over a bus station's hall end at the
  wall they come in through, with their bar on it, not at a point inside the
  room. A corner of bus streets beside a hall's wall sits on the wall. A
  street's weight is its own buses'. Where streets gather into one (a
  street with more routes than a street it meets, every one of that
  street's among them, when those buses have no other street to take at
  the corner), the one they make is no lighter than any of them; each is
  judged by its own weight, so a weight is never handed on down a route
  from street to street. A stop whose
  ring would sit half under a rail line is not ringed. The two halves of a divided road are one straight line down the
  middle. A short break in a bus street between two ends that share a route
  is bridged, where the guide of a route they share runs between them: a
  loop's far side is not bridged across the block it goes round. A line weight holds for a few blocks: a short stretch takes the
  weight of the longer stretch of the same routes it runs into, so one
  service is never dashes of different weights. Where the list of routes
  changes the service does, and a short stretch is never drawn heavier than
  its own buses by a street of other routes: a heavy street does not run on
  past the corner its routes turn at. (A tick a few pixels long may lose
  its weight to the pale street it ends, and a blip between two stretches
  that agree takes theirs.) A run a tick long (under 14 px) that leaves a
  street at least as wide and ends at a fork of streets all drawn at most
  half its width takes the weight of the widest of them: on the opening
  sheet, where the quiet step is a hairline, a frequent piece between a
  corridor's corner and a fork of hourly streets read as a stub ending in
  nothing; now the corner reads as the fork it is. A short end that leads nowhere (under 25 px from its
  loose end to the first corner where streets part, however many pieces it
  is in, and under 250 m) is left off; this is the one thing not drawn.
  A turnaround loop too small to read as a ring is drawn as the point where
  its streets meet, and a street that runs straight through that point
  stays straight: the point is on it, not beside it. A turnaround drawn as
  a loop too slim to see into is one street out to its far end. Its way out
  and way back are paired by nearness, not by distance along each, so a way
  back that wanders a little longer still lies on the way out; the loop
  opens only where the two lie six pixels apart for more than eighteen, and
  a shorter bulge is drawn through.
  A street whose loose end stops a short walk (110 m) from a rail
  station's mark, heading for it, is led on to the mark: a route that turns
  round at a station ends at the station, not in the open beside it. Where
  the street reaches the mark past its end, it is led inside the bar to the
  outer line the bar crosses, half a pitch in, so the line still meets the
  capsule at the closing zooms of a drawing's band (#586).
  Routes that turn into a station are drawn reaching it on every drawing
  (#308). The rules above judge a turn into a station's bays by its length
  on the sheet, so on a wider sheet it passed for a barb or too small a
  ring, and the street it left seemed to drive past the station. Each
  station a drawing marks is held against RTD's streets: where one of its
  bus routes passes a stop of that route within 250 m of the station (the
  street within 60 m of the stop) at least 5 px and 30 m nearer than
  anything the drawing shows of the route, the way there from the drawn
  line is added from RTD's geometry, simplified to 2 px so a bay loop's
  wiggles don't smudge, no heavier than its lightest stretch or than the
  drawn line it leaves. The busiest ways are added first, so a quieter one
  is cut back to where it leaves them. Only parts that stand clear of the
  lines already drawn (6 px at their farthest) are added, so nothing is
  doubled into a braid, and nothing is added into a bus station's hall.
  Close in, where 5 px is only a few metres of a bay, the 30 m holds, so
  no scrap hangs off a loop already drawn. Under 5 px of gain, as at
  Southmoor on zoom 11, the line is left as it is.
  An end at a bus station's hall is not led on: that is where its buses go.
  A last stop behind a line's end (more than 100° round from the way the
  line ends, where the line ran on past it round a loop drawn simpler) is
  not led back to, which would double the line back on itself: the line is
  cut to end level with the stop, and an end already on its mark is not led
  on to the next stop.
  A station name written "A/B" or "A @ B" is set as "A / B" on two lines.
  Where a full name would sit on lines or stand off from its mark, common
  words take their usual short forms ("Stn", "Ave", "Ctr", "Jct") if the
  shorter name sits better; a name with room is written out. A name beside
  its bar is level with it, the letters of lines that end there hanging
  below. A name is never nearer another station's bar than its own, and
  never level with another bar close by (or in line above or below it)
  unless it is level or in line with its own: it
  moves, is set in one row, or (where not every station is named) is left
  off. A name that cannot sit right beside its bar stands off only as far
  as it must, in small steps. Where every line at a bar ends and the station before stands closer
  than the name is tall, the name goes beyond the end of the line, the way
  the line was heading: beside the bar it would stand beside that station
  too.
  `public/js/sheets/style.js` is a table of colours and widths per sheet.
  The build's six bus classes are drawn as three steps: a bus every 10
  minutes or better, every 15, and every 30 or less often (more steps than
  three don't read as steps). A street with a bus every 10 minutes is as
  wide as the sheet's rail, never wider: wider bands made downtown, where
  every street is frequent, a heavy mat. The very busiest, a bus every
  5 minutes or better (the build's two top classes: Colfax, the 16th Street
  shuttle, and a few downtown blocks where many routes share a street), are
  a size up on sheets 1 to 3: 1.3 times rail's width, band and spine with
  them. They are a few streets, not a district (about an eighth of the bus
  ink downtown on sheet 3), so they read as the spine without making the
  mat. Sheet 4 keeps them at rail's width, under a stop's ring.
  Bus streets are one blue, in the hue RTD's rail colours leave free: the
  middle of the widest gap their hues leave round the OKLCh colour wheel
  (greys don't count), worked out by the page from the line colours in
  `sheets.json`, so a new line colour moves the blue with no change here.
  Today it is about 265°, at least 38° from every line. The steps are
  lighter and a little stronger in the dark, darker in the light (OKLCh
  lightness and chroma per step in `PALETTES`). A frequent street (a bus
  every 15 minutes or better) is a tint: a pale band of the blue at the
  street's width, laid over the ground as a mixed colour (not see-through,
  so crossings show no knot), with a spine of the step's ink down the
  middle, 0.42 of the band's width (0.45 for a bus every 15 minutes, whose
  band is paler). A quiet street is a plain line in its ink. Each step
  stands at least a quarter again above the one below in contrast with the
  ground, so 15, 10 and 5 minutes read in order. The quiet step is the
  sheet's rail width over 1.6 twice, and on the opening sheet a one-pixel
  hairline, nearer the ground: there it is the whole outer street grid, and
  the sheet's job is where service is frequent, so the grid sits back. The
  middle step is rail's width over 1.4. The quietest reads clearly in both
  themes (in the dark, where a thin line of light reads faint, more so).
  Rail reads first by its colour and width: every rail line has at least
  10% more contrast with the ground than the busiest band, and the spine
  is under half a band, thinner than any rail line. Rail's own inks are
  set as before, at least 15% above the contrast the busiest bus street
  had when bus streets were grey (`railFloor`).
  The page takes each line's colour from RTD's data (the build lists them
  in `sheets.json`) and, where one is too dim for that, lifts it in the dark
  (lighter, same hue, keeping its share of the most chroma that hue can
  have, so deep red lifts to a bright red, not salmon) or, in the light, darkens it by at most a shade; a
  colour that would need more (lime, gold, orange, sky blue on cream) keeps
  RTD's colour and gets a thin casing of itself, darker. Pure white is for
  station marks. A stop's ring on sheet 4 is wider than the busiest street.
  A bus line ends plainly, with its own round end: no ring or other mark
  (#309, 2026-12-04). Where it ends (no other street, rail station or bus
  station's hall meets it) and a stop of one of its routes is within 320 m,
  it is still led on to that stop, and lines that end at one stop, or at
  stops a few pixels apart (gates either side of a highway), meet at one
  point. An end with none of its stops that near is a spur in the data, and
  the run back to the street it leaves is not drawn when it is shorter than
  1.6 km. Stop and station symbols are unchanged. Where a street ends at a
  station on the rail it crosses, the line is not given the pass-under gap
  there: the station's mark already covers the crossing, and the halo's gap
  would leave the line short of the mark it ends at (#586).
- **The express** (the Flatiron Flyer, FF) is drawn in rose. Which routes
  get it follows RTD's route category: the routes in the service category
  RTD files the FF under in its routes layer, read by the build
  (`expressRoutes` and `EXPRESS_CATEGORY` in `scripts/lib/sheets.mjs`),
  never a list of routes. Today that is the FF alone; the 15 and 15L and
  RTD's regional routes stay regular buses. The map calls it an express
  (Chris), never by RTD's category name. A street the FF runs on is marked
  `express` and drawn exactly as any bus street of its frequency (the same
  band and spine, or plain line on a quieter stretch, the same widths,
  steps and order among the buses, the same plain end), with only the hue
  changed: rose (OKLCh hue 355°) in place of the blue, at the same
  lightness and chroma. No casing and no station dots: it is a bus, not a
  rail line (Chris: a rail-like drawing "looks too much like a rail line,
  and not like the 15"). The rose is at least 30° from every rail hue
  (clear of the purple N and E lines and the red T line, never red), and
  rail stands above its band as above the blue's. It fades with the bus
  streets when another route is picked; a tap says "Express" on the card.
  Two marks say it is special: where it runs often, a thin pale dashed line
  down its spine, highway style; and along it, every 160 to 320 px by
  sheet, a small slanted shield (a lozenge) in its rose on a rim of ground,
  carrying the route's name from RTD's data ("FF"). A quiet stretch keeps
  the plain line, so it never looks more frequent than it is.
- **Airport buses** are drawn the same way in indigo, with a plane. Which
  routes follows RTD's route category for its airport buses (SkyRide, read
  by the build: `airportRoutes` and `AIRPORT_CATEGORY` in
  `scripts/lib/sheets.mjs`), never a list; today that is the AB and AT.
  Their streets are marked `airport` and drawn as any bus street of their
  frequency in indigo (OKLCh hue 278° for the frequent steps, `AIRPORT` in
  `style.js`): between the bus blue and the E Line's purple, a little
  stronger than the blue so the colour shows on a quiet line, and lifted a
  little lighter so it tells from the E Line in the light theme. The quiet
  step is a thin plain line with no band, spine or dash to strengthen it,
  so its tone is set apart: its hue is derived from RTD's rail colours at
  every build — the bus hue warmed 5° toward the violet rail hue bounding
  the widest gap between rail hues, never within 25° of it — and in the
  dark it sits a little darker (OKLab L −0.02), where a violet rail ink
  is lifted toward its lightness. A quiet airport street, a part-time
  (`tier: peak`) one included, then stands clear of every drawn rail line
  where they meet (the screen check's E~bus-c60-airport-tier-peak finding,
  dark at drawings 2 and 2.5, measured 13.6 CIEDE2000 before and 17.5
  after), brighter than the detector's thresholds in normal and
  colour-vision-simulated sight, with its 3:1 contrast against ground and
  road kept. No line or route is named: the hue follows whatever rail
  colours RTD gives. Never light blue: that is the A Line, the airport
  train. Where it runs often it gets the same dashed spine as
  the express; one small plane seen from above, nose along the line, on a
  disc of ground, marks each continuous stretch the sheet draws. The build
  puts it on a straight clear of stops and bends, where airport routes meet
  if they do, else beside the most airport stops (never a route list), so
  DIA gets one mark and a long corridor does not repeat its plane. Where an
  airport bus shares a street with the
  express, they are two lines side by side, as rail lines are (#346): the
  express (with its shields and the street's other routes) stays where it
  is, and the airport buses ride beside it, a rail gap of ground away, in
  their own indigo with their planes. Each line's width comes from its own
  frequency in RTD's schedule, and neither is drawn wider than the street it
  splits. Which streets pair follows from the data, never a corridor list.
  Ink buses sharing a street, one box of numbers per street and ink buses
  under rail are unchanged. The express alone (a coloured named service) is
  drawn again over rail from the third sheet (zoom 12) on a rim of ground,
  below the stations, so it runs on to its station's mark instead of
  vanishing under the tracks (#348); further out it stays under rail, where
  drawn over it made a knot across the rail fan. A tap says "Airport bus", never RTD's
  category name. The shields and planes are placed before the labels, so
  labels and stop names keep clear of them, and they never stack.
- **Every route is drawn.** A bus street too short to read at a sheet's scale
  takes the weight of the street it joins; none is dropped for tidiness.
  Streets too close to tell apart at a sheet's scale are drawn as one street
  that carries the routes of both, only along the stretch where they run
  together: where one turns away, the other goes on with its own routes
  alone (Chris saw the AT drawn far down a street it never takes).
  `test/sheets.test.mjs` holds the rules.
- **Bus stations are rooms.** Where buses go indoors (the halls in
  `terminals.geojson`) RTD's route lines stop at the door. A hall at least
  five pixels wide on a sheet is drawn as a quiet filled shape, a shade off
  both the ground and the buildings round it in either theme, edged in a
  line that reads against it, under the streets and stops. From the zoom-12
  drawing (the first that serves 12.5) a hall that is a real room on the
  ground — at least ten metres across, its area over its longest reach — is
  drawn however few pixels wide it is there: transit centers from 12.5
  ("By zoom level"), and a room under five pixels wide at zoom 12 is still
  the place its streets end at (#568). The stops the build
  counted as the station's are not ringed, nor are stops only trains call at:
  the hall and the bar stand for them. Its shape is a squared room:
  the tightest rectangle round the surveyed outline, along its own lie,
  brought in until it covers the same ground. A street whose loose end is
  within ten pixels of a hall's wall is drawn onto the wall without
  the wander or gentle hook of its last few yards: it carries straight on
  to the wall, or turns square onto it, whichever bends it less. No street
  is drawn inside a hall:
  one that runs in stops at the wall, and one that runs on through the room
  is cut at both walls, so the room reads whole. A street that only clips a
  corner or edge of a hall (less than ten pixels of it inside) stays as it is.
- **More fudges for a clean bus drawing.** A loose end with a street of the
  same route a short walk away (110 m) is led to it, so a turnaround is a
  closed shape. Where two ways between the same corners enclose a strip
  under six pixels wide, the quietest side is not drawn and the sides drawn
  beside it carry its routes: a route that leaves a street and rejoins it a
  block later is no longer a notch. A route is carried only where its own
  RTD line runs beside the kept side too: one that came onto the strip from
  an earlier merge and never runs there is not carried on (#1213). A short
  side that only crosses the strip
  runs beside none, so its routes go on from its corners and are never drawn
  round the strip. A short stretch takes the weight of the busier longer
  street it runs into, not merely the longer one.
- **Streets meet at corners.** Before any of those rules run, every place
  two streets meet is made a corner both share: where one ends on the
  middle of another, where two cross, and where an end stops within a few
  pixels of a street (the end is led onto the street; the street does not
  bend to it). Nearby ends of identical routes and frequency keep their
  join when welding pulls them farther apart than a corner can reach.
  The join is restored after rings and strips are tidied, so closing a gap
  cannot make that cleanup move other routes to a different street. It
  meets the final ends and stays within the source corridor of every route
  it carries. Rings, strips and stubs are then judged between real
  corners. A strip is thin when its area over its length is under six
  pixels and it is at least three times as long as wide, so a small square
  block between streets that carry on past it is kept. Of a strip's sides
  the quietest goes, then one no street runs straight through. Two streets
  side by side tied by short links are one street. The same street said
  twice between two corners is drawn once. Where a street's two halves come
  into a cross street at corners a few pixels apart (under three slim
  widths), carry straight on across from each other, share a route and are
  at least as busy as the cross street between, the corners are one, half
  way: the link is not drawn and each half runs straight into it, without
  the hook of its last stretch. Along a street that nothing else meets, a stretch
  a class apart from the rest and shorter than a ring (32 pixels) takes the
  weight of the longer stretch beside it; a longer one is a real change of
  service and stays.
  A street that carries straight on through its corners and strays no more
  than two and a half pixels from a straight line is drawn on that line,
  its corners with it, and the streets that meet it there move their ends
  the same few pixels: no gentle bend either side of a cross street. A real
  bend strays farther and stays. The longest streets are set first.
  Where a street turns at a corner, the two pieces that carry on most nearly
  straight are rounded into each other over a few pixels (3 on sheet 1 up to
  9 on sheet 4), as a pen would take the turn, and a third street meeting
  them there ends on the curve; each street's own bends are smoothed over
  half that, so a curve has no facets. A street that carries straight on, or
  a corner where four or more meet, is left.
  Where two streets run between the same two corners and one bows well out
  past the other (a turnaround, out one way and back the other), the bow is
  drawn as one smooth curve that leaves each corner the way the street does
  and reaches as far out as it did: the route data along it bulges and
  pinches. The bow gives way to rail: where it would run against a line or a
  station's bar it is drawn tighter, down to half its reach, until it stands
  a line's width clear. The curve only smooths the street: it is drawn only
  where it stays within a street's width of it all the way, both ways. A
  loop round blocks is not a bow and keeps its own path, unless its own path
  runs against rail: rail is drawn wider than its track, so a turnaround
  beside a station is covered by it. Then the loop is drawn as the widest
  sweep that stands clear of the rail, or the one that stands clearest, as
  long as it stays within that clearance of the street. Its stops follow it.
  At Union Station's light rail this draws the 15 and FreeRide loop beside the
  E Line on sheet 4 and slims it to the concourse on sheet 3.
- **A stop's ring sits on its street.** The streets are drawn, not traced,
  so a stop at its true place can sit beside its line or between two. Each
  ring is moved to the nearest point of the nearest street, within two
  merge-widths or 100 m (`stopReach`), whichever is farther, that carries
  one of its routes, so a stop in a station's bay or set back from the road
  still sits on its line; stops that land ring on ring
  (the two sides of one street) are one ring with the routes of both. Two
  stops the same way round that land ring on ring but are not one stop (a
  station's Gate A and Gate B) are rings in a row along their street, each
  with its own name and routes. On a
  free route (one RTD names free: the FreeRide and the MetroRide), a stop
  each way either side of a crossing (two stops RTD names for the same
  crossing, on the same street with the same routes, 50 m apart or less)
  is one ring between them, at the crossing: the FreeRide's pair at every
  block. Other routes keep both rings.
- **A stop no trip calls at is not drawn.** RTD's stops layer can still
  name a route that no longer serves a stop (Ward Rd & W 61st Ave names the
  52). A stop the GTFS feed knows but no trip on the build's typical days
  calls at is left out of the build; one the feed doesn't know is kept. If
  the layer and the feed stop sharing ids, nothing is dropped and the build
  says so.
- **A line's curve into its last bar starts from the station**, fourteen
  pitches back along the line, not from the end of any tail track.
- **A hall is drawn over the streets that end on it**, so each ends flat on
  the wall.
- **Route numbers are said once, not every block.** A street is cut at every
  corner and each piece's list differs a little from the next. Pieces that
  carry straight on from each other are one street, and along it neighbours
  with the same list are one run. A label is the run's whole list, in one
  order everywhere (numbers by value, then names): never part of a list and
  a count of the rest. A run long enough for its list is labelled, the
  longest first, none closer than a sheet's spacing (170, 240 and 320
  pixels on sheets 2 to 4); the label sits within one block where a block
  holds it and runs on across cross streets only where none does. Nor is a
  number said twice within a phone's screen (390 px): a list is left off
  where every route it names is already named by a list that near it, so
  downtown's one-way pairs and parallel streets do not each repeat the same
  numbers (2026-12-15, lettering audit F6). A run too
  short for its list in one row has it in two, stacked beside the street
  and turned the way it runs, where the street is straight for their
  length. Where routes join and leave a street block by block and no run
  of one list holds it, the label runs on across runs and lists every
  route on the stretch it is lettered along, grown from the longest
  unlabelled run one run at a time, taking the neighbour that adds the
  fewest routes, in one row where the street can hold it and two stacked
  only where it can't. A street too short even for that is not labelled on
  that sheet, and a tap gives the list anywhere.
  Where RTD letters a street's stops ("... [ X Stop ]", 15th and 17th
  downtown), a bus stops only at its letter's stops, so a stop serves one
  group, not the whole list. There the routes are said once in a table, not
  along the street. Streets whose lettered stops share a letter and a route
  are one table (a one-way pair), titled with their names ("15th & 17th
  St"), with a row for each letter: the letter in a small square in that
  letter's own colour, then its routes, spaced, no commas. The colours go by
  row (slate, rust and green, `GROUP_INK`; a fourth row takes the first
  again), the same on the streets, on the stops and in the card, so a
  stop is matched to its row by colour as well as by its small letter. The
  table is a key on the screen, not a plate on the map (#198): from sheet 2,
  whenever one of the lettered stops is on the screen, it sits in a corner of
  the screen, a small card in the controls' style with the title in capitals
  and a row for each letter. Of the four corners (top left and right under
  the top edge, bottom left and right above the sheet and theme buttons) it
  takes one clear of the lettered stops and of the open card, keeps it while
  it stays clear, and otherwise moves to the clear corner covering the least
  of what a rider would lose under it, in this order: a place or station name,
  a Live alert mark (a closed stop's X first) or a rail line's letter, then a
  route-number list — the numbers a rider acts on (Principle 1) — then the
  network lines. Each is scored by what is actually drawn: a name the key's
  own keep-out has dropped is counted from its source box, and a route list
  held off by that keep-out from its own glyphs' tight box (centred and lifted
  as the page sets them, no pad grown round the street's run, which scored a
  clear corner as covered at Union, gate 484), so either still counts against
  its corner and sends the key moving when the map stops; a rail letter needs
  no source box, as its layer draws over collision and the key's keep-out
  cannot suppress it (#431). A corner
  covering none beats any corner covering some, and if every clear corner
  covers one the least-covering corner is taken and the key stays on screen.
  Only the key moves: names, route lists, alert marks and vehicles are never
  shifted or hidden for it. While the map moves it
  stays where it is and fades out if its corner comes over a stop or the
  stops leave the screen; once the map stops it fades in again, moved if
  need be. A tap opens the full table on
  the card, and the key goes while that card is open. A picked route is
  marked in its row: its number as the card's pressed chip, its letter's
  square ringed. The build gives each sheet's lettered stops' places in
  sheets.json (`groups`). On sheet 3
  the route lists along those streets are gone, and each lettered stop
  shows its letter on its street, in the table's square in its colour with a
  thin rim of ground, centred on the line at the stop's place as a rail
  line's letter sits on its line, so the street reads X Y Z block by block
  and matches the key. A square keeps off cross streets, rail, route
  numbers and names, moving along its street within its block as little as
  it must, and two that would touch both stay, moved apart: none is
  dropped. On sheet 2 the lettered streets carry no letters and no numbers;
  the key says what they are. On sheet 4 each lettered stop shows
  its letter in a small square in its colour in place of its ring. A tap on these streets, a
  lettered stop or the key lists the routes by letter. Routes on those
  streets that stop at no lettered stop are still listed along the street.
  The numbers are set just beside their street, a pixel and a half clear of
  its ink, never on it: on the line, the street shows between the figures
  and a comma reads as a dash.
  Nor on a stop: on sheet 4 each stop's ring keeps lettering off it.
  Nor on the street beside it: where another street runs within the
  figures' reach on one side (the other half of a one-way pair), they go on
  the other side, and a block crowded both sides leaves its label to another
  block of the street. A block is labelled only if it is longer than its
  figures and four pixels of air at each end, so a number never overruns
  the cross streets at its ends.
- **Lines change place gently.** Where a line joins or leaves a pack, the
  others slide to their new places over about 26 pixels each side, so the
  lines beside one that ends do not jog at its last station.
- **Continuous zoom changes the build as well as the page.** Each sheet's
  layers show for a band of zooms around its own. The zoom trial (#154)
  showed that drawing between sheets is not a page step alone. The build
  sets rail lines side by side at one zoom's pixel scale, so the zoomable
  map draws rail once for every two zooms and the page sets the space
  between lines. Each drawing places its lettering fresh, so the build plans
  lettering across zooms. The plan is #129. (Corrected 2026-11-27; until
  then this said the change was the page's alone.)
- **One lettering plan.** `npm run build:sheets` writes
  `public/data/lettering-plan.json` beside the sheets (#234, #156): every station
  name, station letter, line letter, hall name, bus-street name and route list
  once, with what it says, where its ink sits, its angle and size, the drawings
  it shows on, and the label it took over from if any. Each label's ink box,
  measured from the same glyph files the page loads, is the room it takes. The
  build carries labels from the widest drawing inward, rank by rank: an old
  label keeps its ground before a new one of its rank, a label missing from the
  fresh drawing stays while its room is clear, and a split route list hands
  over to its detailed successor. If a route list or street name's old and fresh
  places are both blocked, it tries the nearest clear place along its own
  alignment, alternating directions and going no farther than its own length
  (or 48 px for a short list); it never moves across the street. Every move is
  recorded with its collision. `npm run check:plan` reads the plan: no two
  labels' ink may overlap on a drawing, and a label on one drawing must be on
  the next within 2 px and no shorter unless the plan records why, as the
  consistency proposal sets out. A route list takes over from a street name
  only if its heading shows that name. A street name that goes with no such
  successor is a loss: the check accepts it only where the drawing's own record
  of the names it carried says it gave that name up there, and lists each one
  with its place and reason. On the five sheets, fresh placement leaves 125
  overlapping pairs and 3,181 unexplained zoom changes; the carried plan has no
  overlaps, unexplained changes or labels that go with nothing taking over.
  Nothing on the page reads it yet (#158).
- **Sizes run between the sheets; switches are zooms (#155).** Every size
  that has a value per sheet runs straight from one sheet's value to the
  next, so a drawing at one of today's five zooms is exactly today's drawing,
  and `drawSheet` takes any zoom from 8.75 to 16 without a sheet number.
  Each "which sheet" test is the zoom at which the thing comes in. Street
  merging is held in ground metres, not sheet pixels, so it only shrinks as
  the map zooms in: two streets drawn apart at one zoom are never joined
  again at a closer one.
- **A divided road is one line out to zoom 16 (#81, #240).** From zoom 14,
  the sheet draws the joined street graph as well; sheet 3 used to draw both
  carriageways. At 41st / Fox the I-25 express braid and its crossing ramps
  are gone, and the doubled bus ink on sheet 3 falls from 276.4 to 183.4 km
  (express 38.6 to 16.7 km; small loops 75 to 54). Broadway and Lincoln and
  the downtown one-way pairs stay two lines: they are different streets, not
  two carriageways of one.

## Interface

**In short:** one calm map, a few 44 px controls, panels that explain what was
tapped, search, and shareable links.

**Clean, at the quality of the best product design,** in this site's own
look rather than anyone else's: nothing on screen without a job, a few
controls all the same size (44 px), solid white with soft depth instead of
borders, and one typeface. The map
fills the screen; there is no title bar or tagline.

The controls:

- **Live** is the one labeled button, because it's the one that changes what
  the map means. Off, it's white with the word "Live". On, it fills with the
  live mark and the age of the positions ("Live, just now"), never a clock
  time (see "2. Live").
- **The key** is a button with an icon (a thick rail-colored line with a
  white station circle over a shorter, thinner ink line), the word "Key" and
  the time the map shows ("Weekdays, 9am to 3pm"). It opens on demand, and is
  open by default only on wide screens. It folds to its button while a panel
  is open.
- **Zoom:** touch screens get no zoom buttons, because people pinch.
- **Locate me** is an arrow that fills blue once it has found you, and you're
  a blue dot with a white ring. If it finds you outside RTD's area, the map
  stays where it was and says "You're outside RTD's area, so the map stayed
  here."
- **Whole network** is a button on the bottom row, to the left of Locate
  me, with four arrows pointing out, that zooms out to all of the network.
  On a phone it is the way to Boulder and Longmont from the opening view, so
  it opens with its words beside the arrows, then after five seconds folds
  to the arrows alone (its name stays for screen readers), leaving the
  corner clear. It hides while the whole network is on screen, where it
  would do nothing.
- **North up, flat.** The map can't be rotated or tilted, by drag, touch or
  keyboard, and a bearing or pitch in a link's hash is dropped. A rotated map
  had no way back, because there is no compass.
- **Bounds.** The map can't be panned far outside RTD's area: the routes'
  bounds plus a margin.
- **Map credits** sit in a small tab in the corner.

### Layout

Phone: full-screen map, with search at the top and the key under it, with
Live at the right of the key's row. A bottom sheet appears only when
something is open.

```
┌───────────────────────────┐
│ [⌕ Search lines, places | Lines] │
│ [key]            [● Live] │
│                           │
│           map             │
│                           │
│ (i)                  [➤]  │  credits, locate me
└───────────────────────────┘

after a tap:
├───────────────────────────┤
│ ───                       │  drag handle
│ Colfax & Pearl  stop 12345│
│ [15] Downtown     4 min ● │
│ [15] Aurora      11 min ● │
└───────────────────────────┘
```

The search bar is the top row, with a "Lines" button at its right end. The
sheet has three heights: peek (120 px), half, and full, measured from below
the search bar and key. It opens at a height that fits its content, up to
half. Drag or tap the handle (a 44 px touch target) to move between them.

Desktop (768 px and wider): search sits at the top left, 380 px wide, with
the key's button under it. The sheet becomes a card on the left, 380 px
wide, floating over the map under both.

Tab order from page load: search, Lines, the key, the map, then the map
controls. The map's accessible name says how to open things without a
pointer: "To open a route or place, use Search or Lines." Safari's Tab key
skips buttons and links by default, so every button and link gets an
explicit `tabindex="0"` as it's added to the page (`tabbable.js`); the order
is then the same in Safari, Firefox and Chrome.

One panel replaces popups. Esc closes it. Focus moves to the panel's title
when it opens and returns to where it was when it closes. Motion is reduced
when the user prefers it.

### Opening state

Live is off. Where the map opens is the first of these that applies:

1. **A shared link** opens on what it shares, and nothing moves it.
2. **Your location, if the browser already allows it.** The map opens on
   you at zoom 13.5 (about a 20-minute walk each way), with your blue dot.
   The bus lines around you are numbered from zoom 12, so at 13.5 they
   already carry their routes beside the street (see "Bus routes",
   "Numbers"). The page never asks for your location
   on load: it checks the permission, and only an existing "allowed" counts.
   If you've started using the map before the position arrives, or you're
   outside RTD's area, the map stays where it is and says nothing. Safari on
   iPhone mostly answers "ask" unless the site is set to Allow, so most
   iPhones get the next case.
3. **Phones open on the middle of the service:** the box that holds the
   middle 60% of weekday service (trips times distance) east to west and
   north to south, worked out by the build from RTD's data
   (`scripts/lib/core.mjs`, `meta.bounds.core`). Today that is central
   Denver and west Aurora, about Wadsworth to Peoria, at about zoom 10: close
   enough to tell stations apart and read their names. It is framed between
   the search bar and key above and the buttons below.
4. **Wider screens open on the opening view, fitted to the screen.** The
   same opening drawing a phone gets, zoomed out only as far as a short
   screen needs so the network's southern end clears the bottom controls
   (never further out than the whole network). The Key stays one tap away
   on its button rather than opening with the map. A phone keeps the
   opening sheet's zoom unchanged. Why not the whole network at about 9.4:
   [docs/decisions/2026-12-22-1110-opening-widths.md](docs/decisions/2026-12-22-1110-opening-widths.md).

**Whole network** is one tap from any of these. On a phone it frames the
full-strength network with 36 px of room each side for the names of the
places at its ends (Boulder), at about zoom 8.5, which is the overview: lines
and letters, no station marks (see "By zoom level").

Short screens (under 500 px tall) are framed like phones; on a phone held
sideways the map is framed beside the search bar and key, not under them.

Why not the whole network on a phone: at zoom 8.4 it put every station,
ten line-end signs and the Union Station sign in a strip a third of the
screen tall. Stations were a
few pixels apart, the signs and city names covered the lines, and nothing
could be read or tapped accurately. The whole-network overview answers "what
shape is the system"; someone on a phone is more often asking about a place.

Known limits: the service-weighted box reaches north to Thornton, so the top
third of a phone's opening view is the N line alone. Union Station has no
name in a phone's opening view: its name has nowhere clear of the lines
that meet there until about zoom 12.

- **Returning visitors** open where they left off, with Live as they left it.
  Someone who rides with Live on gets it back.

### What the opening view tells you

Without a card or a caption, the first screen answers:

- **What the network is:** every line in view, drawn by how often it comes.
- **What each line is:** rail letters along the lines. Bus lines are not
  numbered at this zoom (from 12 they are; see "Bus routes", "Numbers").
- **Where the stations are, and what they're called.**
- **Where things are:** city and town names, kept quiet and off the lines.
- **That there's more:** the "Whole network" button.
- **How to see right now:** the Live button.

### One tap model

- Tap a vehicle (Live): vehicle details.
- Tap a station: the station, trains first. When it's closed, "Closed: no
  trains this week" (or the return date) comes first. Then buses, then
  parking.
- Tap a stop: the stop ("Stop 17731 · Southbound"), then only the routes that
  stop there.
- Tap a Park-n-Ride or transit center: the station if one is within 300 m;
  otherwise its own panel, with the spaces and the routes at stops within
  400 m.
- Tap an alert mark (Live): the alert.
- Tap a rail letter or a line-end sign: that line.
- Tap on or near lines: "Routes here", strongest first.
- Tap a FlexRide zone: a FlexRide panel, or the last row of a list when lines
  are there too.
- Tap anywhere else: "From here" for that spot (not built yet). A tap on
  nothing closes the panel.

Routes are opened from a list (Routes here, a station, search, Lines), from
their tag or letter, or by tapping near the line.

### Search

Search finds routes (by number, letter or name), rail stations, Park-n-Rides,
transit centers, landmarks, areas, street intersections, and bus stops (by
name or stop number). It does not find street addresses yet. Results are a
short list, at most eight, grouped as Routes, Stations, Places, and Bus stops;
a place's row says what it is (Park-n-Ride, transit center, landmark or area).
An area is built from the base map's own district names: directional parts
sharing a core that RTD's data also names ("Upper Downtown" and "Lower
Downtown", and the landmark "Downtown Aquarium") become a place named for the
core and its nearby city ("Downtown Denver"), found by the shared core
("Downtown") as well (#1007). Two street
names joined by "and" or "&" are a corner: a stop or place matches only when
both streets are in its name, in either order, with St/Ave/Blvd and
directions optional and a number matching only itself (17th is never 16th);
when no stop is at the corner, the nearest stops are offered and said to be
nearest, never shown as the corner (#966). An
exact route number comes first; trains come before buses on a tie. A route
shown by its timetable name is also found by RTD's map code for it ("BOND"
finds the Bound). When the
words typed are a station's or Park-n-Ride's whole name, that group leads,
so "Union Station" is the station, then the lines that go there. A station
typed by part of its name leads the lines and buses matched no better, and a
route matched better than the station still leads it (#549); a place whose
name starts with the typing leads a station that only has the word later, and
an area found by its whole shared name leads a place that only starts with
that word ("Downtown" leads with Downtown Denver, then Downtown Aquarium,
#965, #1007). Choosing a
result moves the map there and opens its panel. An empty result says so in
plain words.

It works by keyboard: the arrow keys move through results, Enter opens one,
Esc closes the list, and a screen reader hears how many results there are.
The stops file (1.5 MB) loads when the search box is first used, never at
page load; so do the search scripts.

A Park-n-Ride or transit center within 300 m of a rail station is found as
that station. A station's platforms are not listed as bus stops. A stop
number is matched from its third digit, so "15" is route 15 and "157" starts
stop numbers.

On today's sheets (#238) a route result steps to the closest sheet that
shows all of the route and picks it, as a tap on it does. A station or a
Park-n-Ride is shown on the first sheet at zoom 13 or closer, and a bus stop
on the first sheet that draws stops; the place is ringed until the next tap,
because the finger did not choose it. The card is the one a tap opens. A
stop's card adds its stop number, a Park-n-Ride's the routes at stops within
400 m, and a landmark's the rail station nearest it and the routes at that
station and at stops within 400 m.

Search is its own code, apart from the map (`public/js/search/`): `find.js`
holds the matching and the order, with no page in it, and `box.js` the box
and its list. Neither reads anything of the sheets. What happens when a
result is chosen is one function the map hands to it (`goTo` in
`public/js/sheets/main.js`), the only part the zoomable map replaces
(`test/search-find.test.mjs` fails if either file names the sheets).

### Highlight, don't list

Opening a route draws it over a white casing, fades everything else to about
20% (with MapLibre global state), and labels its two ends. The end labels
claim their space, so a city name beneath one gives way. Each stretch keeps
its own tier's color and dash. The panel shows one route at a time; a list of
20 routes in a popup is never the answer. On phones the panel is the bottom
sheet; on desktop it is the left panel. The map's opening view and every
"fit to route" leaves room for the panel, so the panel never covers what it
describes.

### Route panel wording

The headline is the midday figure with "weekdays, 9am to 3pm" beside it.
Where there is no midday interval, it comes from the periods the route
actually runs in, at the least frequent of them ("Every 10 min at rush
hours", "Every 12 min in the morning peak"), and a route with no interval
anywhere gives its trip count rather than "A few trips a day": the headline
never understates a route that runs often in one period (#1210).
Under it are Weekdays, Saturday and Sunday rows. First and last trip go on a
separate line, never beside the midday figure: the old popup read "Every 10
min midday on weekdays, 3:12am to 1:19am", which looked like a span of
frequency. When a route's stretches differ, a note lists them and the rows
say "here" for the stretch under the finger. A stretch with no weekday
service reads "No weekday service here; runs Saturday and Sunday". The panel
ends with a link to RTD's timetable.

On today's sheets (#162, #22) the panel is folded under the picked route's
card: the card keeps its two lines (the chip and name, then the ends and the
midday figure), and a row under them, "Times through the week", opens the
panel in place. Open or shut, it stays that way for the next route. Each row
says its own hours ("Weekdays, 6 to 9am", "Saturday, 9am to 3pm"), which
come from the build, never from the page. The rows are for the whole route:
the stretch note and "here" are not on the sheets, since which stretch is
under the finger is the drawing's to say. Data built before a row existed
leaves that row out.

When the feed's last date is past (#1198), the card says the schedule may be
out of date, with the date it runs to (`meta.json`'s feed end), under its
hint and above the fold: the frequency rows would otherwise read as current.
The comparison uses the device's date, since the route panel knows no time
zone.

The panel's words are their own code (`public/js/panel/route.js`): it takes
a route's directory entry and returns the rows, with no page and nothing of
the sheets in it (`test/panel-route.test.mjs` fails if it names them). The
sheets' page only puts it on its card.

Where a bus goes is read from its signs (GTFS `trip_headsign`), most common
first, without the route's number, "free" and any "via ...", and with RTD's
short forms spelled out (Stn, Ctr, PnR). An end at a rail station takes the
station's name. Words every direction's sign begins with that are not part
of any RTD station or facility name are the service's name, not a place, and
are dropped: the FreeRide's signs read "Free MallRide Civic Center" and
"Free MallRide Union Station" (RTD's old name for it), so it goes to Civic
Center and Union Station. Route 37's "40th & Airport" and "40th & Colorado"
share "40th &", which names places, so both stay whole.

### Stations lead with trains

A station's panel starts with its rail lines (bullet, where each goes, how
often), then the buses that stop there, then parking. An unserved station
says so first ("No train service right now" or "Trains return Nov 23").

### Lines list

A "Lines" button at the right of the search bar opens every rail line and
bus route in the panel, grouped as in the key (trains, then each bus tier),
so any route can be opened without finding it on the map. Each row opens
that route, and Back returns to the same row in the list. The search box
finds a route by number or name, so the list has no filter of its own. It is
also the keyboard path to every route.

### Shareable links

The URL reflects what's open (`#route=15`, `#station=…`, `#here=lat,lon`) and
when (`#at=sunday`, `#at=2026-11-27T18:00`, `#live`) in the older design;
on today's sheets it is the address below, so any view can be
shared or bookmarked.

The address is the share link (#14). It holds the current fractional zoom,
centre, open station and picked route, such as
`#14.35/39.72264/-104.99487/bus/ART` or
`#16/39.75360/-105.00067/station/89`. The station is named by RTD's id,
not its name, which can change; a route picked on an open station card
follows it (`…/station/89/bus/15`). The page rewrites it in place when
movement ends, a card opens or closes, or a route is picked. What the rider
opens over the map (a card, the search results, the Key, Go or Live) is one
history entry, so Back closes it and keeps the view; with nothing open, Back
leaves the page as before (#1139). Opening it restores the same view and the
optional station or route card, without moving the view. Closing the card
clears it. A plain visit keeps its plain address until the view changes. An
id the build does not know says so on a card, naming it.
An address that names no view or a centre off the map opens the default
view. Routes removed from the build are dropped from old links. A mode other
than Network follows the view as `?mode=live` or `?mode=go` (#400); Go's rider
position is never written. The chosen time (#11) follows beside it as
`?time=sunday` (or `?mode=live&time=sunday` under Live), weekday daytime
writing nothing; picking a time rewrites only that part, never the centre.

### Link preview

A link to the site shows the title "RTD system map", the page's description
and a picture (`public/og.png`, 1200x630): central Denver on sheet 2 in the
dark theme, the rail lines fanning out from Union Station past Ball Arena and
Empower Field, with the buttons and credit hidden. An old classic link
redirects to the front page, so it shows the same picture.
The build retakes the sheets' picture each time, from the site it just built
(`scripts/poster-build.mjs` runs `scripts/og-image.mjs`), and gives the
`og:image` link the picture's hash as `?v=`, so apps that keep a preview by
its address fetch the new one. `node scripts/og-image.mjs` makes it again by
hand from the live site. The browser tab says
"RTD system map", and the sheets' credit line says the map is unofficial.

### Printable card and slide

For meetings and public comment, the build makes a small handout card and the
same design as a slide (#188). Both carry the map's name, its address
(`map.chrisfnicholson.com`), a QR code that opens it, and a picture of the map.

- The card is 4 by 6 inches, printed on the light theme's ground so it uses
  little ink. Its map picture is a still of central Denver, the address is
  large enough to copy, and its QR code sits in a white 4-module quiet zone.
- `public/share/card-sheet.pdf` puts two cards on a US Letter sheet with crop
  marks, for printing at home. `public/share/card.pdf` is the single card for
  a print shop, and `public/share/slide.pdf` is a 16:9 slide in the dark theme
  used by the link preview.
- `scripts/card.mjs` draws them from the site just built, so the map picture
  is the drawing that goes live with it. The address comes from the page's
  `og:url`, the picture is centred on `sheets.json`'s hub, and the QR code is
  made by `scripts/lib/qrcode.mjs`; the card's address, routes and stations are
  not written into its code. `scripts/poster-build.mjs` runs it after the icons, and
  `npm run build:card` runs it by hand.
- The QR code is version 3-M, dark on white, and is checked by decoding the
  printed PDFs back to the map's address. A change to the card is approved by
  Chris before it is shared (the issue's done-when).

### The key

Always one tap away. The closed key is a button: its icon, the word "Key",
and the time the lines show ("Weekdays, 9am to 3pm"; later "Sunday, 9am to
3pm" or "Live, next 90 minutes"). The time is worded from `window` in
`meta.json`. Open, it lists:

- A one-line "An unofficial map of RTD buses and trains."
- **Buses:** how often a bus comes along a street, every route counted
  (`meta.classes`: only the classes the network has), each row a swatch of
  the street layer itself at its width, the busiest first; then "Rush hours
  only" and "A few trips", the part-time route lines. There is no row for
  tier `none`.
- **Trains:** each rail line with its bullet, where it goes ("A to Airport"),
  and a "How often" column.
- **On the map:** Rail station; the hub ("Union Station, where the most
  lines meet", its name from the data) while its ring is drawn; "Closed: no
  trains this week"; Park-n-Ride; Transit center; Bus stop, when zoomed in
  close; "FlexRide: book a ride in this area".
- **Live**, only while Live is on: a train (the first rail line's arrow) and
  a bus, each "zoom in to see them" below the zoom their layer starts at,
  and the dot on the Live pill in words: fresh (pulsing, positions up to
  `STALE_S` old, 2 min), stale (dimmed and still, nothing newer), off
  (gray). The words are `dotStates` in `public/js/age.js`. The alert mark
  joins this list when alerts are drawn.

**The key draws nothing of its own.** Every mark in it is the map's: a
station, sign or vehicle is the map's image (`addSymbol`, by the same id the
layer asks for), shown at the size its layer draws it at the map's zoom now
(the layer's `icon-size`, worked out for that zoom by `public/js/evaluate.js`
from the layer definition itself, so no size is typed twice). A closed
station and a bus stop are drawn from their circle layer's paint, FlexRide
from its fill's hatch and its edge's dash, and
each bus row's swatch is its layer's own width, color, dash and cap at zoom
13 (the street layer for the classes, the part-time layers for the rest). The station row follows the zoom: below 9, "Rail stations: zoom in
to see them"; from 9 to 11 the tick or dot for a one-line station and for
one across the most lines (both picked from the data); from where the
capsule is at least half crossfaded in (10.625), the capsules. The hub's
row is there only while its ring is at least half drawn (9.8 to 10.625).
Marks that arrive only closer in (closed stations, signs, stops, FlexRide)
are shown as they first look once faded in, since the row says what they
are. The key's marks are drawn again
when it opens, when the zoom settles while it is open, on a theme change,
and when Live turns on or off. Each image has an alt naming the mark ("Small
tick across the lines", "Train arrow"). The key's button icon and the rail
bullets in the Trains list are the interface's own, not marks on the map.
- A note: not affiliated with RTD, and when the data was updated.

On the production sheets map the same promise, in its own form (#492,
2026-12-13): a Key button above the theme button opens a panel listing, for
the drawing on screen, first how often buses come (the busiest streets first,
each swatch the street layer's band, spine and ink at that drawing), then
trains (the solid line, the letter bubble, the station tick or dot), the
express shield and airport plane with their pale dashed spine, route numbers
by a street, a bus hall, and lettered stops. Stop rings join on sheet 4
(zoom 16), and the part-time dashes are shown at every drawing, where they
are drawn — close in as well as far out, so a part-time street (and a snapped
part-time excursion on its all-day street) never reads as an all-day line
(#82). Every swatch is taken from `public/js/sheets/style.js`'s
constants (`public/js/sheets/key.js` builds the rows), so the key cannot
drift from the map. The stop-group box (#198) is separate and unchanged.

Other times are a secondary, opt-in feature under the title (#11, built
2026-12-14; decided 2026-12-13, #233): a line naming the time the lines are
drawn for ("Showing Sunday, 9am to 3pm", hours from the build's windows)
and four picks — Weekday daytime, Weekday evenings, Saturday, Sunday —
reader-picked, never switching to now on its own. Picking one redraws the
streets at that time (each street carries its measured class there; a
street with no bus then is a faint hairline, a few trips then the dotted
part-time line far out) and writes `?time=` in the address. While Live is
on the picks sleep and the line reads "Live, next 90 minutes"; Live off
brings the chosen time back. A day and time you pick is not built.

It shows what a symbol means, not statistics about it: no route counts.
Rows appear only when the data has that thing (the closed-station row only
when a station is closed). It has no layer toggles: Live is the one switch
that changes what the map shows. When it scrolls, the title stays put and a
"More below" hint shows.

### While it loads

The page shows the map's frame, the key, and a quiet "Loading the
network…" line at once; transit lines draw as soon as they arrive, even
before every basemap tile is in. The attribution is a small "i" button on
phones, not a full-width bar.

The shipped MapLibre 6.19.0 bundles use class static blocks, which Safari
on iOS first supported in 16.4.
[WebKit release notes](https://webkit.org/blog/13966/webkit-features-in-safari-16-4/).

If the map's startup module fails, the loading sketch stops and the status
line says so. A parse error means the browser is too old to run the map, so
the line asks the rider to update their device or open the map on a newer
one. A browser with no WebGL (or one whose WebGL context creation fails,
MapLibre's `GPUInitializationError`) gets a different message (#548): the map
needs WebGL (graphics acceleration), and a reload will not give it one, so
the line says to turn on hardware acceleration, update the browser or open
the map in another browser, and links to RTD's own schedules on RTD's site,
which still work there. Any other failure asks the rider to reload, as does
a WebGL context lost mid-session: the browser had WebGL, MapLibre tries to
restore the context, and the reload advice shows until it does. The choice
follows the failure itself, never the user-agent version, so it covers any
browser too old to parse the bundle, not only older iOS. A different vendor
build for iOS 15 would still need device verification (#275).

## Installed on a phone

**In short:** a web page that from the second launch feels like an app, with
no native build and no app store.

The site is a web page and stays one. On a phone it should be
indistinguishable from an app from the second launch onward, and everything
here is reachable from a URL: no app store, no native build, no Mac.

Nothing here asks for a change to what V3 is building. It is the layer around
it: how the page is installed, what it stops doing that only browsers do, and
the three things a device can tell a transit map held in the hand.

### Added to the Home Screen

From iOS 26, every site added to the Home Screen opens as a web app, with
Safari's chrome gone and no manifest required. The site ships a manifest
anyway, because it decides the icon and the name instead of leaving them to
the browser, and because Android and older iPhones still need one.

- `display: standalone`, `start_url` the map, and `background_color` the map's
  own land color, so the launch shows one color instead of white and then
  gray. Both themes, following "Dark mode".
- An `apple-touch-icon` beside the manifest's icons, because it is how iOS
  picks an icon rather than photographing the page.
- The icon is the map itself: a square of the map as drawn, nothing hidden
  but the page's buttons, centred on the hub (sheets.json `hub`, Union
  Station) on sheet 2 in the dark theme, with Union Station, its line letters,
  Auraria and downtown's streets. `scripts/icons.mjs` crops it in the build,
  after the loading pictures, so a redrawn map redraws its icon. The maskable
  icon is a wider square shrunk to fit, so a launcher's circle keeps the
  station. The favicon is the same square at 32 pixels.
- `theme-color` per theme, and a translucent status bar, so the map runs under
  it.

Installing is what makes the offline caching in "Quality floor" and milestone
6 dependable rather than lucky. Safari deletes a site's service worker, caches
and databases after seven days of browser use without a visit. A Home Screen
web app is not part of Safari: it counts its own days, and they reset whenever
it is opened. So the offline map survives a week of not riding only once
installed.

iOS gives a page no way to offer the install. So the page never asks on a
first visit; on a later visit it offers once, in one line, and never again
once dismissed.

### Nothing that reads as a browser

Each of these is a tell that the thing in your hand is a web page, and each
one goes:

- No rubber-band bounce and no pull-to-refresh: `overscroll-behavior: none`
  (iOS 16).
- No gray flash on every tap: `-webkit-tap-highlight-color: transparent`.
- No long-press callout or selection on the controls, while panel text stays
  selectable, because stop numbers and addresses get copied.
- No wait for a second tap: `touch-action: manipulation` on buttons.
- No page zoom when the search field takes focus: inputs at 16px or more.
- Heights in `dvh` rather than `vh` (iOS 15.4), so nothing shifts as the
  browser's toolbars collapse.

Page zoom itself stays. `user-scalable=no` would remove the last tell and take
the quality floor's WCAG AA with it.

### Back closes what's open

The back gesture is the test of whether this reads as an app. If opening a
station and swiping back leaves the site, it is a web page; if it closes the
station, it is an app. An installed web app has no toolbar but keeps the
gesture, so this matters most once the chrome is gone.

The panel already exists (V2 step 5, `public/js/panel.js` and `select.js`).
What it needs is a history entry per opened thing and `popstate` to close it.
The state to push is the one "Shareable links" defines — `#route=15`,
`#station=…`, `#here=…` — which V3 step 11 writes anyway. Done together, a
shared link and the back gesture are one mechanism instead of two, and neither
costs the other anything. The page then owns the whole hash, the map view
included, which means taking it over from MapLibre's `hash` option
(`public/js/main.js:157`); that only ever replaced history entries, so panning
never filled the back stack and never will.

### The panel follows the thumb

The panel tracks the finger, keeps its velocity when released, snaps to its
heights, and resists past the ends. A panel that jumps between heights is the
loudest tell left once the ones above are gone. Content changing inside it (a
station, then one of its routes) uses a view transition where there is one
(iOS 18), and nothing animates for a reader who prefers reduced motion.

### While you're holding it

- **The screen stays awake while Live is on,** and only then, and only while
  the tab is visible, beside the live updates that already stop when it isn't.
  A rider watching the next train should not have the screen dim at them.
  Screen Wake Lock works in Home Screen web apps from iOS 18.4, and Live is
  already remembered between visits, so this follows the pill.
- **Which way you're facing.** Where the device reports a heading, the locate
  dot gets a cone for it, so coming up out of a station tells you which way
  you are pointed — the objective's "sense of place", at street level. An
  enhancement, never a dependency: heading asks for a permission of its own,
  iOS support is partial, and the sensors vary.
- **The keyboard never covers the panel.** Search exists (added 2026-11-06),
  and on a phone its keyboard takes half the screen. The panel is held above
  it using the visual viewport, not the layout viewport.

### What a web app cannot do here

Worth stating so that no plan rests on it: no widget, no Live Activity, no
Siri, no background location, and no work in the background at all, since
Background Sync has never shipped in Safari. The Home Screen icon has no
long-press actions, because manifest shortcuts are not supported on iOS. And
there is no haptic feedback: Safari has no vibration API, and the switch trick
that produced one is a hack that newer iOS reportedly closed.

Push notifications are the exception: they do work, for installed web apps,
from iOS 16.4, with badging and without an Apple Developer membership. They
are deferred, not ruled out. See "Open questions".

## Voice

**In short:** use riders' words, always say when, and never mix live service
with scheduled service.

- Name things the way riders do: "Every 10 min", "Rush hours only", "No
  Sunday service". Never "headway" or "runboard".
- Say when. In Live, "Every 10 min now", "Not running now, starts 5:12am",
  "No more trips today". On the full map, "Every 15 min, weekdays 9 to 3".
- Tell live from scheduled. A live departure is a countdown with the live
  mark ("4 min"); a scheduled one is a clock time ("9:41pm").
- Sentence case everywhere. No all-caps labels.
- Errors say what happened and what to do: "Live positions aren't loading.
  Showing the schedule." The map keeps working either way.
- Footer on every view: "Not affiliated with RTD. Data from RTD's public map
  and GTFS feeds."

## Quality floor

**In short:** the minimum for a change to be done: accurate, readable and
smooth on a phone, in both themes, and working offline.

- **Stable names:** a sheet keeps the station-name positions chosen by the
  build while it is panned. Screen edges and controls crop the drawing;
  they do not trigger alternate positions or abbreviations. Place names
  have a fixed centre anchor. `qa/labels.mjs` compares label pixels at the
  same world positions before and after pans on every sheet.
- **A picked route looks right:** `qa/pickcheck.mjs` picks every bus and
  rail route on every sheet and counts gaps in the picked line, stubs under
  a stub's length beside the rest of the line (a route drawn whole as one
  short part is listed as small, not counted), self-overlap, turns sharper than a set angle over a
  short run, station names over the picked line, and a pick link that does
  not frame the whole route. Each fault count is 0, or each remaining case
  is explained in #117. The browser report also records cropped names as
  information; cropping at screen edges and controls is expected while
  panning a fixed drawing.
- **Smooth in use:** once the map is up, it never makes a rider wait
  (Principle 2). The benchmark is the departures map Chris uses: each bus
  there is a page element that slides with the map, so a pan runs none of its
  code. This map must feel at least as smooth.
  - Nothing we run is tied to the camera while it moves. Live and Go draw
    every vehicle they know about in the map's own layers, off screen too, so
    panning onto a bus finds it already there. Choosing what to draw from the
    view and redrawing after each pan is not allowed. Anything that depends
    on zoom (a marker's size, which marker) is a style expression, not code
    run on `move`.
  - A Live or Go refresh (every 5 s) costs under one frame (16 ms) of
    main-thread time with the CPU slowed 4x, and one timer drives both, so
    the map redraws once per update.
  - During a pan or zoom no task of ours runs over 50 ms (the browser's own
    "long task"); once it stops, the settling work stays under one frame.
  - Entering a mode settles in one camera move.
  - The buses keep moving while the map is panned or zoomed (Chris,
    2026-12-12: "I think the buses should move while you're panning, if
    that's possible, to do well"). Each feed update lands at once, in the
  middle of a gesture too; nothing waits for the map to stop. A vehicle
  jumps to its newly reported position: no glide, tween or easing between
  two reported positions, for any vehicle, on or off screen (Chris,
  2026-12-12: artificial movement misrepresents where the vehicle really
  is; Principle 1). "Smooth in use" means the map answers the rider's
  fingers smoothly, not that vehicles animate.
  - Measured by the interaction check (#471): phone size, CPU slowed 4x, the
    Mac's GPU; scripted pans and zooms in Network, Live and Go downtown, a
    minute of refreshes, and entering Go. It reports long tasks, dropped
    frames, each refresh's cost, and whether vehicles moved during a pan. A change to Live, Go, panning, zooming or
    the modes runs it before merging; a result over budget fails.
- **Speed:** a usable map in under 2 seconds on a mid-range phone over
  typical 4G (170 ms latency, 9 Mbps, a 4x slower CPU), with slow 4G (150 ms,
  1.6 Mbps) as a stretch. Measured 2026-11-05 on a 390 px phone: line-end
  signs on screen at 1.5 s and rail at 1.7 s, settled at 2.4 s; on slow 4G,
  rail at 5.5 s. The opening view downloads about 760 KB, which alone takes
  nearly 4 s at 1.6 Mbps. Load data for interactions (trips, stop names) only
  when needed. Pause live updates when the tab is hidden. How:
  - The page loads only `meta.json` (a few KB: bounds, rail lines, counts)
    before creating the map. The key is built from it.
  - Map layers are added as soon as the style is parsed, not on the map's
    `load` event, which waits for every basemap tile.
  - GeoJSON is passed to MapLibre by URL, so it downloads and parses in the
    map's worker, off the main thread.
  - Bus stops (the largest file) load only when the map first reaches zoom
    14, and are drawn from 15. The shared-street labels (`busnames`) are
    built but have not been loaded by the page since 2026-11-06.
  - `directory.json` (every route's ends, hours and stations) loads after
    the first draw, since it's only needed once something is tapped.
  - The schedule summary loads after the map first draws, and a route's
    timetable only when its panel opens. Live feeds are fetched only while
    Live is on (or a stop panel is open) and the tab is visible.
  - The sheets are cut into vector tiles when the site is published
    (`scripts/tiles.mjs`, `public/tiles/sheet-N/`), by the same library and
    options MapLibre used to cut their GeoJSON on the phone, so the drawing
    is the same to the pixel and the phone only reads tiles: no sheet's
    whole file is downloaded, parsed and indexed (sheet 4's was 4.85 MB).
    Each sheet has tiles only at the zoom it is drawn from. A list in a
    feature (a label's offset) can't go in a tile, so it goes in as its
    text and the style looks it up in `sheets.json` (`lists`). An address
    naming a route checks it against the routes `sheets.json` lists.
    Every tile, the sheets' and the ground's, comes from the site itself and
    is fetched by the page (`addProtocol`), so the service worker sees it.
    After integer tile rounding, the build omits consecutive equal vertices
    from bus and rail strokes and picked route lines (#193), just as
    MapLibre's line parser does. Solid rail paths also omit exactly collinear
    interior points that continue in the same direction: endpoints, bends,
    reversals and separate parts stay put, with no tolerance or precision
    change. Bus paths retain their collinear points because they carry dashes
    and along-line symbols. All properties, features and separate label paths
    are retained. Rail and bus collision reservations, shields and plane
    symbols are included in the before/after pixel checks.
    Its HTML asks at once for the modules, `meta.json` and `sheets.json`,
    and a script in its head fetches the opening view's tiles, which the
    poster names (`data-early`), before the map is made. The glyphs the opening view letters
    with are fetched by a script at the top of its head and handed to the
    map (`addProtocol`), not preloaded: on an iPhone Safari appeared to fetch
    the preloaded glyphs again when the map asked, so they came last and the
    opening view waited for them. The glyphs are served as protobuf so
    Cloudflare compresses them (`public/_headers`). Measured 2026-11-12 on slow 4G (390 px phone, 4x
    CPU): drawn at 5.9 s, was 8.9 s; opening view settled at 6.5 s, was 12 s.
  - The opening requests only the visible drawing's tiles, except a whole-district
    opening also prepares its first local drawing for lettering coverage during
    a fast cold zoom. Opening preload
    responses are shared by all their sources, with a separate transferable
    buffer for each consumer. The page stages nearby drawings' tiles in
    MapLibre while the camera moves, as soon as their tile zooms can cover
    the view. The first-visit offline handoff reads tiles only from the HTTP
    cache; an absent entry waits for a later controlled request.
    At a drawing boundary, the outgoing lines and labels stay together until
    the incoming transit and streets cover the viewport. Only one drawing
    contributes transit, streets and label placement in a frame. If a fast move outgrows the
    previous drawing's coverage, the page can use a coarser covering drawing
    while the preferred tiles arrive. Pinch and scroll leave the camera at
    their resulting zoom. The plus and minus buttons ease by one level, up to
    the camera limits. A separate button fits the whole district.
  - MapLibre builds a GL program for each kind of layer and each mix of
    paint values that are fixed for the layer or vary by feature, and
    building them holds up the first drawing. Every line, circle and symbol
    layer gives its colour, width and opacity per feature, with the same
    values, so the opening needs 10 programs, not 17 (`style.js`, SAME).
  - MapLibre's stylesheet doesn't hold up the first paint: the page uses
    none of its controls, and the placeholder covers the map until it is drawn.
  - The Overpass font swaps in when it arrives; until then "Loading…" is in
    the phone's own font, not hidden.
  - Each sheet's route lines (a route's whole path, drawn only for a picked bus route) are tiles
    of their own, `routes-N`, whose layers show from the first pick, or at the opening when the
    address picks a bus route (#193). They were about 40% of every sheet's bytes.
  - While it loads, the sheets page shows RTD's rail lines on the map's
    ground, each in its own colour (as the map draws it in that theme) and
    where the map will draw it on the opening view, with the "Loading…"
    line at the top. The whole network is visible at first paint. Its ink
    builds once from the hub, each run timed by its distance from the hub,
    and settles into a finished drawing before MapLibre starts (#261). The
    finished lines and loading label hold until the map has drawn that view
    (or the rider moves off it); then the sketch fades and the map lands on
    the same lines. With reduced motion the lines are whole and still from
    first paint and the sketch clears immediately when the map is ready.
    The sketch is part of the page (an inline SVG of
    about 14 KB, 4 KB compressed), so it is on screen with the first
    bytes and asks for nothing: the map's downloads have the whole
    connection from the start (#222). `scripts/sketch.mjs` writes it from
    the built rail lines, the opening view and the map's colour rule
    (`railInk`), as part of the build's picture step; the publish check
    fails if it is not of the built lines. A link to another view gets the
    line on plain ground. The build no longer takes loading pictures of
    the opening view (the page stopped asking for them in #249; stopped
    writing them in #250): `scripts/poster.mjs` still records the opening
    view and its tile zooms (`data-view`, `data-early`), the drawing
    programs, and the drawing and ground fingerprints the publish check reads.
  - MapLibre and the Overpass font are served from the site itself: no extra
    connections to a CDN or Google before the map can start.
  - Symbols are drawn on canvases kept in memory, not on the GPU
    (`willReadFrequently`), because each is read back as pixels for the map
    and the key, and a read off a GPU canvas waits for the GPU. That wait
    was over half the page's opening main-thread time (#105).
- **Offline:** after the first visit, a service worker keeps the page, the
  map data, and the schedule, so the full map and scheduled departures
  work with no signal (underground at Union Station, say) — other times
  too, their classes riding in the same tiles (#11). Live
  says it's offline. Tiles already seen are kept up to a size cap.
  This is dependable only once the site is on the Home Screen, where
  Safari's seven-day deletion of a site's storage does not apply (see
  "Installed on a phone").
  The sheets page has this from v1.0 (`public/sw.js`, #14): its page,
  scripts, styles, font, glyphs, route directory and tiles go
  to the network first. A failure or 2.5-second stall uses a saved copy;
  a slow successful response still refreshes it for the next visit. A new deploy
  reaches everyone online on their next load and nobody is held on an old
  version (a cache-first copy with versioned names would need a build step to
  name every file, and would show the old version once after each deploy).
  Tiles (each sheet's, its route lines' and the ground's) are kept up to
  3000, oldest dropped first: offline, the map draws the places already
  looked at, and at rest the page loads the neighbouring sheets' tiles for
  that view, so each place looked at is kept at every sheet near it. Until
  2026-11-25 every sheet's whole drawing was kept, so the drawing worked
  anywhere offline over bare ground; now the drawing and the ground go
  together. The worker is registered only after
  the opening view is drawn and the reader has it (the first touch, or 5
  seconds), so it never slows the first load; the files that
  load fetched are handed to it then, and those each later rest fetches
  until it takes over. Navigation preload keeps it from
  delaying later loads. The Live relay and other pages are never touched.
- **Accessibility:** WCAG AA contrast for text, visible keyboard focus, every
  action reachable by keyboard, motion reduced when the user prefers it, and
  nothing identified by color alone. On the sheets page (#14) a screen reader
  hears it all: the map's canvas is labelled and Tab moves on from it; the
  − / + buttons are named, and the dots between them say "Sheet 2 of 4";
  each route button on the card is "Route 15" or "W Line", pressed or not,
  and each stop letter is "Stop A" before its routes. The card is a region
  with a heading, next after the map, and a polite live region says what
  changed: the card's title and how many routes it offers when it opens, the
  sheet on a step, "Route 15 shown, the rest faded" or "Cleared". A × in the
  card's corner (or Esc) closes it as a tap on empty ground does, and
  returns focus to the map. The card's quieter text (`--note`) and a route
  button's ring (`--rim`) meet AA (4.5:1 and 3:1) in both themes; a line's
  label on the card takes whichever of near-black and white reads better on
  its colour. Nobody can tap a chosen spot on the canvas without seeing it,
  so next after the map a button, "List what's in view", lists what the
  sheet draws on screen (#135): its stations and stops, each opening its own
  card, and its rail lines and bus routes, each picked as on a card. It is
  out of sight until a keyboard reaches it, like a skip link, so the map
  shows no extra control; the canvas's label names it, and closing a card
  opened from it returns focus to it. `qa/a11y.mjs` checks the tree,
  axe-core, the live region and that keyboard path in headless Chromium; a
  real VoiceOver pass on a phone is a person's check.
- **Resilience:** if the live feed fails, the map still works and says live
  data is unavailable. If ArcGIS is down, the site uses the last built
  snapshot.

## Design review rubric

**In short:** one card per drawing change, with the Accurate, Legible and
Smooth gates and ten rows scored from evidence, never invented.

Every change to what the map draws is checked on this card before it is
called done, and the card goes with it (Chris, 2026-11-08: "it has to be
useful and look gorgeous"; "you should have clear design evaluation
principles by now"). The gates and rows are this document's own principles
(the number beside each is its place in "Principles"), so a result is a
claim about a section above, not taste.

**The views.** Judged from phone captures (390 x 844), light and dark,
before and after. Current sheets use scales 8.75, 10, 12, 14 and 16, with the
actual settled camera recorded. The smooth-zoom trial is evaluated explicitly
at `/zoom/`, both modes, over 12–14 including fractional samples and both
sides of drawing boundaries. Classic's older fractional views are historical
only. Include data-derived hub/shared-track/terminal examples, reproducible
unfamiliar samples and the affected place. Judge the worst view, not the best.
See [evaluation scope and evidence](docs/evaluation.md). A change to Live,
Go, panning, zooming or the modes is also judged in motion: the interaction
check's numbers (#471) and a phone-size screen recording of the pans and the
mode switch.

**The gates.** Three things are not scored. They pass or fail (Chris,
2026-11-10: a score of "poster quality" means nothing for accuracy or
contrast, and two reviewers gave the same build's accuracy 2 and 0).

| Gate | Principle (section) | Fails when |
|---|---|---|
| Accurate | 1 (It looks designed, within reason; Data) | A measured check fails (a line on the wrong street or past a station, a data cross-check), or a reviewer cites a capture that says something false. |
| Legible | 2 (Quality floor; Dark mode) | A measured check fails (text under 4.5:1, or an essential line under 3:1, on what it sits on, in either theme), or a reviewer cites a capture of a word or mark that can't be read. |
| Smooth | 2 (Quality floor: Smooth in use) | The interaction check is over budget (a long task during a pan or zoom, a refresh over one frame, more than one camera move entering a mode, a vehicle just off screen not drawn), or a reviewer cites a recording of lag, a marker popping in after a pan, or a tap that doesn't answer at once. |

Where a check doesn't exist yet, the cited capture or recording decides.

**The scores.** The ten rows below are judged, 0 to 3. 0: broken or wrong.
1: works, but looks careless or accidental. 2: good; nothing a rider would
notice as wrong. 3: poster quality; it would hold up printed beside the best
hand-drawn transit maps.

| Row | Principle (section) | Asks |
|---|---|---|
| Useful | 3 (Objective; Validation tasks) | Can a rider answer the question this change is for from the view alone, without a tap? Name the question. |
| Hierarchy | 3 (Hierarchy) | Squint: rail first, then frequent buses, then stations, then the rest. Does anything new outrank what should be stronger? |
| Association | 4 (Name what can be read as named; Imhof) | Is every label and mark tied at a glance to one thing? Anything ambiguous is dropped, not nudged. |
| Calm | 5 (Imhof's density rule; Hierarchy 8) | Room to breathe: nothing crowded, nothing repeated nearby, no wall of lines or words, no crowded areas next to empty ones. |
| Across zooms | 5 (By zoom level; The key) | Changes between zooms are calm, not a jump; the same thing looks the same everywhere, and as the Key draws it. |
| Phone | 2 (Phones first; Layout) | Nothing a rider needs is under the cards or buttons; works in one hand. |
| Drawn on purpose | 6 (It looks designed; Shared track) | Even packs, concentric corners, clean branches, flush ends; line paths straight and calm, not zigzag. No stubs, knots, jogs, beads, wobble. |
| Coherence | 6 (1. See the whole network) | Do the overall shape and organization of the network read clearly? |
| Topographicity | 6 (A sense of place) | Is the map faithful enough to geography to orient by? |
| Gorgeous | 6 (It looks designed) | Is it appealing to look at? Would Chris screenshot it to show someone? Side by side with the Denver poster, does it hold its own? |

**Why usefulness and looks are both on the card.** Roberts (2014) scores
schematic maps on five criteria (simplicity, coherence, balance, harmony,
topographicity) and discusses evidence that preference and actual task
performance can diverge. This does not establish a universal zero correlation.
So usefulness (the Useful row and the
Validation tasks) and looks are scored separately, and a version that is
useful but ugly, or lovely but wrong, cannot pass on the strength of the
other. Until 2026-11-10 the five were a second total out of 15 beside the
rows. Three of them measured what a row already did, so simplicity is now
part of Drawn on purpose, balance part of Calm and harmony part of Gorgeous;
coherence and topographicity are rows of their own.

**The test.** A version passes when all three gates pass, no row is below 2, and
Gorgeous is at least 2 (aimed at 3). A pass is not a finish: the lowest row
is named as the next work.

**Better than the last version.** A change is better only if no gate that
passed now fails, no row goes down, and at least one row goes up or a failed
gate now passes. The total (out of 30) is reported but never traded: a gain
in Useful does not buy a loss in Calm. A change that lowers a row ships only
if Chris accepts that trade, and the decision log says so. Every card is
kept, dated, in `scorecards.md`, so each version is scored against the one
before it.

**Who scores.** The implementation agent owns routine visual QA and scores
from inspected captures and measurements. It must reproduce and fix visible
faults before declaring a candidate ready; a green script alone is not a
visual pass. An independent reviewer is useful where available, but routine
work never waits for the user to inspect every view or choose a technical
algorithm. The project's `design-reviewer` prompt is available for a distinct
review pass; a self-review is not described as independent.

Measured checks decide the gates they actually cover; a failing check caps its
row at 1. The gates, minimum scores and no-regression rule above remain in force.
Every score cites its evidence and scope. An unmeasured applicable gate or
row prevents an overall pass. Broad geometry/labeling changes need a distinct
review before unqualified visual acceptance; if unavailable, retain that gap
and continue routine engineering. Each meaningful fix records rider impact
and priority, a reproducible bad case, comparable after evidence, detector
challenges/controls and limits, as specified in [evaluation.md](docs/evaluation.md).
Device emulation is not evidence of
physical-phone speed or real VoiceOver speech. Ask the user only for a prepared device-only check,
a product tradeoff that evidence and principles cannot resolve, or concise
formal-release approval. See `docs/verification.md`. The user's verdict can
override a card; asking for that verdict on every zoom band is not a required
QA step (updated 2026-11-21).

## Validation

**In short:** a model acting as a new rider tries named tasks in a phone-size
browser, and a confident wrong answer ranks worst.

Before a version is called done, the agent tries the applicable tasks in a
phone-size browser and measures completion, time and wrong answers. Physical
device behavior is checked separately where the available tools cannot verify it.
Not whether anyone likes the map (see "Preference is not performance" under
"Why").

1. You're at a given address. What's the most frequent bus within a 5-minute
   walk, and when does the next one leave?
2. Can you get from a given neighborhood to the airport by train? Where would
   you board?
3. Where does route 15 go, and how often does it run on Sunday?
4. Find the nearest Park-n-Ride to a given place. How many spaces does it have?
5. Is there bus service every 15 minutes or better near a given apartment at
   weekday noon? At 9pm?
6. Is anything wrong on the W Line right now?

Tasks 1, 5 and 6 need Live (task 3's Sunday and task 5's 9pm half also need
the secondary other-times feature, built in the Key #11: task 3's Sunday
figure is in the route panel's rows and on the Sunday-drawn map; task 5's
9pm half is the Weekday evenings view); tasks 2 to 4 should
work from the opening view without either. The opening view is one time,
weekday daytime (decided 2026-12-13, #233).

**Who tries them.** The implementation agent, using the available browser
tools and direct data checks, with rendered inspection as well as assertions.
The user reviews when a specific valuable decision or device-only observation
is ready, rather than serving as a manual QA panel (updated 2026-11-21).

The independent task-test proposal in #66 remains useful for checking answers
without sharing the implementation's assumptions. Its design is:

- Each task's place or route is picked from the data at run time, never
  written down.
- A model that has seen neither the code nor this document is given only a
  headless phone browser on the site and one task at a time, as a new rider
  would be.
- Its answers are graded against answers worked out from RTD's GTFS by a
  script that does not import the build's code.
- The report gives, for each task: answered or not, right or wrong, and how
  many taps and seconds it took. A wrong answer given with confidence is the
  worst result and is listed first.
- One command runs it against any preview.

## V1 review (red team, 2026-11-01)

Moved verbatim, together with the V2 review, to [docs/red-team-reviews.md](docs/red-team-reviews.md).

## V2 review (red team, 2026-11-07)

Moved verbatim, together with the V1 review, to [docs/red-team-reviews.md](docs/red-team-reviews.md).

## Architecture

**In short:** RTD data flows through one build into static sheets and tiles,
while one Live relay polls RTD and pushes changes to open pages.

```
hourly check (refresh/watch.mjs) ── RTD changed? ──> phone alert

build (npm run build:data,         Cloudflare Pages site
 on our machine, uploaded)         (npm run deploy checks and uploads it)
───────────────────────            ─────────────────────────────
RTD Experience item                /              static map app, service worker
 └─> web map ─> ArcGIS layers ─┐   /data/*        GeoJSON, frequency, lookups
RTD GTFS ──────────────────────┼─> /data/meta.json  source versions used
                               │   /data/schedule   summary for any time of week
                               │   /data/timetables/{route}  for panels
                               │   /live/stream   WebSocket to the Live relay
             checks pass? ─────┘                        │
                                   Live relay Worker (live/): one Durable Object
                                    polls RTD GTFS-realtime every 15 s while
                                    anyone is connected, pushes each change
```

- Static site with no backend beyond the Live relay.
  Live tiers are computed in the page from the schedule summary and the
  clock, so the server never does per-visitor work. The relay is one Durable
  Object that polls RTD all day and night and pushes to every page
  over WebSockets, so RTD sees at most a few dozen requests a minute however many
  people are watching, and the site's cost is a request per connection, not
  per poll (see "Live data").
- MapLibre GL JS for the map, plain ES modules, no framework. MapLibre
  rather than Leaflet because the basemap is vector tiles we restyle, shared
  track depends on `line-offset` (parallel lines a fixed pixel distance apart
  at every zoom), labels need collision handling, and WebGL keeps thousands
  of features smooth on phones. Version 6, which ships as ES modules (a main
  file and a worker, about 360 KB with brotli). Older versions are smaller
  but carry an unpatched attribution XSS (fixed in 6.4.1) and get no fixes.
  The page preloads the main module and starts the worker early. The build
  also writes the main module precompressed at brotli quality 11 (245 KB
  against the 306 KB Pages serves), and the Pages middleware returns that
  body to browsers that accept brotli: on Fast 4G the wait before the page's
  own code runs is this file's transfer, so its bytes are the lever (#587,
  docs/decisions/2026-12-15-fast4g-vendor-brotli.md).
- `npm run build:data` discovers, fetches, checks, and writes the data,
  plans the ground's place names and takes the loading pictures;
  `npm run build:sheets` redraws the sheets, plans the place names and takes
  the pictures from the data on disk; `npm run build`
  checks the built site; `npm run deploy` checks it and uploads it to
  Cloudflare Pages; `npm run
  dev` runs the site locally with `wrangler pages dev`, and `npm run
  dev:live` the relay beside it, which the site finds on its own.
- Updates are built by hand when the hourly check alerts (see "Zero
  maintenance", Rule 2).
- Cloudflare Web Analytics is on for the Pages project, as Chris decided
  (#186). Cloudflare injects the beacon into every deployment, previews
  included, and counts visits without a cookie or a cross-site identifier;
  the map's pages carry no analytics code. Visits and load times are read in
  the Cloudflare dashboard under Web Analytics for `rtd-system-map`
  (`docs/upkeep.md`, "Visits").

The deployed page uses plain ES modules under `public/js/sheets/`:

- `main.js`: startup, sheet transitions, selection, theme, offline loading and framing.
- `style.js`: sheet scales, palettes, map sources and layers.
- `pick.js`, `say.js`: hit testing, route cards and screen-reader wording.
- `address.js`, `view.js`: share links and keeping picked places visible.
- `public/js/color.js` and `often.js`: shared colour and frequency helpers.

`scripts/build-data.mjs` still builds the shared transit data, then
`scripts/sheets.mjs` draws the sheets with `scripts/lib/sheets.mjs`.
Shared size and frequency modules remain inputs to that data build. The Live
relay and protocol are retained for the planned smooth-zoom features.

The Classic application is archived on `classic-archive`, rather than shipped
from `public/`. `qa/classic/js/` retains only the renderer dependencies needed
by unit tests and frozen-build recall. `qa/drawn/` reads those fixtures or an
old frozen build's original `public/js/` layout; it does not model the current
sheets. Its historical browser checks require an explicit archive target.

`qa/checks/` checks the deployed sheet map in light and dark: page health at
each scale, route selection, theme changes, reload, Escape and old-link
redirects. `qa/sheets.mjs` and `qa/a11y.mjs` retain the longer sheet and
accessibility checks. `npm test` runs unit tests without a server. Nightly
checks exercise sheet-map health; the branch workflow stays disabled until
explicitly enabled.

## Unattended work

**In short:** the maintainer's worker and coordinator work through GitHub
issues and labels. A contributor can skip this section.

The map is worked on continuously in two halves that talk only through
GitHub issue labels and comments, so either side can stop or restart
without the other noticing.

- The worker runs on GitHub Actions (`.github/workflows/agent.yml`). It
  wakes every four hours, or on demand for one issue, and works only when
  there is a reason to (`.github/daily/pick.mjs`): instructions waiting
  (an issue labelled `agent instructions`, which is also how an open
  issue is queued for it), a human's answer on a `needs Chris` issue, or,
  at most once a day, a review pass after the map's code on main has
  changed. With no reason it stops before installing anything or calling
  a model. One issue or one review pass per run, done by DeepSeek V4.1
  Flash through the opencode CLI, with map changes on branches and docs,
  tests and CI allowed to main fast-forward. Its briefs are
  `.github/daily/find.md` and `.github/daily/fix.md`, and a job is done
  when the agent writes `daily-summary.txt`; a model that ends its turn
  before then is told to carry on in the same session, up to five times.
  When a run finishes a map change it posts an evaluation request
  (branch, commit, round, what was asked, what changed, and where to look,
  with views that open the map at the zooms where the change shows).
- After each run the workflow, not the model, reads what the run did
  from GitHub (branches GitHub Actions pushed during the run, issues
  filed, comments, evaluation requests; `.github/daily/finish.mjs`) and sets the labels: an issue
  with an evaluation request goes to `ready for evaluation` with
  `agent instructions` off; one where the agent stopped without asking
  goes to `needs Chris` with a comment saying why (a run started by hand
  leaves the labels as they were). So
  nothing comes back
  to the worker by itself, and a stuck job waits for a person instead of
  running again every four hours. It records the run in `ledger.json` on
  the orphan branch `daily-ledger` and one line on the "Agent log" issue:
  why it ran, what it did, or "No output" when nothing changed.
- The evaluator runs on the home machine and is the only thing that talks
  to a human. It checks the preview, puts phone captures beside a
  satellite overlay (`qa/sat/render.py`), and returns `pass` (a phone
  check for a human), `revise` (instructions for the worker), or
  `escalate` (a decision only a human can make). After round 3 without a
  pass it escalates whatever the evaluation said.
- A human's newest comment on a `needs Chris` issue is the worker's next
  instruction. The evaluator posts from the same GitHub account as the
  human, so every comment it posts ends with the hidden mark
  `<!-- agent -->`, and the worker skips marked comments when it looks
  for the human's.
- Only DeepSeek V4.1 Flash builds, on GitHub and on the home machine;
  Claude evaluates. (Work was credited by model until 2026-11-13; see the
  decision log.)

The satellite overlay (`qa/sat/render.py`) draws Esri satellite tiles
with OpenStreetMap shapes and the map's own stops, rail lines,
terminals, structures and stations on top, so a builder checks their own
work against the real structure before asking for evaluation.

## Milestones

**In short:** the measured record of V1 to V3 is its own document; the
release rules and the current roadmap (Fixes, Next, Later) stay here.

The V1, V2 and V3 stages, with each step's "Done when" and what was
measured, moved verbatim to [docs/measurements.md](docs/measurements.md)
(issue #68). The roadmap now runs Fixes, Next and Later, below.

### Launch and versions

The original **v1.0** launch was defined on 2026-11-13 by the
"Launch (v1.0)" milestone: the agent verifies the five sheets
in both themes, route highlighting, view URLs, offline use and accessibility
(#14), with specific physical-device gaps recorded and resolved where required,
and Chris gives concise release approval. Routine QA belongs to the agent;
release approval does not ask the user to repeat that test matrix. The page address
is its share link; a custom domain is not a launch requirement. V1 to
V3 above are the names of the design stages that led there, not releases.

**Already shipped:** v1.1's sheets polish was released 2026-11-25. The
continuous map launched 2026-12-05 (#332, `0e8e31d`). Release 2 shipped
2026-12-06 (#341, `cae8b1d`): a picked line's stops and next-arrivals card
(#323), return-visit caching, load timing, a Flatiron Flyer drawing fix and
removal of `/zoom/`. #323's desktop and explicit readable-stops/highlight
evidence was collected on 2026-12-14 (`qa/323-route-stops/REPORT.md`), and
#286 and #288 retain their phone checks.

The roadmap now uses three open milestones (Chris, 2026-12-06):

1. **Fixes.** Current-map bugs, old-map rechecks and unfinished acceptance.
   This includes the checks and visual review in #159 and #160, phone checks
   in #286 and #288, the remaining #323 evidence and release close-out #161.
   All ten issues formerly in **Parked: recheck on the zoomable map** remain
   open here. Each original fault is rechecked on the continuous map: a fault
   still present gets a linked current-map issue; otherwise the original
   closes with the evidence. Moving issues out of Parked does not satisfy
   these rechecks or change their done-when requirements.
2. **Next.** The selected feature queue, in this order:
   - Moving buses and trains (#324), with the remaining alerts and vehicle
     panels (#13). Scheduled departures and stop-card prediction code have
     already shipped; build only the missing behavior and verify it.
   - End-to-end route tracing (#251), including route ends and a view that
     leaves room for the panel. Existing highlight and stop picking are its
     starting point.
   - Other times (decided 2026-12-13, #233; built 2026-12-14, #11): the map
     opens at one time, weekday daytime. Saturday, Sunday and evening are
     a secondary, opt-in feature in the Key, reader-picked and never
     switching to now on its own; Live replaces the chosen time while on.
3. **Later.** Unscheduled work: sharing (#183 to #189), edge letters,
    relief, archive packing, broader QA tools and research. These remain open
    with their acceptance criteria; they are deferred, not cancelled. Live
    tiers and not-running hairlines (#12) shipped 2026-12-14, completing
    Live 2a: running means a departure inside the next hour, and a line
    changes tier only once the new tier has held about ten minutes (see "Live
    window").

Moved out of Later (implemented): visual overrides #64 (`scripts/visual-fixes.json`, read by `scripts/sheets.mjs`); joint lettering #331 for station names, route lists and street names (build: `scripts/lib/sheets.mjs`, `scripts/basenames.mjs`; renderer: `public/js/sheets/style.js` `FADE_BASES`, `fadeLetterLayer`); water/area names #241/#242 (build: `scripts/lib/basemap.mjs` `groundBuildNeeds`/`groundBuildDraws`; renderer: `public/js/sheets/style.js` `WATER_SIZE`, `WATER_SPACING`, `AREA_SPACING`, `AREA_MAX_WIDTH`, `placeClassesAt`). The #235 ground-name adapter for renderer consumption remains open (`scripts/lib/basenames.mjs` `GROUND_NAME_CONTRACT`).

Fixes remains active alongside the feature queue. The former v1.2 milestone
is now Fixes, and v2.x is Next. The empty v2, v1.3 and Parked milestones are
retired as planning containers; their closure is not release sign-off. The
superseded launch plan #129 is closed without claiming all its original steps
were verified. Unfinished features and #159, #160 and #161 remain open. The
`classic` label identifies historical reports; it is not current-map acceptance.

A release is a tag on `main` (`v1.0`, `v1.1`, ...) with a GitHub Release
listing the milestone's closed issues, made only after Chris's sign-off.
Each group of new features that ships is a minor version; fixes between
releases are not tagged. A merge publishes nothing: `npm run deploy` uploads
the checked build to Cloudflare Pages. A tag names a build worth going back to.
Renaming or closing a roadmap milestone does not authorize a tag or release;
#161 still requires the rechecks, verified candidate, release approval and
`v2.0` tag.

## Open questions

**In short:** the decisions still open (combined-service threshold, alert
filtering, vehicle zoom, names and director districts) stay here with their
evidence; resolved ones stay as history.

- **Shared streets by combined frequency (decided 2026-11-08):** each
  street is drawn once at the rider's combined rate (see "Bus routes"). The
  busiest are no longer capped at rail's width on sheets 1 to 3 (decided
  2026-11-15, decision log). Still open: the right threshold for strands against a core line
  (six routes today).
- **Span (decided 2026-11-08; resolved 2026-12-13, #233):** "Frequent" does
  not also require all-day service. A strict test (4 or more departures in
  every hour from 6am to 8pm) leaves only 4 routes: FreeRide, 15, 31, and
  SKIP, and even 15-minute rail fails it at the edges of the day. Lines keep
  the frequency of the window the Key names. Resolved by #233 (Chris,
  2026-12-13): the map stays at one time, weekday daytime ("Weekdays, 9am
  to 3pm"), not as a stricter tier and not switching times on its own.
  Span at other times (Saturday, Sunday, evening) shows in the secondary,
  opt-in Key chooser built under #11 (2026-12-14), picked by the reader:
  a street draws at the frequency of the window the chooser names, as at
  weekday midday.
- **Rail frequency (decided, weights open):** weekday midday, A, C, E, G, R,
  T, and W run every 15 minutes; N every 30; and B hourly. (The feed's D
  trips are positioning trains and aren't drawn; see "Trains that aren't a
  line".) V2 draws 30- and 60-minute rail a step thinner and
  part-time rail dashed beneath the rest (see "Rail frequency"). The exact
  weights are settled on screen in step 3.
- **Station service window:** a station counts as served if trains call in
  the next seven days. A closure that starts later this week still shows the
  station as served until the build after it starts. Good enough while builds
  run whenever RTD changes something; revisit if closures are announced in
  the feed well ahead.
- **Live window (decided 2026-11-08):** frequency over the next 90 minutes,
  and "not running" when nothing leaves within the next hour. At the edges of
  the day (5am, midnight), where a line can flip between tiers each minute, a
  line changes tier only once the new tier has held for about 10 minutes.
  When a line's first trip of the day is within the hour, its panel says when
  it starts ("First train 5:12") rather than only its tier.
- **Alert noise (decided 2026-11-08, pending a week of the feed):** RTD
  posts many alerts. Draw marks only for alerts in effect now whose effect is
  no service, detour, reduced service, significant delays, or a moved stop;
  alerts that start later, and the rest, are listed in panels. The several
  alerts RTD posts for one event (often one per stop) draw as one mark.
  Review a week of the feed before building: if most alerts carry a vague
  effect, this filter would draw almost nothing.
- **Vehicles at region zoom:** about 600 buses at once would cover the map,
  which is why buses start at neighborhood zoom. Whether trains should show
  from the opening zoom is settled on screen.
- **Remembering Live:** returning visitors get Live as they left it. If the
  task test or Chris's review shows it misleads (opening at night to a mostly
  faint map), open
  on the full map and remember only where they were.
- **Push notifications (deferred):** RTD's alerts could be pushed to
  installed web apps (iOS 16.4 and later), with a badge count, and with no
  Apple Developer membership. The Live relay Worker is somewhere to send
  them from, but they still need stored per-user subscriptions, something
  that decides what is worth sending, and a privacy policy. Deferred until
  "Alert noise" is settled and V3's task test has run: push is
  the least forgiving place to get alert selection wrong. If it is adopted,
  scope it to the lines someone has chosen rather than the whole network.
- **Points of interest for V3:** which database, where it lives, how it's
  updated, and whether it can be published.
- **Name and domain.**
- **Bunching threshold:** a direction is rated by its average gap instead of
  its median when the average is more than 1.5 times the median. Measured
  2026-11-06: only route 8 passes 1.5 (ratio 4.1); 1.75 and 2.0 change
  nothing. At 1.25 the AB (Boulder to the airport, 9 midday trips in gaps of
  30 and 60 minutes, average 41, ratio 1.38) would be drawn hourly, "every
  41 min", instead of every 30, and two short pieces of the 104L at the
  airport would drop a tier. Lower it to 1.25?
- **Where a bus goes, in RTD's sign wording (open):** a bus route's ends are
  named from its bus signs (GTFS `trip_headsign`), which abbreviate: "US36 &
  Bfld" (76), "Gnprk/Lookout" (205), "Wads/Hampden Park-n-Ride" (35),
  "NRL/Golden" (23), "CCA" (6), "Aspen Rdg/Black Dmnd" (228). RTD's
  misspellings come through too ("Broomfiled", "Prarie"). Ends at a rail
  station already take the station's name. The same rule could cover RTD's
  Park-n-Rides and transit centers
  (the facility layer has their full names), which would fix about half of
  these; the rest would need the name of the last stop. Neither is built.
- **Director districts:** RTD's map includes them. Useful for the secondary
  audience, but not the default view.

## Decision log

Moved to [docs/decisions/](docs/decisions/) (one file per change; `npm run decisions` builds the combined log from them); add new entries as a file in docs/decisions/.

## Sources

Moved verbatim to [docs/sources.md](docs/sources.md).
