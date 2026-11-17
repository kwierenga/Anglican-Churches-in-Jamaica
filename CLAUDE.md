# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run dev          # Start dev server (auto-builds data first, opens http://localhost:5177)
npm run build        # Production build: build data → vite build → copy assets → prerender
npm run build:data   # Rebuild JSON indices from CSV sources only
npm run fetch:news   # Scrape news/events from the Diocese and the Gleaner
npm run add:media    # Manage church media attachments
npm run sync:cures   # Refresh the cure column from the diocesan directory (dry run; --apply to write)
```

## Architecture

React 19 + TypeScript SPA built with Vite. Deployed to GitHub Pages at base path `/Anglican-Churches-in-Jamaica/`.

### Routing & State

History-based routing with real URLs (`/`, `/churches`, `/church/:id`, `/about`, `/news`, etc.) implemented in `src/lib/router.ts` using `useSyncExternalStore`. Links render genuine `<a href>` values via `to()`; a delegated click handler turns same-origin clicks into `pushState` navigations. Query parameters (`?parish=Kingston&class=cathedral`) managed the same way in `src/lib/state.ts`. No routing library — all URL-driven.

Because the URLs are real, `scripts/prerender.tsx` must emit a matching `dist/<route>/index.html` for every route, plus `404.html` as the GitHub Pages SPA fallback. Add a route to the router and you must add it there too, or a hard refresh 404s.

**Important:** `useSyncExternalStore` snapshots must return cached primitives, not new objects on every call.

### Prerendering

`scripts/prerender.tsx` runs after `vite build`. Every page gets the site frame (header, footer) as static HTML; church and parish pages also get their full content — narrative, photographs, key facts, nearby churches, the parish story — rendered with `renderToStaticMarkup` from the same React components the browser uses, plus per-page meta tags, JSON-LD (`Church` or `LandmarksOrHistoricalBuildings` for ruins, and `BreadcrumbList`) and a sitemap whose `<lastmod>` is each narrative's last git commit (the deploy workflow checks out with `fetch-depth: 0` for this). The page's data is embedded as JSON (`src/lib/prerendered.ts`, `<script id="acj-page-data">`) and the root div carries `data-prerender="church|parish|shell"`; `src/main.tsx` loads that page module before mounting, so React's first paint is the finished page rather than a Suspense fallback.

This relies on a split between views and pages. `Layout`, `HeaderView`, `FooterView`, `ChurchArticle` and `ParishView` in `src/components/` are pure markup: they take a `href(path)` builder and must not touch the router, `window` or `document`. `Header`, `Footer`, `ChurchDetailPage` and `ParishPage` wire them to the live router and add the browser-only parts (search box, lightbox, Leaflet map), passed in through props. `src/lib/href.ts` builds URLs identically in Node and the browser; `src/lib/nav.ts` holds the nav lists both render.

### Data Pipeline

CSV files in `data/` are the source of truth:
- `data/churches.csv` — 299 churches with id, name, parish, classification, status, coordinates, town, dates, building condition
- `data/media.csv` — image/video links (Cloudinary URLs) keyed by church_id

`scripts/build-data.ts` validates CSVs with Zod schemas (`src/lib/schemas.ts`) and outputs minified JSON to `data/build/`:
- `search-index.json` — the catalogue every list, the directory map and Fuse.js search run on (carries `photos`, `thumb`, `shared` per church)
- `church/<id>.json` — one file per church: facts, media, clergy named in its narrative, the five nearest churches. A church page fetches this and its markdown, not the site-wide indices.
- `churches.geo.json` — GeoJSON, the open-data copy of the catalogue
- `media-index.json` — media grouped by church ID
- `architecture-index.json` / `clergy-index.json` — derived from the narratives

The homepage's featured and gallery tiles live in `src/lib/featured.ts`; the build fails if a tile does not resolve to a church and one of its media rows.

Church history content lives as markdown files in `content/churches/` — one per church, all 299 present. Parish-level history (founding, slavery, Emancipation, disestablishment) lives once in `content/parishes/<slug>.md` and is shown on the parish page; a narrative that used to repeat it carries one italic pointer sentence (`POINTER_PREFIX` in `scripts/boilerplate-text.ts`) instead. `scripts/boilerplate-report.ts` writes `boilerplate-report.md`, listing text repeated word for word across 5+ narratives; `scripts/move-boilerplate.ts` moves shared History paragraphs to the parish pages and never overwrites an existing parish file. The build warns when a paragraph is shared by 5+ narratives again, and the `/data` page flags narratives whose text is mostly repeated.

Column meanings (decided Sept 2026 — keep them separate):
- `classification` is what the building is: cathedral / parish_church / church / chapel / ruin. "Mission" is not a class — almost every rector-less congregation is a mission of some cure, so the narrative states the cure instead.
- `status` is the congregation (active / inactive / ruin); `building_condition` (damaged / destroyed, usually empty) is the building. A congregation worshipping in a school after Hurricane Melissa is `active` + `destroyed`, not `ruin`.
- `parish` is the civil parish the building stands in, even when its cure or deanery is in another (Clifton Lodge: St. Ann, St. Mary deanery).
- `founded` (congregation), `built` (present building), `consecrated` (present building) are different facts; fill one only with a source, cited in `dates_source`.
- `town` is a place name only — no parentheticals or "District"; it feeds `displayName`. Kingston churches use their street (known that way).
- `cure` is the id of the cure's first-listed church, as the Diocese groups congregations under one rector (that church carries its own id); blank when the Diocese no longer lists the congregation. Don't edit it by hand: `scripts/sync-cures.ts` parses the three region directory pages, matches entries to ids (spelling differences live in its `ALIASES`), and reports unmatched entries and status disagreements instead of guessing. The build fails if a `cure` names a missing church or a head that doesn't point at itself, and writes each church's cure-mates into its `church/<id>.json`.

Ids are URLs, so they are kept when a church's town or parish is corrected; an id's parish suffix is not a reliable guide to its parish — read the `parish` column.

**`displayName`:** the 299 churches share only ~118 distinct dedications ("St. Paul's" ×15), so `build-data.ts` derives a `displayName` that appends the town wherever a dedication is shared (names are compared with apostrophes normalised). Use it anywhere a church name stands alone (search results, `<title>`, map tooltips, share cards, clergy index); use plain `name` only where the town is already displayed in an adjacent column. The build warns if any `displayName` is still ambiguous.

### News/Events Feed

`scripts/fetch-news.ts` scrapes the Diocese (Cheerio, with publish dates from its WordPress REST API) and Gleaner coverage (via Google News RSS, source-filtered). Items within 6 months are kept; undated items are dropped; future dates become Events, past dates become News, judged by Jamaica's calendar date (`todayInJamaica()` in `src/lib/feed.ts`). Existing manually-edited items in `data/feed.json` win on merge. The deploy workflow runs the scraper but never commits, so each run also carries forward the scraped items of the *deployed* feed; hand-written items come only from the repo. It also writes `data/feed-meta.json` (run timestamp + per-source health), which the News page reads to show when the feed was last checked. A GitHub Actions workflow triggers this weekly.

ACNS (anglicannews.org) was a third source but is retired: the site returns 403 to non-browser clients regardless of User-Agent, and publishes no working RSS.

Every feed item must lead somewhere — `src/lib/feed.ts` resolves the article URL, else the parish page it concerns, else the publisher's site.

### Map

Abstract `MapAdapter` interface in `src/adapters/` with Leaflet (default) and ArcGIS implementations. Selected at runtime via `VITE_MAP_ADAPTER` env var. Churches are colour-coded by parish; the 14 parish colours live in `src/lib/parishes.ts` (`PARISH_COLOR`) and are shared by the map and the UI. They are saturated map colours — use them for accent bars, dots and rules only, never as text. Parish centres and zoom levels are in the adapter.

The directory (`DirectoryPage`) is three columns from `lg` (1024px). Below that the map sits on top, the filters below, the parish chips are one scrolling row above the map, and the selected church opens as a bottom sheet over the map. Leaflet's own z-indexes (up to 1000) are contained with `isolation: isolate` in `theme.css` so they stay under the sticky header and the sheet.

### Search

Fuse.js with lazy-loaded compact index from `search-index.json`. Configured with 0.3 threshold on `displayName`, `name` and `town`.

## Styling

TailwindCSS with ecclesiastical theme:
- Colors: crimson (`#8B0000`), gold (`#B8860B`), navy (`#1E2D4E`), ivory, parchment
- Fonts: "EB Garamond" (headings), "Crimson Text" (body)
- Max content width: `max-w-site` (1140px)

**Colour rules (accessibility):**
- `gold` and `gold-bright` fail WCAG AA as text (3.2:1 and 2.6:1). Use them for rules, borders, and gold-on-dark only. For gold text on a light surface use `gold-deep` (`#8A6508`, 5.3:1 on white).
- `text-gray-400` is 2.5:1 — never use it for text; `text-gray-500` is the lightest passing grey.
- Gold is decoration only. Every status / category / state chip comes from `src/components/Badge.tsx`, which owns the semantic tones — don't hand-roll `bg-*` chips in pages.
- Any animation longer than five seconds needs a pause control and a `prefers-reduced-motion` guard (see the homepage ticker).

## React 19 Note

Never use `import React from 'react'` — the tsconfig uses `jsx: react-jsx` so React has no default export.

## Deployment

GitHub Pages via `.github/workflows/deploy.yml` on push to main. The workflow runs `fetch:news` then `build`. A separate workflow triggers weekly news refresh.
