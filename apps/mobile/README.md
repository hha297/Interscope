# `@interscope/mobile` — Interscope Mobile App (React Native / Expo)

Map-first React Native (Expo) client for **Interscope** that pairs native controls and bottom sheets with the embedded `@interscope/transit-3d` WebView renderer.

> **Disclaimer:** Interscope is an independent real-time visualization tool. It does not sell tickets or replace official regional transit apps.

---

## Architecture Boundary (`@interscope/bridge-contract`)

- **WebView (`@interscope/transit-3d`) owns:** MapLibre/Mapbox GL JS, Three.js scene, `InstancedMesh` rendering, interpolation, LOD, shaders, and direct WebSocket streaming.
- **React Native (`apps/mobile`) owns:** Top search bar, mode filter pills, City Picker, Display & Layers modal, `BottomInspectorSheet`, geolocation (`expo-location`), theme/language toggles, and external official ticket links.
- **No high-frequency GPS over `postMessage`:** All RN ↔ WebView commands are strictly typed and Zod-validated via `@interscope/bridge-contract` (`MAP_SET_REGION`, `MAP_SET_FILTERS`, `MAP_SET_THEME`, `MAP_SET_QUALITY`, `MAP_FOLLOW_VEHICLE`, `FOLLOW_RELEASED`).

---

## Features

- **Full-screen 3D Map WebView** with 6 mutually exclusive basemap modes (`mapbox-3d` default, `mapbox-2d-overlay`, `google-satellite`, `open-bright`, `open-dark`, `osm-standard`).
- **Top Search & Mode Filters** (`All`, `Bus`, `Tram`, `Metro`, `Train`, `Ferry`) + **Locate Me** button.
- **Bottom Vehicle Inspector Sheet** with live telemetry, **Follow / Chase / POV** toggle, and external operator ticket links (hidden on layover/non-revenue units).
- **City & Region Picker** (country → region → city) matching the web experience.
- **Display & Layers Modal** with basemap picker, quality tiers (`high` / `balanced` / `battery_saver`), route badges, 3D tilt, theme, and language switches.
- **Typography:** **`Chakra Petch`** via `@expo-google-fonts/chakra-petch`.

---

## Tech Stack

- **Expo** `~58.1.5` / **React Native** `0.88.2` / **React** `19.3.0`
- **WebView:** `react-native-webview`
- **State:** `zustand`
- **Location:** `expo-location`
- **Fonts:** `expo-font` + `@expo-google-fonts/chakra-petch`
- **Icons:** `react-native-svg`

---

## Getting Started

Run from the monorepo root:

```bash
# Install dependencies (once)
pnpm install

# Start unified dev stack (backend + web + Expo LAN)
pnpm dev:all

# Or start mobile only
pnpm --filter @interscope/mobile start
pnpm --filter @interscope/mobile android
pnpm --filter @interscope/mobile ios

# Clear Metro cache after adding font/native packages
pnpm --filter @interscope/mobile start --clear

# Typecheck
pnpm --filter @interscope/mobile typecheck
```

Make sure your phone and dev machine are on the same LAN when testing with **Expo Go**, and that `apps/web` + `apps/backend` are running so the embedded WebView can load `/embed/map`.

---

## Project Structure

```text
apps/mobile/
├── App.tsx                         # Main map-first screen & WebView bridge host
└── src/
    ├── theme.ts                    # FONT (Chakra Petch), palette & light/dark surface tokens
    ├── i18n.ts                     # Mobile translations
    ├── stores/transitStore.ts      # Zustand state (region, theme, quality, filters)
    ├── utils/tickets.ts            # External official operator ticket URLs
    └── components/
        ├── BottomInspectorSheet.tsx
        ├── CityPickerModal.tsx
        ├── LayersModal.tsx
        └── TransitIcons.tsx
```
