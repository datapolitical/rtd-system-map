# Issues to file (grouped from #987 share check)

The GitHub Actions token lacks permission to create issues. These are the grouped issues that should be filed manually.

---

## Issue 1: Missing Twitter meta tags + og:url on deep links

**Title:** Missing Twitter meta tags (twitter:image, twitter:title, twitter:description) and og:url on deep links

**Body:**
The live site's `index.html` includes only `twitter:card` but not `twitter:image`, `twitter:title`, or `twitter:description`. Twitter falls back to og:* tags, but explicit Twitter tags give better control over the card appearance.

Also, on deep-link pages (station, route), `og:url` points to the base URL (`https://map.chrisfnicholson.com/`) instead of the actual deep-link URL. The canonical link correctly includes the hash.

**Evidence:** qa/987-share-check/results.json, qa/987-share-check/REPORT.md

**Labels:** meta, sharing

---

## Issue 2: Deep links serve generic link previews (no view-specific title/image/description)

**Title:** Deep links (station, route, Go) serve generic meta tags — no view-specific link previews

**Body:**
When a user shares a deep link (e.g., a station view `https://map.chrisfnicholson.com/#12.5/39.7392/-104.9903` or a route view), all link-preview bots receive the same generic meta tags as the home page:
- `og:title`: "RTD system map" (not "Union Station" or "Route 16")
- `og:description`: generic map description
- `og:image`: the whole-district rail map (not the station/route view)
- `og:url`: base URL

This is a fundamental limitation of a client-side SPA: link-preview bots don't execute JavaScript, so they never see the view-specific content.

**Possible approaches:**
- Server-side rendering (SSR) for the initial HTML with view-specific meta tags
- Cloudflare Pages Functions / edge middleware to inject meta tags based on the URL hash
- Static generation of meta tag variants for known shareable views (stations, routes)

**Evidence:** qa/987-share-check/results.json (station and route link types show identical og:* tags to home), qa/987-share-check/REPORT.md

**Labels:** sharing, architecture, meta

---

## Issue 3: theme-color doesn't respect user's theme; og.png vs social-preview.png mismatch

**Title:** theme-color meta tag is static (light only); og.png differs from sharing kit's social-preview.png

**Body:**
Two visual consistency issues:

1. **theme-color**: The `meta[name="theme-color"]` is hardcoded to `#f5f3ef` (light theme ground colour) in `index.html`. It doesn't update when the user switches to dark theme (where the ground is `#0e141d`). On mobile browsers that use theme-color for browser chrome, dark-theme users see a light-coloured bar.

2. **og.png vs social-preview.png**: The sharing kit (`docs/sharing.md`) documents `docs/social-preview.png` (1280×640) as "the 1280×640 card for a link preview", but the live site serves `public/og.png` (1200×630) as `og:image`. They are different images with different aspect ratios (1.90 vs 2.0) and different content (designed card vs. map screenshot). They should be aligned.

**Evidence:** qa/987-share-check/results.json (theme-color always #f5f3ef), qa/987-share-check/results/og-image.png vs qa/987-share-check/results/social-preview.png, qa/987-share-check/REPORT.md

**Labels:** meta, sharing, visual

---

## Issue 4: No Go trip link format identified / tested

**Title:** Go trip link sharing not tested — no distinct Go URL format found

**Body:**
The issue mentions checking "a Go trip link if one exists". The current map uses hash-based routing (`/#zoom/lat/lon`) for all views. No distinct "Go trip" URL format (e.g., with a trip ID or stop/route parameters) was identified in the codebase. If Go mode generates shareable links, they would have the same generic-preview problem as station/route links.

**Action:** Confirm whether Go mode produces shareable URLs and, if so, add them to the share check.

**Labels:** sharing, go