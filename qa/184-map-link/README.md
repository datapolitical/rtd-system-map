# Issue #184: link the map from chrisfnicholson.com

Status: **waiting on Chris's placement choice.** The site change lives in
another repository (`datapolitical/chrisfnicholson`), so this branch carries
the decision material and ready-to-apply patches, not a deployed link.

The issue's done-when has two parts: the map is linked from the main site,
and Chris has approved where it sits. The second part cannot be settled in
this run. Options, real-page pictures, measurements and patches are below.

## What the main site is

- Source: `https://github.com/datapolitical/chrisfnicholson`, page
  `index.md`, menu `_config.yml`.
- Live page captured 2026-12-14 from source commit `99a18d4` (the site's own
  `site:` comment).
- It is always dark. Credits says "It is always in dark mode because light
  mode looks terrible." Light and dark captures are identical: body
  `rgb(10, 10, 10)`, text `rgb(255, 255, 254)` in both.
- Existing menu is Recipes, Crosswords, Cocktails in one-word labels.
- The link target, `https://map.chrisfnicholson.com/`, answers HTTP 200 with
  the title "RTD system map".

## Before

| Mobile 390 | Desktop 1440 |
| --- | --- |
| ![Before, mobile](baseline/mobile-dark-viewport.png) | ![Before, desktop](baseline/desktop-dark-viewport.png) |

## Options

All pictures are the real live page with only the proposed HTML substituted
before load, so the theme, fonts and layout are the site's own. Mobile is
390x844, desktop 1440x900.

### A. Homepage line (recommended)

Add one sentence to the first paragraph:

> While you're here, check out my favorite recipes and find a good cocktail.
> I also made [an unofficial map of RTD buses and trains](https://map.chrisfnicholson.com/).

| Mobile 390 | Desktop 1440 |
| --- | --- |
| ![Option A, mobile](option-a-home/mobile-dark-viewport.png) | ![Option A, desktop](option-a-home/desktop-dark-viewport.png) |

- The link is visible without scrolling on 390x844: its box starts at y=361
  and is one 16px line.
- The first paragraph grows from 51px to 77px tall on mobile (+26px); the rest
  of the page moves down by 26px.
- Desktop first paragraph grows from 29px to 58px (+29px); the link sits on
  the same opening line and wraps with the sentence.
- No menu item, style, or other page changes. No horizontal overflow at 320,
  360, 375 or 390px. At 320 the link wraps onto two lines but stays in the
  column.
- Link colour `#68f` on `#0a0a0a` is 6.16:1 contrast.

### B. Top menu item "Map"

Add `- { title: Map, icon: map, url: "https://map.chrisfnicholson.com/" }` to
`navigation:` in `_config.yml`.

| Mobile 390 | Desktop 1440 |
| --- | --- |
| ![Option B, mobile](option-b-nav/mobile-dark-viewport.png) | ![Option B, desktop](option-b-nav/desktop-dark-viewport.png) |

- Most discoverable: on every page, directly under the profile photo.
- **Desktop side effect:** the theme lays menu links out inline-block inside
  the 172.8px sidebar. "Cocktails" and "Map" fit on one row, so the menu reads
  Recipes / Crosswords / Cocktails Map. The previous three items each had
  their own row. Keeping one item per row needs a theme/CSS change, which is
  beyond "no redesign".
- Mobile 390: links at x=36..354, 36px clear on each side (baseline is 64px),
  nav height unchanged, no overflow. At 320 the first link starts at x=1 and
  the last ends at x=319: fits with a 1px edge, visibly cramped.
  ![Option B, 320px](option-b-nav/small-dark-viewport.png)
- A more descriptive label does not fix the fit: "Transit" makes the page
  328px wide at 320 (+8px overflow); "RTD map" wraps onto two lines at 360
  and 320.

### C. Both

Patch and pictures combine A and B. It inherits B's desktop "Cocktails Map"
row.

| Mobile 390 | Desktop 1440 |
| --- | --- |
| ![Option C, mobile](option-c-both/mobile-dark-viewport.png) | ![Option C, desktop](option-c-both/desktop-dark-viewport.png) |

## Recommendation

**Option A.** It is a single sentence in the site's existing voice, visible
on the first phone screen, and leaves the theme's menu alone. Option C adds
menu prominence if Chris wants the link on every page, at the cost of the
"Cocktails Map" row on desktop. Option B alone has that row without the
homepage explanation and is not recommended.

The wording keeps "unofficial", matching the map's own line and the
2026-11-25 decision on #187 ("unofficial, not an RTD product"). It can change
without changing the placement: for example "I also made [an unofficial RTD
system map](https://map.chrisfnicholson.com/)" is shorter, or the map can be
folded into the recipes/cocktails sentence.

## Patches

Apply from the root of a `chrisfnicholson` checkout:

- `patches/option-a-home.patch` (recommended)
- `patches/option-b-nav.patch`
- `patches/option-c-both.patch`

All three pass `git apply --check` against `99a18d4`. Example:

```bash
git checkout -b map-link
git apply /path/to/qa/184-map-link/patches/option-a-home.patch
git add index.md
git commit -m "Add a homepage link to the RTD system map"
```

The menu patch uses an absolute URL; Jekyll 4.3's `relative_url` filter
returns absolute URLs unchanged, verified in the filter source. The site
deploys automatically from `main` through Cloudflare Pages; no local build
or manual deploy is part of this issue.

## Verification done here

- Captured the live page at 390x844 and 1440x900, dark and light, plus 320x568
  for the menu fit, with Chromium and no console errors.
- Read the baseline and the A, B and C pictures above.
- Confirmed the link target is HTTP 200, title "RTD system map".
- Confirmed the three patches apply cleanly to the current main of
  `datapolitical/chrisfnicholson`.


## Resolution (2026-12-14)

Chris chose **B: "Map" in the top menu** (decisions-1214), not the homepage
sentence. The change was applied in `datapolitical/chrisfnicholson` as PR #99
(merged to `main` 2026-12-14): one line in `_config.yml` navigation,
`- { title: Map, icon: map, url: "https://map.chrisfnicholson.com/" }`,
matching the existing Recipes/Crosswords/Cocktails entries. Live verification
pending Cloudflare Pages deploy flip.

## Still needed from Chris

1. Pick a placement: Homepage line (A), Top menu (B), Both (C), or somewhere
   else (comment with the place).
2. Approve the sentence if A or C is picked.

Once he picks, apply the matching patch in the `chrisfnicholson` repository,
merge it to its `main`, and check the deployed page.
