# 2026-12-16: the schedule-takes-effect alert reports the latest start now in effect (#357)

The 2026-12-09 entry above says the hourly check reports the earliest
service period starting after the build. PR #753 (2026-12-15) changed
that to the latest start now in effect: the merged departures index can
carry two starts after a build (an extra feed's period, then the main
period), and reporting only the first would keep returning that string
after the second took effect, so the watcher's hash dedup would never
alert for the second. The string stays stable between starts, so each
taking effect still alerts exactly once. Nothing about RTD's dates is
hardcoded; the starts come from the feed's own calendar in the live
site's departures index. Re-verified 2026-12-16 on the live Dec 15
build (qa/357-january-alert-1559/): silent until Denver midnight on the
next start, then the stable due string; a December build must keep
drawing December service until that rebuild runs.
