# Keeping the map working

What happens when RTD changes its data, what watches the live site, and what
has broken before and how it was fixed. DESIGN.md, "Zero maintenance", says
why it works this way; this is how to run it. A drawing fault found on the way
is worked through [refining.md](refining.md).

## When RTD changes its data

RTD changes its schedules three times a year (January, May, and late August or
September) and edits its map or republishes its feed now and then between.

1. The hourly check on the build machine (`refresh/watch.mjs`, run by the
   user timer in `refresh/systemd/`) asks RTD whether anything
   changed since the live site's data was built, and sends one phone alert
   naming what changed. It also alerts when a schedule the feed already
   carried takes effect: the feed's next schedule is often published weeks
   before its start date, and the bytes do not change on that date, so the
   check reads the live site's departures index for the earliest service
   period that starts after the build. It rebuilds nothing.
   `node refresh/watch.mjs --dry-run` shows what it would say.
2. In a worktree from main, run `npm run build:data`. It downloads RTD's
   layers and GTFS, draws the five sheets, plans the ground's place names and
   takes the loading pictures.
3. Look at the result before deploying: `npm test`, the route check
   (`npm run check:accuracy`) against the last build's, and the sheets at
   phone size in both themes where the change is (new routes, moved stops, a
   new runboard's frequencies). Anything the new data draws badly is fixed as
   in refining.md before it goes live. Also check `meta.json`'s
   `unmatched.gtfsRoutesNotOnMap`: a route with trips only in the new period
   (route 131 in January 2027, #437) draws only once RTD's map layers carry
   it, so if one is listed the layers have not flipped yet and the rebuild
   should be run again when they do (the hourly check alerts on that too,
   as it does on the period's start date itself).
4. Commit what the build rewrote among the tracked files: `public/index.html`,
   `public/icons`, `public/manifest.webmanifest`, `public/og.png`,
   `public/share` and `live/src/tiles.json` (`public/data` is not committed).
   Push a branch, run `npm run deploy` from it, check the preview at
   `<branch>.rtd-system-map.pages.dev`, and merge.
5. A merge does not publish. From `main`, with the merged commit checked out
   and the data built from it, run `npm run deploy`: that publishes the live
   site.

## Deploying

Cloudflare builds nothing. `npm run deploy` (`scripts/deploy.mjs`) runs the
publish check (`scripts/publish-check.mjs`) against the build on disk and
refuses to upload when it fails, or when the worktree has uncommitted changes
(`--allow-dirty` overrides that). The dirty check ignores plain worktree
modifications (` M`) to the tracked files the build itself rewrites
(`BUILD_GENERATED` in `scripts/deploy.mjs`: `public/index.html`, the icons and
manifest, `public/og.png`, `public/share`, and `live/src/tiles.json`), so a
clean checkout that was just built still stamps the manifest `dirty:false`.
Deletions, staged changes, renames, untracked files and edits to any other
path still count as dirty, and the failure lists the offending paths (#1045).
It also refuses unless `HEAD` is the commit
GitHub has for the branch (push first, or pull if behind; `--dry-run` reports
this without failing), and, from `main`, when `public/` holds ignored files
beyond the built site (such as `public/data.next/`); on a branch those are listed as "also uploading (preview
only)" and sent, so an experiment can be previewed. It writes `public/deploy-manifest.json`
(commit, branch, dirty or not, when the data was built) and runs
`wrangler pages deploy public` for the project `rtd-system-map`, with the
current branch name and commit. A branch other than `main` becomes a preview
at `<branch>.rtd-system-map.pages.dev`; `main` becomes the live site. Open
`/deploy-manifest.json` on the site to see which commit it is.

After a successful deploy from `main`, the script also replaces `data/`,
`tiles/` and `vendor/` in the canonical build on mini,
`/srv/projects/rtd-system-map/public` (set `RTD_CANONICAL_PUBLIC` to another
folder, or `none` to skip), with what it just uploaded. That folder is the one
copy to build from; keep no backup folders. To roll back the live site, use
Cloudflare's previous deployments, not a local copy.

Wrangler reads its credentials from the environment: `CLOUDFLARE_API_TOKEN`
is the contents of `~/.config/cloudflare/mini-sites.token` in the account that
runs the build on mini, and `CLOUDFLARE_ACCOUNT_ID` is the Cloudflare account's
ID. Neither is kept in the repository.

### Visits

Cloudflare Web Analytics is on for the Pages project, so the map's pages carry
no analytics code. Cloudflare injects its beacon into every deployment,
previews included, and counts visits without a cookie or a cross-site
identifier. Read visits, page views and load times in the Cloudflare dashboard
under Web Analytics for `rtd-system-map` (host `map.chrisfnicholson.com`).
`qa/lib/analytics.mjs` answers the beacon with nothing in checks, so check runs
are not counted. A live page carries Cloudflare's injected
`<!-- Cloudflare Pages Analytics -->` tag and its
`POST https://cloudflareinsights.com/cdn-cgi/rum` answers 204; a deployment
without either has lost the count.

### Deploy from GitHub

A GitHub Actions runner can deploy the live site, so a deploy need not wait
for the Mac. `.github/workflows/deploy.yml` runs only when started by hand
from `main` (`workflow_dispatch`, and the job refuses any other ref), in the
`production` environment, whose secrets are the same two names above. It
checks out `main`, runs `npm ci` and `npm run build:data` (the data is not in
git), then `npm run deploy`, whose publish check still guards the upload,
and afterwards confirms the live `/deploy-manifest.json` names the commit it
just deployed. `deploy.yml` still passes `--allow-dirty` until a live deploy
shows `dirty:false` with the #1045 fix; a follow-up can remove it. To run it:

```
gh workflow run deploy.yml --ref main
gh run watch
```

The Mac route above still works and is unchanged.

### Publishing a schedule before it starts

The build draws the service period in effect on the day it runs, so a build made
in the last days of a period draws the old one. To publish a schedule that starts
in a day or two (January 2027, #437: the feed carries it, and the map layers
already show its routes), give the build the day to draw for. Locally:
`RTD_SERVICE_DATE=2027-01-03 npm run build:data`. From GitHub:

```
gh workflow run deploy.yml --ref main -f service_date=2027-01-03
gh run watch
```

`RTD_SERVICE_DATE` (read in `scripts/build-data.mjs`, parsed by `buildDay` in
`scripts/lib/gtfs.mjs`) must be a real `YYYY-MM-DD` date or the build stops; unset
or empty, the build uses today's date in the agency's time zone, exactly as
before. It sets the same day everything in the build reads, the typical weekday,
Saturday and Sunday, the stations' service this week and when trains return, and
the extra feeds' windows. Stop and station cards are unaffected: every stop's
departures are baked for every service in the feed and the page reads the real
calendar, so a card shows the current schedule until the date and the new one
after it. `meta.json`'s `dates` records what was drawn, and the hourly check
reads it, so it does not report the period as due once the date is reached.

### Deploy the Live relay

The relay (`live/`, the Worker `rtd-system-map-live`) feeds this map and the
live map. Merging a change to it publishes nothing. Deploy it on mini, from the
account that holds Wrangler's saved Cloudflare login, in a clean checkout of
`main` after `npm ci`:

```
npm run deploy:live -- --tag "$(git rev-parse --short=12 HEAD)"
node scripts/relay-check.mjs wss://map.chrisfnicholson.com/live/stream
npx wrangler deployments status --config live/wrangler.toml   # the live version and its tag
npx wrangler rollback --config live/wrangler.toml             # back to the version before
```

The first command builds the route-inference index from RTD's current schedule
and uploads the Worker. The second connects as a page does and waits up to two
minutes for vehicle positions read after it began. Open pages reconnect on
their own.

- **The TripUpdate feed for other apps** (`/gtfs-rt/TripUpdate.pb`, DESIGN.md "Live data: the TripUpdate feed for other apps").
  It goes live in two steps, the relay first (harmless alone: nothing public points at the new path), then the live
  map's Pages Function (`/live/gtfs-rt/TripUpdate.pb`, its repository's pull request). After the relay deploy,
  `node scripts/check-trip-feed.mjs https://live.chrisfnicholson.com/live/gtfs-rt/TripUpdate.pb` compares what is
  served with RTD's own file (same trips and stop times, `Last-Modified` equal to the header time, 304 on the tag).
  Back out by reverting the Pages Function's merge (the address then answers 404 again) and, if the relay itself must go,
  `npx wrangler rollback --config live/wrangler.toml`. Before changing anything it reads, check the feed still decodes
  (`npm run check:trip-feed` runs the relay's code here against RTD's file and needs no deploy).
- **Not from GitHub.** `deploy.yml` deploys the map only. The token in the
  `production` environment has no access to this Worker, and Cloudflare refuses
  the upload ("No access to the specified service", run 51546412859).
- **"You are not authenticated" on mini.** Wrangler uses `~/.wrangler` whenever
  that folder exists, in place of `~/.config/.wrangler`, where the login is.
  Running Wrangler from the home folder creates it. Rename it, and run Wrangler
  from a checkout.

### A preview that honours Range requests

`*.rtd-system-map.pages.dev` answers a `Range` request with 200 and the whole
file, so anything that reads slices (a PMTiles test, issue #297) can't be
tested there. `preview-map.chrisfnicholson.com` is a custom domain on our
zone whose proxied CNAME points at one branch alias, and a zone Cache Rule
("Preview map respect origin") makes the edge cache it, so it answers 206.
Production `map.` works the same way. Switch the branch with one command (it
edits only that CNAME; the alias is the part before `.rtd-system-map.pages.dev`):

```
python3 -I /srv/projects/sites/preview-branch.py ALIAS   # or: show, main
```

Deploy the branch first (`npm run deploy`), switch, then check
`curl -sI -H 'Range: bytes=0-99' https://preview-map.chrisfnicholson.com/data/labels.geojson`
for `206` and `content-range`. Set up and checked 2026-11-28; details in the
sites repo README. It rests on `main` when no branch needs it (switched back 2026-12-05).

Cloudflare's Git integration no longer builds previews. Set it to stop
building production too when this change is merged.

A fresh checkout has no `public/data`, so run
`npm run build:data` (about six minutes) before `npm run deploy`, `npm run dev`
or the tests that read the built map; those tests skip when it is missing.
The smooth-zoom trial is retired (2026-12-05); `/zoom/` is gone, with no redirect.

## When the basemap should be newer

The basemap's tiles are the site's own (`basemap/`, DESIGN.md, "Data"),
read out of OpenFreeMap's weekly planet build, so nothing changes under the
live site when OpenFreeMap publishes. To bring in newer streets and places,
in a worktree from main run `npm run build:basemap` (about 40 minutes: it
reads the district's tiles one by one out of the planet file), then
`npm run build:sheets` for new loading pictures. Commit `basemap/` with
what `build:sheets` changes. A style change that draws a new ground layer,
property or zoom needs it too: the basemap keeps only what the style draws,
and the publish check fails when the style asks for a property the basemap
left out.

## When the drawing code changes

`npm run build:sheets` redraws the sheets, pictures and icons from the
data on disk, so a drawing fix does not bring in RTD's newer data with it.
Commit what it changes outside `public/data` with the
code. `node scripts/publish-check.mjs` run locally gives the same answer
`npm run deploy` will.

## What watches the live site

- Each night a GitHub workflow (`.github/workflows/checks-nightly.yml`) loads
  the live map and fails on a console error, a failed request or a style
  error. A failure opens an issue labelled `found by checks`; the next pass
  closes it.
- The hourly check above, for RTD's data.
- The weekly round (refining.md, `qa/round/`), for how the map looks. Its
  files are in `~/.local/state/rtd-map-round/` of the account that runs it,
  one folder per week; `journalctl --user -u rtd-map-round` shows its runs.

## What has broken before

- The full build stopped at the loading pictures in a fresh worktree:
  `public/vendor` (the map library and fonts) is made by `scripts/vendor.mjs`
  and not committed. `build:sheets` and `build:data` now run it first; a hand
  run of a single script may still need `node scripts/vendor.mjs`.
- A branch preview is made by `npm run deploy`, not by Cloudflare, so no
  check run appears on the commit. Confirm a preview carries the build by
  reading its `/deploy-manifest.json`: the commit must be the branch's head.
- An icon cropped from the map looked the same at two zooms: the map draws in
  steps, so a fractional zoom shows the same sheet. `scripts/icons.mjs` takes
  a wider square at the same zoom and shrinks it instead.
- Planned place names never reached the live map (#1025): `build:data` and
  `build:sheets` cut the ground tiles without running `build:basenames`
  first, so `scripts/tiles.mjs` found no plan to bake and every place drew at
  its centre. Both now plan before the tiles, and the publish check refuses a
  deploy whose `basenames.json` is missing or planned on another ground.
- The live build stamp said `dirty:true` on a clean CI checkout (#1045):
  `npm run build:data` rewrites tracked generated files (the opening view,
  sharing image, icons and manifest, printable card/slide, relay tile grid)
  after checkout, before `deploy.mjs` read `git status --porcelain`. The
  dirty check now ignores only plain worktree edits to those `BUILD_GENERATED`
  paths; staged, deleted, renamed, untracked or other-path edits still count.
  Separately, importing `scripts/bundle-first.mjs` ran its CLI footer, so the
  publish check rewrote `public/js/sheets/first.js` before comparing it; its
  CLI now runs only when invoked as the entry point.

Add each new failure here with how it was found and fixed.
