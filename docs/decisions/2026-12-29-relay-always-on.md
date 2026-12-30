# 2026-12-29: the relay keeps polling with nobody connected

A page opened after the relay had been idle waited for a poll (up to 2.5 s) or, before the fix earlier that day, was
drawn on positions hours old. The relay's first frame is now always current because the relay never stops polling.

**The setting.** `POLL_IDLE_SECONDS` in `live/wrangler.toml` `[vars]` is how often vehicles are polled with nobody
connected: 30 in production. 0 (or removing the line) is the old behaviour exactly: polling stops when the last page
leaves and the next page's first frame waits for a poll. A page connected still gets a poll every 10 s, cards alone
every 15 s. A value under 10 is raised to 10. Change it with a config deploy.

**A cycle never ends the polling.** With the setting on, an exception in a cycle is logged and the next alarm is set
if the cycle did not get that far (Cloudflare would otherwise retry a few times and give up). RTD or GraphQL being
down already did not throw: the cycle records the problem and goes on. GraphQL's back-off is kept across the
object being dropped from memory (2026-12-29-relay-backoff-kept.md). A page's connect restarts polling as before.

**No alerts from idle polling.** The backup-feed alert (`live/src/alerts.mjs`) has only ever seen cycles with a page
open. A cycle with nobody connected and nobody asking does not enter the alert window and does not call the
sender, so RTD's overnight maintenance cannot wake Chris. A cycle started by `GET /snapshot` or by a connecting page's
wait counts as watched, as it did.

**The first frame is fast after any idle spell.** A new socket is sent the stored state at once when it is no older
than one idle interval plus 15 s, and a poll starts right away, so the fresh update follows in a second or two (the
state is old by up to one interval, the update corrects it). An older state keeps the 2.5 s wait from the earlier
fix. `GET /snapshot` uses the same age. The socket's attachment still says `pending` until its frame is out, so no
delta can come first and none is missed.

**Memory is lost between idle polls.** The object is dropped from memory soon after a single poll, taking the route
guesses, delays and route table with it. With the setting on, each cycle stores them (`derived`, one value, a few
tens of KB, skipped with a log line past 1.5 MB), and a first frame on an object that has just started reads them
back instead of waiting up to 3 s for route inference. A record older than one idle interval plus 15 s is not used.
An idle cycle lets route inference run to completion (up to 15 s) since nobody waits for it.

Not changed: the message format, the 10 s pace with a page open, the alert rules. The Worker is deployed by hand
(`npm run deploy:live`), not on merge.
