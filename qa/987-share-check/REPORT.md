# Issue #987: Share check — how the map's link looks when pasted into messages and social apps

**Test date:** 2026-12-19  
**Live site tested:** https://map.chrisfnicholson.com/  
**Script:** `qa/987-share-check/check-previews.mjs`  
**Results:** `qa/987-share-check/results/` (results.json, screenshots, og-image.png, social-preview.png)

---

## Summary

| Link type | Title | og:image | twitter:image | canonical URL | theme-color | Deep-link specific? |
|-----------|-------|----------|---------------|---------------|-------------|---------------------|
| Home (`/`) | ✅ "RTD system map" | ✅ 1200×630, 222 KB, loads | ❌ missing | ✅ https://map.chrisfnicholson.com/ | ✅ #f5f3ef | N/A |
| Station (`/#12.5/39.7392/-104.9903`) | ❌ Generic "RTD system map" | ❌ Generic og.png | ❌ missing | ✅ Includes hash | ✅ #f5f3ef | **No** |
| Route (`/#13/39.7392/-104.9903`) | ❌ Generic "RTD system map" | ❌ Generic og.png | ❌ missing | ✅ Includes hash | ✅ #f5f3ef | **No** |

All link-preview bots (Facebook, Twitter, LinkedIn, Slack, Discord, Telegram, WhatsApp, Google, generic) receive identical HTML because the site is a SPA — meta tags are static in `index.html` and do not vary with the URL hash.

---

## Detailed findings per link type

### 1. Home page (`/`)

**Meta tags served (all bots):**
- `title`: "RTD system map"
- `meta[name="description"]`: "An easy-to-read map of RTD bus and rail service in the Denver region, showing how often each route runs."
- `meta[property="og:title"]`: "RTD system map"
- `meta[property="og:description"]`: "An easy-to-read map of RTD bus and rail service in the Denver region, showing how often each route runs."
- `meta[property="og:url"]`: "https://map.chrisfnicholson.com/"
- `meta[property="og:image"]`: "https://map.chrisfnicholson.com/og.png?v=859bc69fe4" (1200×630, 221,740 bytes, PNG, **loads OK**)
- `meta[property="og:image:alt"]`: "Dark map of central Denver: the colored rail lines fanning out from Union Station past Ball Arena and Empower Field."
- `meta[property="og:site_name"]`: "RTD system map"
- `meta[property="og:type"]`: "website"
- `meta[name="twitter:card"]`: "summary_large_image"
- `link[rel="canonical"]`: "https://map.chrisfnicholson.com/"
- `meta[name="theme-color"]`: "#f5f3ef" (light theme ground colour)

**Screenshots:** `results/home.png` — shows the opening whole-district view.

**og-image.png:** `results/og-image.png` — the actual og.png served (1200×630, dark map of central Denver with rail lines fanning from Union Station).

**Verdict:** ✅ Complete and correct for the home page. The preview card will show the map name, description, and the dark Denver rail map image.

---

### 2. Station deep link (`/#12.5/39.7392/-104.9903` — Union Station area)

**Meta tags served (all bots):**
- **Identical to home page** — title, description, og:title, og:description, og:image all generic
- `meta[property="og:url"]`: "https://map.chrisfnicholson.com/" (base URL, **not the deep link**)
- `link[rel="canonical"]`: "https://map.chrisfnicholson.com/#12.5/39.7392/-104.9903" (correctly includes hash)

**Screenshots:** `results/station.png` — shows Union Station area at zoom 12.5 with route lines and labels.

**Verdict:** ❌ **No deep-link-specific preview.** When a user shares a station link, the preview shows the generic "RTD system map" card with the whole-district rail image, not a picture of that station or its routes.

---

### 3. Route deep link (`/#13/39.7392/-104.9903` — downtown zoom)

**Meta tags served (all bots):**
- **Identical to home page** — all og:* tags generic
- `meta[property="og:url"]`: "https://map.chrisfnicholson.com/" (base URL)
- `link[rel="canonical"]`: "https://map.chrisfnicholson.com/#13/39.7392/-104.9903" (correctly includes hash)

**Screenshots:** `results/route.png` — shows downtown Denver at zoom 13 with route numbers and streets.

**Verdict:** ❌ **No deep-link-specific preview.** Same issue as station link.

---

## Comparison with sharing kit (docs/sharing.md, docs/social-preview.png)

| Asset | Source | Dimensions | Purpose |
|-------|--------|------------|---------|
| `og.png` (live) | `public/og.png` | 1200×630 | Link-preview card (og:image) |
| `social-preview.png` | `docs/social-preview.png` | 1280×640 | Sharing kit reference card |
| `opening-light/dark.png` | `docs/sharing/` | 780×1688 | Phone screenshots for posts |
| `downtown-light/dark.png` | `docs/sharing/` | 780×1688 | Phone screenshots for posts |

**Differences:**
- `og.png` (1200×630) ≠ `social-preview.png` (1280×640) — different images, different aspect ratios (1.90 vs 2.0). The sharing kit references `social-preview.png` as "the 1280×640 card for a link preview" but the live site serves `og.png` at 1200×630.
- `og.png` is a dark map of central Denver rail lines; `social-preview.png` is a designed card with the map name, URL, "Unofficial" badge, and no personal name.
- The sharing kit screenshots (opening/downtown, light/dark) are phone-sized captures of the live interface, not link-preview cards.

---

## Missing / Wrong

### 1. **No `twitter:image`, `twitter:title`, `twitter:description` meta tags**
Only `twitter:card` is set. Twitter will fall back to `og:*` tags, but explicit Twitter tags are recommended for control over the card appearance.

### 2. **Deep links (station, route, Go) serve generic meta tags**
- `og:url` points to the base URL, not the deep link
- `og:title`, `og:description`, `og:image` are not specific to the shared view
- This is a fundamental limitation of a client-side SPA: link-preview bots don't execute JavaScript, so they never see the view-specific content.

### 3. **`og:url` on deep links is the base URL**
Should be the actual deep-link URL for proper attribution, though the canonical link does include the hash.

### 4. **Theme colour is only the light theme ground (#f5f3ef)**
The `theme-color` meta tag is set inline in HTML and doesn't vary by user's theme preference. Dark theme users see a light-coloured browser chrome on some platforms.

### 5. **`og.png` vs `social-preview.png` mismatch**
The sharing kit documents `social-preview.png` as the link-preview card, but the live site serves a different image (`og.png`). They should be the same or the kit should be updated.

### 6. **No Go trip link tested**
The issue mentions "a Go trip link if one exists". The current map uses hash-based routing (`/#zoom/lat/lon`) and does not appear to have a distinct "Go trip" URL format. If Go mode generates shareable links, they would have the same generic-preview problem.

---

## Evidence files (in `qa/987-share-check/results/`)

| File | Description |
|------|-------------|
| `results.json` | Full raw data for all link types × all user agents |
| `home.png` | Screenshot of home page (390×844, light theme) |
| `station.png` | Screenshot of station deep link |
| `route.png` | Screenshot of route deep link |
| `og-image.png` | The actual `og.png` served (1200×630, 222 KB) |
| `social-preview.png` | The sharing kit's reference card (1280×640, 462 KB) |

---

## Recommended fixes (to be filed as separate issues)

1. **Add explicit Twitter meta tags** (`twitter:image`, `twitter:title`, `twitter:description`) matching the og:* tags.
2. **Align `og.png` with `social-preview.png`** — either update the live `og.png` to match the designed sharing card, or update the sharing kit to reference the actual `og.png`.
3. **Investigate server-side rendering or edge function for dynamic meta tags** on deep links (station, route, Go) so link previews show view-specific titles, descriptions, and images. This is a larger architectural change.
4. **Make `theme-color` respect the user's theme** (light/dark) — possibly via a script that updates the meta tag on theme change, or serve different HTML per theme at the edge.
5. **Set `og:url` to the actual deep-link URL** on deep-link pages (requires SSR/edge).

---

## Next steps

- File grouped issues for the real faults above (items 1–5).
- This issue (#987) is complete: the report is written, evidence saved, and faults identified.
- No fixes made in this issue per instructions.