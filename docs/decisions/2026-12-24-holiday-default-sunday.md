# 2026-12-24: the map opens on the Sunday drawing on holidays

RTD runs Sunday service on December 25 and January 1. Until now the map kept the
reader's chosen time, weekday daytime by default, so a reader who had not touched the Key
saw weekday frequencies on a Sunday-service day. Chris decided on 2026-12-24 (question
"holiday-default", answer "sunday").

**What changed.** On a Denver date when the feed's calendar adds a Sunday-only service to a
day that is not a Sunday, a reader whose address names no time gets the Sunday drawing for
the whole date. The Key's line reads "Sunday · holiday, 9am to 3pm" ("Domingo · día
festivo" in Spanish). Any time can still be picked; a pick is kept in the address
(`?time=weekday` is now written on such a date, since a plain address means Sunday there).

**Where the dates come from.** The departures index (`calendar_dates` exceptions and the
Sunday-only services of the feed), already read for the cards' holiday service (#1176,
#1227), never a list in the page. Today's feed gives Nov 26 2026 (past), Dec 25 2026 and
Jan 1 2027. Dec 24 and Dec 31 run weekday service and stay weekday.

**Not #233.** That issue rejected a map that switches itself by the clock. This is a
predictable whole-day default by Denver date, and the reader always chooses. An ordinary
Sunday still opens on weekday.
