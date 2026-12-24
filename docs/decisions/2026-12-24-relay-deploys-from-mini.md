# 2026-12-24: the relay is deployed from mini, not from GitHub

Supersedes [2026-12-24-deploy-relay-from-github.md](2026-12-24-deploy-relay-from-github.md).

The Deploy workflow's `relay` target failed on its first run (51546412859):
Cloudflare answered "No access to the specified service", because the token in
the `production` environment cannot update the Worker. A token that can would
have to be made and stored by hand, and mini already holds a login that works.
The same commit was deployed from there minutes later.

**The target is removed.** An option that always fails sends the next person the
wrong way. `deploy.yml` is again what it was before #1256: the map, by hand, from
`main`.

**The check stays.** `scripts/relay-check.mjs` does not depend on where the deploy
ran, and it passed after the deploy from mini.
