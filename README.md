# Interscope

> **Real-Time 3D Public Transit Tracking Platform** — Watch buses, trams, metros, trains, and ferries move live on an interactive 3D map, inspect upcoming station departures, and plan real multi-modal journeys.

Interscope is an **open-core monorepo** (`pnpm` + Turborepo) designed around a single normalized transit schema (`UnifiedVehicle`) so new cities, countries, and open public transit feeds worldwide can plug in as modular regional adapters.

> **Disclaimer:** Interscope is an independent visualization and route-exploration tool. It does **not** sell tickets, validate fares, or replace official regional transit apps or operators. Always use official operator apps for tickets and legal travel validity.

---

## Key Features

- **Real-Time 3D Fleet Rendering (`@interscope/transit-3d`):**
  - Low-poly `InstancedMesh` rendering with zoom-based LOD, soft contact shadows, multi-car consists & realistic vehicle lengths (articulated buses, trams, coupled commuter trains).
  - Smooth 60fps buffered interpolation with stationary heading lock & dominant rail-axis alignment for parked yard trains.
  - **Follow / Chase / Windshield POV** camera modes with hero `.glb` swap hook and automatic `FOLLOW_RELEASED` on user pan/drag.
  - **Dynamic Zoom Performance Mode** (scales Google 3D Tiles `errorTarget`, defers raycasts & style churn while zooming).
- **6 Mutually Exclusive Basemap Modes:**
  1. `mapbox-3d` — Native Mapbox Standard 3D (default, auto local-time `lightPreset`: dawn / day / dusk / night)
  2. `mapbox-2d-overlay` — Flat top-down 2D transit & heatmap overlay
  3. `google-satellite` — Exclusive Google Photorealistic 3D Tiles across all zooms *(archived imagery; vehicles are live)*
  4. `open-bright` — Lightweight OpenFreeMap bright vector map
  5. `open-dark` — Lightweight OpenFreeMap dark vector map
  6. `osm-standard` — Keyless OpenStreetMap 2D fallback
- **Real Multi-Modal Journey Planner (A → B):**
  - Powered by Digitransit OTP2 GraphQL (`GET /api/v1/plan`) with real rail/metro/tram/bus shapes, exact transfer waits, **Choose on Map** picking, HSL-style proportional timeline bars, and animated swap pins.
  - Route Mode cleanly hides live vehicles without disposing `InstancedMesh` buffers.
- **Station / Stop Inspector:**
  - Click any transit stop or station (including native Mapbox Standard v3 transit POIs) to inspect upcoming departures, `Live` / `Scheduled` status, delay, jump directly to nearby live vehicles, or set as **Start here / Destination**.
- **Layover / Non-Revenue Classification:**
  - Preserves raw feed fidelity in the backend while classifying vehicles as `active`, `layover`, `stale`, or `unknown` and default-hiding parked yard units behind a toggleable layer switch.
- **Unified REST + WebSocket API:**
  - One normalized schema across every region and operator, documented at `/api`.
- **Cross-Platform Web & Mobile:**
  - `apps/web` (Next.js 15 + Tailwind CSS v4 + i18n `en` / `vi` / `fi` / `sv` + `Chakra Petch`)
  - `apps/mobile` (React Native / Expo + Zod-validated `@interscope/bridge-contract`)

---

## Architecture & Monorepo Structure

```text
Interscope/
├── apps/
│   ├── web/                  # Next.js 15 portal, landing page, live 3D map, /api docs
│   ├── backend/              # Fastify REST + WebSocket gateway & OTP2 routing/departures proxy
│   └── mobile/               # React Native (Expo) map-first app hosting @interscope/transit-3d WebView
├── packages/
│   ├── shared-types/         # Zod schemas (UnifiedVehicle, operationalState, route details)
│   ├── bridge-contract/      # Strict Zod-validated RN <-> WebView postMessage contract
│   ├── transit-3d/           # Shared MapLibre/Mapbox + Three.js 3D engine & consist instancer
│   └── adapters/             # Modular per-region ingestion adapters
│       ├── core/
│       ├── digitransit-mqtt/
│       ├── entur/
│       ├── fintraffic-vr/
│       ├── foli/
│       ├── gtfs-rt-generic/
│       ├── hsl-mqtt/
│       ├── itsfactory/
│       ├── mock/
│       └── tallinn/
├── docs/                     # Architecture, API, bridge contract & data source docs
└── scripts/                  # Dev runner (dev-all.mjs) & icon/logo sync
```

---

## Quick Start

### Prerequisites
- **Node.js** `>= 20`
- **pnpm** `>= 10` (`corepack enable` recommended)

### 1. Install dependencies
```bash
pnpm install
```

### 2. Configure environment variables
Copy `.env.example` (if present) or create `.env` at the repo root and `apps/web/.env.local`. Never commit API keys.

**Backend (`apps/backend` / root `.env`):**
| Variable | Purpose | Required |
| :--- | :--- | :--- |
| `PORT` | Backend HTTP/WS port (default `8080`) | No |
| `MOCK_FEEDS` | Set `true` for offline deterministic simulation | No |
| `HSL_FEED_ENABLED` | Enable HSL HFP v2 MQTT realtime stream | No |
| `VR_FEED_ENABLED` | Enable Fintraffic / Digitraffic rail feed | No |
| `DIGITRANSIT_SUBSCRIPTION_KEY` | Needed for OTP2 routing (`/api/v1/plan`), route shapes & stop departures | Recommended |
| `FINTRAFFIC_MOBILITY_API_KEY` | Optional national GTFS-RT v2 feeds | No |

**Web (`apps/web/.env.local`):**
| Variable | Purpose | Required |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN` | Enables `mapbox-3d` & `mapbox-2d-overlay` basemaps + Mapbox Geocoding | Recommended |
| `NEXT_PUBLIC_GOOGLE_3D_TILES_API_KEY` | Enables `google-satellite` (Google Photorealistic 3D Tiles) | Optional |

### 3. Run everything in dev mode
```bash
pnpm dev:all
```
Or run individual apps:
```bash
pnpm --filter @interscope/backend dev
pnpm --filter @interscope/web dev
pnpm --filter @interscope/mobile start
```

### 4. Build, Test & Typecheck
```bash
pnpm build
pnpm test
pnpm typecheck
```

---

## Core API Endpoints

| Method | Path | Description |
| :--- | :--- | :--- |
| `GET` | `/api/v1/health` | Backend health & active adapter status |
| `GET` | `/api/v1/regions` | Supported countries, regions & cities |
| `GET` | `/api/v1/operators` | Connected transit operators & attribution |
| `GET` | `/api/v1/routes` | Active routes filtered by region / mode |
| `GET` | `/api/v1/stops` | Stop search |
| `GET` | `/api/v1/stops/departures` | Live upcoming departures for a stop/station (OTP2) |
| `GET` | `/api/v1/vehicles` | Normalized live vehicles (filter, sort, limit) |
| `GET` | `/api/v1/vehicles/:id` | Single vehicle snapshot |
| `GET` | `/api/v1/vehicles/:id/route` | Route polyline geometry & ordered stops |
| `GET` | `/api/v1/plan` | Multi-modal A → B journey planning (OTP2) |
| `WS` | `/api/v1/realtime` | Low-latency batched vehicle delta stream |

Full interactive reference is available at **`/api`** when running `apps/web`.

---

## Data Sources & Attribution

- Transit feeds are attributed directly on every vehicle payload to their upstream open-data providers (for example **GTFS-Realtime**, **MQTT**, **SIRI**, **HSL / Digitransit**, and **Fintraffic / Digitraffic** under **CC BY 4.0**).
- Basemap attribution dynamically reflects the active provider (**Mapbox**, **Google**, **OpenFreeMap / OSM**, or **© OpenStreetMap contributors**).
- See [`docs/data_sources.md`](docs/data_sources.md) for details.

---

## Contributing

Contributions are welcome — especially new regional adapters implementing the shared `UnifiedVehicle` schema in `packages/shared-types`.

1. Open an issue to propose a new region, bug fix, or improvement.
2. Fork the repository and create a focused branch.
3. Run `pnpm typecheck` and `pnpm test` before opening a Pull Request.
