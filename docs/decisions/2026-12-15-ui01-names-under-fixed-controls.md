# 2026-12-15: UI-01 "name under a control" groups quieted on live evidence (Principle 2)

Groups 7cba91b8c041, d7b9e482d5d5, 63e0071a518a (label-under-control|UI-01,
cls=name, text unmatched "?") were not seen on the 2026-12-15 night
(goneNight 2026-12-15, lastSeen 2026-12-14). Live capture mac-job 1346
(GitHub macos/linux command job, qa/capture-ui01.mjs) at each worst-place URL
(dark, 402x874) shows no name under #key-toggle or #live-controls:
queryRenderedFeatures lists only readable names (Englewood, Evans,
I-25/Broadway, Alameda, Perry, Union Station, Westminster at z10.84;
10th/Osage, Auraria West Campus, Union Station, 41st/Fox at z12.85), each
visible in the PNG. No code or threshold change: a geographically placed
label passing under a fixed on-screen control in one framed grid view is
transient (a small pan clears it), and on the live worst-place views nothing
is under a control. Decision 2026-12-11 (stop-group key fully on screen)
keeps the key, not names, clear of controls. Principle 2: everything can be
read -- satisfied live at these views; a name is never removed or moved for
a control.
