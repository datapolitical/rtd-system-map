# 2027-01-01: the build can draw a schedule that has not started yet

**What was decided.** `npm run build:data` reads an optional `RTD_SERVICE_DATE` (`YYYY-MM-DD`) and draws the service in
effect on that day instead of today's. `deploy.yml` takes an optional `service_date` input and passes it on. Unset, the
build is the same as before. A value that is not a real date stops the build, so a typo never quietly draws today.

**Why.** RTD's January 2027 service starts on Sunday January 3, 2027, and its schedule file and map layers were already
carrying it on December 31. The build took the day from the clock, so a build on January 1 drew December's frequencies on
January's lines, a mix of two periods. With the date given, the typical weekday, Saturday and Sunday, the stations in
service and the extra feeds all come from the new period, and the map can be published before the date (#437).

**What does not change.** Stop and station cards read baked departures for every service in the feed and pick by the real
calendar, so they show the current schedule until January 3 and the new one after it. Nothing on the page reads the build's
date.

**What to know.** The build's date is recorded in `meta.json` (`dates`), which the hourly check reads, so it reports a
period as due only when a later one starts. The next time RTD publishes a schedule early, pass the date of its first day.
