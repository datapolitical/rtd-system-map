# Sharing kit

Everything needed to tell people about the map in one place. The 2026-11-25
decision: the sharing post, link-preview card and GitHub page carry no personal
name, and every version keeps the line "unofficial, not an RTD product". This
kit follows that decision.

**Open the map: [map.chrisfnicholson.com](https://map.chrisfnicholson.com)**

## One-paragraph description

> A map of every RTD bus and train line in the Denver region that shows how
> often each one comes, not just where it goes. It opens on the whole network
> and zooms continuously to street detail; tap a line, station, stop or
> FlexRide zone for what runs there, or switch to Live to see where vehicles
> are and what is coming in the next 90 minutes. It is built for a phone in one
> hand, keeps working offline after one visit, and puts the view in the
> address so a link opens the same place. It is unofficial: built from RTD's
> public data, not an RTD product, and not affiliated with RTD.

## Short post

For Bluesky (254 characters, within its 300-character limit) or an email:

> A map of every RTD bus and train line in the Denver region that shows how
> often each one comes, not just where it goes. Built for phones, works offline
> after one visit: map.chrisfnicholson.com. Unofficial, made from RTD's public
> data; not an RTD product.

Email subject line:

> A map of Denver's transit, by how often it comes

## Screenshots

Phone size, 390 x 844 CSS px at 2x (780 x 1688 px), taken from the live map in
light and dark. The whole-district view is the view the map opens on. The
downtown view shows Union Station and the route numbers beside their streets.

| Light | Dark |
| --- | --- |
| <img src="sharing/opening-light.png" width="300" alt="The RTD system map on a phone, light theme, showing the opening view of the whole network with rail lines, station names and the map controls"> | <img src="sharing/opening-dark.png" width="300" alt="The same opening view of the RTD system map on a phone in the dark theme"> |
| <img src="sharing/downtown-light.png" width="300" alt="Downtown Denver on the map in the light theme, with Union Station's line letters and bus route numbers beside their streets"> | <img src="sharing/downtown-dark.png" width="300" alt="The same downtown Denver view of the map in the dark theme"> |

Files:

- `docs/sharing/opening-light.png`, `docs/sharing/opening-dark.png`
- `docs/sharing/downtown-light.png`, `docs/sharing/downtown-dark.png`

## Link-preview card

The link preview the site serves is `public/og.png` (1200 x 630): central Denver
on sheet 2 in the dark theme, with the interface hidden. The build takes it from
the site it just built (`scripts/og-image.mjs`, run by `scripts/poster-build.mjs`)
and gives the `og:image` link its hash as `?v=`, so an app that keeps a preview by
address fetches the new one. `node scripts/og-image.mjs` makes it again by hand
from the live site.

`docs/social-preview.png` is a separate designed card, 1280 x 640 (GitHub's
repository preview size). It carries the map name, the address, "Unofficial"
and "built from RTD's public data", and no personal name. It is for the
repository page and posts, not the link preview.

## Notes for whoever posts it

- Keep the "unofficial, not an RTD product" wording. It is in the description,
  the short post and the card.
- Use the live link, not a local or preview address.
- Regenerate the screenshots after a drawing or data change with
  `PORT=8788 node qa/187-sharing/capture.mjs`, then read the four pictures
  before using them.
