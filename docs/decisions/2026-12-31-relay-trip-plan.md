# 2026-12-31: the relay answers trip-planning requests for the iPhone app

**What was decided.** The relay gets one more request, `POST /plan`, that asks RTD's own trip planner for the transit trips
between two places and answers in a small fixed shape. The site passes it through at `/live/plan`. The key stays in the
relay. Details are in DESIGN.md, "Trip planning".

**Why the relay.** It already holds the key and already talks to RTD's GraphQL. The app is not given a key, and the site
function only forwards bytes.

**The same key feeds the map's bus positions,** so the planner is rationed (10 a minute per person, 30 a minute overall,
3,000 a day) and kept apart from the vehicle polling. A planner failure never sets the vehicles' back-off, and the vehicles'
back-off stops planning only when RTD is refusing the key itself. The day's count is stored so a restart does not reset it.

**What is not kept.** Places, times, names and answers are never logged or stored, and nothing is cached by place.
