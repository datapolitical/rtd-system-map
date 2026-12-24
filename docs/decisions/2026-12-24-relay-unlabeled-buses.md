# 2026-12-24: fewer unlabeled buses from the Live relay

On the evening of 2026-12-23 the relay sent 77 vehicles outside a known yard with
no route, or with direction "Unknown". 41 of them were parked in yards it did not
know: 21 at 2775 S Vallejo St, Englewood, and 18 at 811 S Sherman St, Longmont,
both contract operators' yards, and 2 on the second lot at 6345 Colorado Blvd,
Commerce City. A page drew each as a bus in service with no name. With the yards
added, 36 are left, and no vehicle with a route is newly flagged.

**The yards are now in `live/src/facilities.json`.** The Commerce City lot is
OpenStreetMap's (way 579611557). OpenStreetMap draws no lot at the other two, so
they are boxes around where the buses stood parked, checked against the streets
beside them: with the 20 m edge buffer, no box reaches the middle of a street. As
at every yard but Platte, only a bus with no route or direction "Unknown" is
taken, so a bus in service that passes stays on the map. This is still a list of
places, not a rule about crowds of buses (2026-12-20).

**The relay now stores what route inference has learned.** The object is dropped
from memory soon after the last page leaves, and at every deploy, so the next page
started with every bus unknown. Each bus's last trip and its positions of the last
15 minutes are now stored once a minute, and once more when the last page leaves
(50 to 110 KB; the limit for one value is 2 MB). A memory that can't be read means
starting with nothing, as before.

Measured by running the relay's own code over 22 minutes of its recorded messages,
with quiet spells of 3, 5, 8 and 12 minutes. Of 33 to 36 vehicles without a route
outside the yards, routes found on the first look:

| Quiet | Never stopped | Before | Now |
| --- | --- | --- | --- |
| 3 min | 7 | 0 | 7 |
| 5 min | 6 | 1 | 6 |
| 8 min | 7 | 1 | 7 |
| 12 min | 8 | 5 | 8 |

Before, it took about five minutes to come within one to three of that. In about
1,000 comparisons no bus had a different route from the one a relay that never
stopped gave it. Of the buses still without a route, about half stand still and
most of the others follow no street that a current trip runs on.

**Guesses are not stored, and a gap has to be bridged.** A stored guess kept a bus
on its old route after it had left the street while nobody was looking. So only
positions and trips are kept, and a bus out of sight for more than two minutes
must be seen on a trip's street again before what it did earlier counts.

**A last trip is dated by the bus's own report.** It was dated by the pass, and the
first pass after a quiet spell is given stored rows that can be hours old, so an
old trip could pass as a fresh one.
