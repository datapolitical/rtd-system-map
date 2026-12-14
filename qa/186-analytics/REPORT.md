# Issue #186: count visits with Cloudflare Web Analytics

Cloudflare Web Analytics was already on for the Pages project when this run
began, so nothing in the map needed to change. The live site carries
Cloudflare's injected `<!-- Cloudflare Pages Analytics -->` beacon; the map's
own `public/index.html` has no analytics code.

## What was observed (2026-12-14, Chromium, 390x844, light)

- `GET https://static.cloudflareinsights.com/beacon.min.js` answered 200.
- `POST https://cloudflareinsights.com/cdn-cgi/rum` answered 204. The body
  named the page as a `navigate` at `https://map.chrisfnicholson.com/`, with
  site token `0f75f04019e5482db7ec3aff6929e93b` (`beacon.json`).
- No console errors. `live-light.png` shows the map rendered with the beacon
  in the page tail, unchanged for the rider.

The report is the write side of the count; the same beacon is what Cloudflare's
dashboard shows. Reading the totals needs the Cloudflare account login, which
this runner does not have. `docs/upkeep.md` ("Visits") now says where to read
them and how to tell that a deployment has lost the beacon.
