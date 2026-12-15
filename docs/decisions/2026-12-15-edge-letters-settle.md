# 2026-12-15: edge letters do not wait for the map to go idle (#31)

A slow renderer can draw frame after frame without ever reporting `idle`, so
the edge-letter pass (which ran once per move on `idle`) could see a line
crossing the screen with no letter and never run again. The pass now runs on a
short debounce after `moveend`, when the routes source reports its data, and on
later frames or a short timer until the drawing settles. It writes only when
the letters change, and reads its own layer when deciding a line is already
named, so repeated passes settle instead of re-proposing the same letters. The
check's rest forces a frame before asking whether a letter is still pending,
up to six rounds, and counts a letter where it is on screen and not under a
control. A line that only touches the open part of the screen at a point spans
0 px and is not counted as crossing it.

Measured 2026-12-15 with the twenty seeded phone views: 20 of 20 views show a
letter for every rail line in light and 20 of 20 in dark (before: 15 and 14).
