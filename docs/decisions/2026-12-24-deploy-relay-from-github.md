# 2026-12-24: the relay can be deployed from GitHub

The Live relay could only be deployed from a machine with Cloudflare's
credentials (`npm run deploy:live`), so a merged change waited for someone to be
at it. `.github/workflows/deploy.yml` now takes a `target`, `map` (the default, as
before) or `relay`, and the relay has a job of its own in it.

**One workflow, not two.** `deploy.yml` is the only file allowed to use the
`production` environment and its secrets (`test/no-api-keys.test.mjs`). A second
file would have meant loosening that rule.

**Still by hand, and only from `main`.** A merge publishes nothing, as before.

**The check waits for a new poll.** A page that connects is first sent the stored
positions, which can be from before the deploy, so an answer alone proves little.
`scripts/relay-check.mjs` waits for vehicle positions read after it began, for up
to two minutes. It fails too when RTD's own feed is down; it then says that the
relay answered and had no new positions.

**The relay stays in this repository.** It shares the message format, the GTFS
reader and the query grid with the map, and it is already its own Worker with its
own deploy, which is what the other sites that use it depend on.
