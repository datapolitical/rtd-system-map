# 2026-12-21: a guessed FreeRide gets a direction only when the relay is fairly sure

RTD sends some buses with no route, and the relay guesses a FreeRide for a few of
them. The page drew those as a pill reading `FREE?`, not as the FreeRide circle,
because column 20 (the end a FreeRide is heading for) was filled only for rows RTD
routed as `FREE`.

The guessed trip's headsign cannot be trusted alone. Two buses seen live on
2026-12-21 had finished the guessed trip (19 and 18 minutes into a 16.5-minute
trip) and were sitting at the end they were guessed to be heading for, so the
guess named the end they were already at.

Column 20 is now also filled for such a row, in this order: recent real movement
beats the guess; at a terminal, the other end once the trip should be over (or the
bus has sat there), the arriving end while it is still arriving; mid-street with no
movement yet, the guessed headsign while the schedule says the trip is under way;
otherwise null. DESIGN.md, "FreeRide target (20)", has the rule and the 90 m
terminal radius. Rows with RTD's own `FREE` route are unchanged.

No new request is made. The guesses and the schedule index are already held, and
the tracker's added cost is about ten microseconds a cycle.
