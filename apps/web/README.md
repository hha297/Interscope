# `@interscope/web` — Interscope Web Portal & Live 3D Map

Next.js 15 (App Router) frontend for **Interscope**, featuring the marketing landing page, interactive live 3D transit map, real OTP2 Journey Planner, Station Inspector, and Unified API documentation.

---

## Features

- **Landing Page (`/`):**
  - Live interactive 3D map preview (`LandingMapPreview`) using flagship `mapbox-3d` + full multi-car consist quality.
  - Region & city coverage directory, features bento, mobile app preview, open-source contribution block, API snippet, and single-open numbered FAQ (`01`–`10`).
- **Live 3D Transit Map (`/[country]/[city]`):**
  - Powered by `@interscope/transit-3d` (`Mapbox GL JS v3`, `MapLibre GL JS v5`, `Three.js`).
  - **6 mutually exclusive basemap modes:** `mapbox-3d` (default, auto local-time `lightPreset`), `mapbox-2d-overlay`, `google-satellite`, `open-bright`, `open-dark`, `osm-standard`.
  - **Quick Search** & **Mode Filter Pills** (`All`, `Bus`, `Tram`, `Metro`, `Train`, `Ferry`).
  - **Journey Planner (`Route`):** real Digitransit OTP2 multi-modal routing, HSL-style proportional timeline bars, **Choose on Map** picking, teardrop origin/destination pins, animated slide swap, and live vehicle hiding without disposing `InstancedMesh` buffers.
  - **Station / Stop Inspector:** click any stop or native Mapbox Standard transit POI to view upcoming departures, jump to nearby live vehicles, or pick **Start here / Destination**.
  - **Display & Layers Panel:** basemap switcher, vehicle style, route badges, underground lines, 3D tilt, and **Yard / Non-revenue Units** toggle.
  - **Vehicle Inspector & Route Roadmap:** follows selected vehicle with dynamic arrow, Follow / Chase / Windshield POV modes, and auto-sized vertically centered vertical stop roadmap.
- **Developer Docs (`/api` & `/api/keys`):**
  - OpenAI / Postman-style docs with sticky numbered scroll-spy sidebar, `cURL` / `TypeScript` / `Python` tabs, copy buttons, and expandable endpoint reference.
- **Localization & Theming:**
  - `en`, `vi`, `fi`, `sv` JSON bundles in `src/i18n/locales/`.
  - Persistent light/dark theme (`data-site-theme` / `data-map-theme`).
  - Typography: **`Chakra Petch`** (Google Fonts).

---

## Styling Architecture (Tailwind v4 + Modular `src/styles/*`)

- `src/app/globals.css` is a minimal entry point (**12 lines**: `@import "tailwindcss";` + modular CSS imports).
- Component-level styling uses **Tailwind CSS v4** (`postcss.config.mjs`).
- Non-Tailwind and domain-scoped styles live in `src/styles/`:
  - `tokens.css` — CSS custom properties & `@layer base` reset
  - `map-gl.css` — MapLibre / Mapbox GL third-party attribution overrides
  - `motion.css` — `@keyframes locatePulse` & smooth accordion grid transitions
  - `map-shell.css`, `map-controls.css`, `map-overlays.css`, `map-responsive.css`
  - `landing.css`, `docs.css`, `auth.css`

---

## Environment Variables (`apps/web/.env.local`)

| Variable | Purpose | Required |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN` | Enables `mapbox-3d` & `mapbox-2d-overlay` + Mapbox Geocoding | Recommended |
| `NEXT_PUBLIC_GOOGLE_3D_TILES_API_KEY` | Enables `google-satellite` (Google Photorealistic 3D Tiles) | Optional |
| `NEXT_PUBLIC_API_BASE_URL` | Override backend API base URL (defaults to `http://localhost:8080`) | No |
| `NEXT_PUBLIC_WS_URL` | Override backend WebSocket URL (defaults to `ws://localhost:8080/api/v1/realtime`) | No |

> **Never commit `.env.local` or expose server-only credentials in `NEXT_PUBLIC_*`.**

---

## Scripts

Run from the monorepo root:

```bash
pnpm --filter @interscope/web dev        # Start Next.js dev server (port 3000)
pnpm --filter @interscope/web typecheck  # TypeScript check (tsc --noEmit)
pnpm --filter @interscope/web build      # Production build
pnpm --filter @interscope/web start      # Run production server
pnpm --filter @interscope/web clean      # Remove .next cache
```

---

## Key Routes

| Route | Description |
| :--- | :--- |
| `/` | Landing page with live 3D map preview & FAQ |
| `/[country]` | Country transit directory |
| `/[country]/[city]` | Full-screen live 3D map |
| `/api` | Unified Transit API (v1) documentation |
| `/api/keys` | Developer API keys portal |
| `/privacy` | Privacy Policy |
| `/terms` | Terms & Data Attribution |
| `/contact` | Support & B2B contact |
| `/embed/map` | Embeddable map view |
