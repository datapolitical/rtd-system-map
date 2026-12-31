# 2026-12-30: a fallback cycle keeps GraphQL's names, and rtdnerd.com is off

**What happened.** RTD's GraphQL stopped answering for about a minute, from about 5:15:25 to 5:16:25 pm Denver. Two other
programs that read it timed out in the same minute. The relay served the public feed, as designed, and for that minute the
live map showed `101E` and `101C` for E and C and no vehicle had a direction.

**The public feed says less, and in other words.** It names rail lines by RTD's internal ids, gives a direction as GTFS's 0
or 1, and has no headsign. The pages draw what the relay sends, so both names have to come from the relay.

**The relay learns the names while GraphQL works** (`live/src/names.mjs`). Each cycle GraphQL serves already reads the public
feed for the next stops. The trips in both say what GraphQL calls the public feed's route (`101E` is `E`, `BOND` is
`BOUND`) and its direction (`101E`, 0 is Northbound). This is kept in storage under `graphql-names`, about 6 KB, written only
when it changes. The object is dropped from memory between idle polls, so memory alone would not do.

**A fallback cycle is filled in from it.** A trip that was in the cycle before keeps its headsign and direction name. A trip
that was not gets the direction name of its route and GTFS direction, and no headsign. Ids, positions, times and stops stay
the public feed's: it is still one source per cycle, only the words are GraphQL's.

**No name rather than a wrong one.** When trips of one cycle disagree about a route or a direction, what was known is
dropped. `Unknown`, GraphQL's own word, teaches nothing. A later cycle replaces an earlier one, so new names at a service
change are picked up as soon as trips run.

**Measured on one evening's feeds** (2026-12-30, about 5:20 pm, 518 public rows): code names on rail 47 before and 2 after,
direction names 0 and 510, headsigns 0 and 504. Learning from half of the trips and filling in the other half as if they
had never been seen: 338 directions right, 166 left blank (nothing learned for that route and direction from the half),
none wrong. The 2 left were B Line trains: GraphQL's B trains share numbers with the A Line's and only one of each
number is kept, so none was there to learn from.

**rtdnerd.com is off** (`RTDNERD_BACKUP = "0"`), after going live the same afternoon (2026-12-30-relay-rtdnerd-backup.md).
Its copy comes from the same GraphQL, so when RTD's is down, as it was that day, it stops moving too, and a copy over 25 s
old is refused anyway. It could only help when the relay alone is turned away. Its rows also had the rail ids and no direction: the route table
they were named from already has the letters, so it does not know `101E`. The code stays; `"1"` turns it back on, now with the
learned names (`routeNameOf`) and each trip's direction and headsign from the cycle before.

**Not done.** The first cycles after this is first deployed know nothing until GraphQL has served once. A train's id still
changes from its number to the public feed's long id in a fallback cycle, as before.
