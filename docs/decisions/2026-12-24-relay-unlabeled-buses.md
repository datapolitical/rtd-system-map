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
