# System Design & Technical Architecture

**Project:** Real-Time 3D Public Transit Tracker  
**Architecture Style:** Monorepo (Open-Core) + Hybrid Mobile (React Native UI + Embedded WebGL 3D Core) + Adapter-Based Backend  
**Initial Target:** Finland (HSL, Fintraffic VR, Waltti) → Global via GTFS-RT

---

## 1. High-Level System Architecture

```text
[ Upstream Open Feeds: HSL MQTT | Fintraffic VR | Entur | GTFS-RT ]
                                │
                                ▼
              ┌───────────────────────────────────┐
              │    Ingestion Workers (Go/Node)    │  ◄── On-demand per active region
              │  (Adapter -> Normalize -> Snap)   │      (Finland always-on)
              └─────────────────┬─────────────────┘
                                │
                  ┌─────────────┴─────────────┐
                  ▼                           ▼
         [ Redis (Hot State) ]       [ PostgreSQL + PostGIS ]
         Live positions + GEOSEARCH  Routes, stops, GTFS shapes,
         (TTL 30-60s + Pub/Sub)      delay history, API keys
                  │
                  ▼
        [ WebSocket / REST Gateway ]  (Cloudflare + Caddy)
          │                      │
          ▼                      ▼
   [ Mobile App (RN) ]     [ Web Portal (Next.js) ]
   └─ Local WebView Core   └─ Lite 3D Viewer + SEO + API Docs
      (MapLibre+Three.js)
```

---

## 2. Monorepo Structure (Open-Source Ready)

```text
transit-3d/
├── packages/
│   ├── transit-3d/          # Shared MapLibre GL + Three.js engine + livery shader
│   ├── bridge-contract/     # Shared TypeScript interfaces for RN <-> WebView postMessage
│   └── adapters/            # Modular feed adapters (hsl-mqtt, fintraffic-vr, entur, gtfs-rt)
├── apps/
│   ├── mobile/              # React Native (iOS & Android) native UI, GPS, Push, IAP
│   ├── web/                 # Next.js (Landing, SEO route previews, Developer API tab)
│   └── backend/             # Ingestion workers, map-matching, Redis/Postgres, WS/REST API
└── assets/
    ├── models/              # Low-poly Draco-compressed .glb base models (10–30 KB each)
    └── liveries/            # City & operator color/mapping JSON files
```

*Architectural benefit:* Adding a new city requires only a PR to `assets/liveries/` (and an adapter in `packages/adapters/` if the city does not use standard GTFS-RT).

---

## 3. Complete Tech Stack Breakdown

| Layer | Technology | Purpose |
| :--- | :--- | :--- |
| **Monorepo** | `pnpm` workspaces + `Turborepo` | Shared types, assets, and cached builds across web, mobile, and backend. |
| **Mobile App** | **React Native (TypeScript)** + `Zustand` + `@gorhom/bottom-sheet` | Native UX, gestures, search, favorites, push alerts, RevenueCat IAP. |
| **Embedded 3D Core** | **MapLibre GL JS** + **Three.js** (`CustomLayerInterface`) | Hardware-accelerated 3D map synchronized directly with the Three.js camera matrix. |
| **Web Portal** | **Next.js (TypeScript)** + Tailwind CSS + Scalar/OpenAPI | SEO landing pages, casual web viewer, and B2B API documentation portal. |
| **Backend Core** | **Go** *(or Node.js/TS for single-language solo speed)* | High-concurrency MQTT/GTFS-RT ingestion, normalization, and WebSocket fan-out. |
| **Hot Storage / PubSub** | **Redis** (or DragonflyDB) | Stores current vehicle positions with TTL and `GEOSEARCH` bounding-box indexing. |
| **Cold / Spatial DB** | **PostgreSQL + PostGIS** | Stores static GTFS routes, shapes, stops, delay history, users, and API keys. |
| **Map Tiles** | **OpenFreeMap** (MVP) → **Protomaps / PMTiles on Cloudflare R2** (Scale) | Avoids expensive per-load map fees from Google Maps or Mapbox. |
| **Hosting & Proxy** | **Docker Compose** on **Hetzner (Helsinki)** + **Cloudflare** + **Caddy** | Ultra-low latency for Finnish transit feeds; automated TLS and basic DDoS protection. |

---

## 4. Unified Data Schema & API Contract

All regional adapters normalize raw feeds (MQTT JSON, Protobuf, SIRI XML) into one strict schema:

```json
{
  "id": "fi-hsl:bus:1234",
  "region": "fi-hsl",
  "country": "FI",
  "city": "Helsinki",
  "operator": "HSL",
  "mode": "bus",
  "route": "600",
  "headsign": "Lentoasema",
  "position": {
    "lat": 60.2932,
    "lon": 25.0410,
    "bearing": 182.5,
    "speed_ms": 11.2,
    "snapped": true
  },
  "delay_seconds": 45,
  "asset": {
    "model_type": "bus_articulated",
    "livery_id": "helsinki_hsl_trunk"
  },
  "timestamp": "2026-12-28T08:19:01Z",
  "attribution": "HSL / Digitransit"
}
```

### Key REST & WebSocket Endpoints (Future B2B API)
* `GET /v1/regions?country=FI` or `?q=helsinki` — Discover supported regions, operators, modes, and required attributions.
* `GET /v1/vehicles?region=fi-hsl&type=tram` or `?bbox=minLon,minLat,maxLon,maxLat` — Snapshot of active vehicles in a viewport.
* `WSS /v1/stream?region=fi-hsl` (or `?bbox=...`) — Real-time filtered WebSocket stream.
* `GET /v1/vehicles/{id}/history?minutes=30` — Recent trajectory and delay history.
* `GET /v1/routes/{route_id}/stats` — Aggregated on-time performance metrics.

---

## 5. Key Engineering Trade-offs

### 1. React Native + WebView 3D vs. Pure Native 3D vs. Capacitor
* **Chosen:** **React Native + Local WebView 3D (`MapLibre GL + Three.js`)**
* **Why:**
  * Keeps native mobile UX crisp (smooth bottom sheets, native keyboard handling, gestures, push notifications, IAP).
  * Reuses the mature WebGL/Three.js ecosystem (custom shaders, `InstancedMesh`, Draco `.glb` loaders) without writing complex Swift/Kotlin 3D bridges.
  * Shares the exact same `packages/transit-3d` renderer with the Next.js web portal.
* **Trade-off:** Running both the React Native JS runtime and a WebView consumes slightly more RAM.
* **Mitigation:** Never stream 1Hz GPS vehicle updates through React Native's `postMessage` bridge. The **WebView opens its own WebSocket directly to the backend** and runs its own 60fps `requestAnimationFrame` interpolation loop. Only discrete UI events cross the bridge.

### 2. Backend Ingestion Proxy vs. Direct Client-to-MQTT
* **Chosen:** **Backend Proxy**
* **Why:** Protects upstream API keys from rate-limit bans, allows bounding-box filtering so clients only receive nearby vehicles, and creates the clean normalized layer needed for future B2B API sales.
* **Trade-off:** Requires running a small VPS from day one instead of a purely serverless client.

### 3. On-Demand Regional Workers vs. 24/7 Global Polling
* **Chosen:** **On-Demand Workers**
* **Why:** Keeps CPU, RAM, and bandwidth low as coverage scales globally. Only core regions (Finland) stay permanently connected; other cities spin up their ingestion worker only while at least one mobile user or API client is actively subscribed.

---

## 6. Bridge Contract (`RN <-> WebView 3D`)

Strict separation of responsibilities:

* **React Native → WebView (Commands):**
  * `SET_REGION` — Switch active city/region.
  * `SET_FILTER_MODES` — Show/hide `bus`, `tram`, `train`, `ferry`.
  * `FLY_TO` — Move camera to a stop, route, or user GPS location.
  * `FOLLOW_VEHICLE` — Lock camera to track a selected `vehicle_id`.
  * `SET_THEME` — Sync dark/light map style.
* **WebView → React Native (Events):**
  * `MAP_READY` — Bundle finished initializing.
  * `VEHICLE_SELECTED` — User tapped a 3D model (sends metadata snapshot to open the native Bottom Sheet).
  * `CAMERA_IDLE` — User finished panning/zooming (persists last viewport).

---

## 7. 3D Asset & Mobile Performance Engineering

### Base Models & Dynamic Livery System
Maintain only **6–8 base low-poly `.glb` models** (300–800 triangles each, Draco-compressed to **10–30 KB**):
* `bus_standard` (12m), `bus_articulated` (18m, 2 hinged segments), `bus_double_decker`, `tram_module`, `train_car`, `ferry`.
* **Pivot/Origin:** Placed at the exact bottom-center touching the ground plane so rotation around `bearing` never swings awkwardly.
* **RGB Mask Texture + Custom Shader:**
  * **Red channel:** Primary body color (e.g., `#007AC9` for HSL bus, `#DC241F` for London).
  * **Green channel:** Accent/stripe color.
  * **Blue channel:** Fixed elements (windows, tires, lights).
  * Allows rendering dozens of city liveries using a **single downloaded model file**.

### GPU & Battery Optimizations
* **`InstancedMesh`:** Batch all vehicles sharing the same base model into **1 draw call** per vehicle type.
* **Zoom-based LOD (Level of Detail):** Zoomed out → hide 3D geometry, draw lightweight colored 2D dots/arrows. Zoomed in → reveal 3D `.glb` meshes.
* **Fake Shadows:** Use soft translucent dark elliptical planes under each vehicle instead of real-time shadow maps.
* **Route Badges:** Render route numbers (`600`, `Tram 4`) as lightweight 2D billboards/sprites floating just above the roof.
* **Interpolation & Dead Reckoning:** Use linear interpolation (`lerp`) for position and shortest-angle interpolation for `bearing` between updates to eliminate jitter on mobile networks.

---

## 8. UI/UX Layout (Map-First Mobile Design)
* **Full-Screen Canvas:** Map occupies 100% of the screen, pitched at `45°–55°` by default.
* **Top Overlay:** Floating search bar (routes/cities/stops) + horizontal mode filter pills (`All`, `Bus`, `Tram`, `Train`, `Ferry`).
* **3-Snap Native Bottom Sheet:**
  * *Collapsed:* Quick "Locate Me" button, 2D/3D tilt toggle, favorite stops.
  * *Vehicle Selected:* Route badge, headsign, live delay indicator, speed, vehicle type, **Follow / Ride-Along** toggle, and external link to official ticketing.