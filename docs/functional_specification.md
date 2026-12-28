# Functional Specification: Real-Time 3D Public Transit Tracker

**Scope:** MVP (Finland: HSL, VR, Waltti) → Post-MVP (Nordics/Global, Open-Core, Unified API)  
**Target Users:** Commuters/enthusiasts (Mobile), casual viewers (Web), developers (API)

---

## 1. Mobile App (React Native + Embedded 3D WebView)

### 1.1 MVP Functions (Must-Have)
* **Live 3D Map Viewport**
  * Render active vehicles as low-poly 3D models with city-specific liveries and floating 2D route badges.
  * Smooth 60fps interpolation (`lerp` position, shortest-angle `bearing`) and zoom-based LOD (2D dots when zoomed out, 3D meshes when zoomed in).
  * Camera controls: pan, pinch-zoom, tilt (`0°–60°`), rotate, and 2D/3D toggle.
* **Viewport-Scoped Streaming**
  * Subscribe to backend WebSocket updates for the active region / bounding box (`bbox`) to conserve battery and bandwidth.
  * Graceful reconnect + stale-vehicle indicator (dim/fade vehicles whose last update exceeds TTL).
* **Search & Filtering**
  * Search by route number, city, operator, or stop name.
  * Quick mode filters (`All`, `Bus`, `Tram`, `Metro`, `Train`, `Ferry`).
* **Vehicle Inspector (Native Bottom Sheet)**
  * Tap a 3D vehicle to view: operator, route, headsign, live speed, delay/early delta (`±seconds`), vehicle asset type, and source attribution.
  * **Follow / Ride-Along Mode:** Lock camera to track a moving vehicle; auto-release if the user manually pans.
  * External **"Official Tickets"** deep link/button (no in-app ticket checkout).
* **Favorites & Location**
  * "Locate Me" GPS centering with permission handling.
  * Save/remove favorite stops (capped in Free tier; unlimited in Pro).
* **Settings & Compliance**
  * Dark/Light map theme sync, units (`km/h` vs `m/s`), 3D quality/battery saver toggle, and *Data Sources & Licenses* screen.

### 1.2 Post-MVP Functions (Phase 2+)
* **Delay & Proximity Push Alerts:** Notify when a favorited route is within `N` minutes or delayed past a threshold.
* **Vehicle Trajectory & Stats:** 30–60 min breadcrumb trail, route on-time distribution, fleet/trip metadata where available.
* **Live Activities / Widgets:** Compact lock-screen or home-screen status for a tracked stop/vehicle.
* **In-App Purchases (RevenueCat):** Restore purchases, paywall gating for Pro features, ad-free toggle.
* **AR Street View (Experimental):** Point camera at a street/track to overlay nearby vehicle direction/ETA.

---

## 2. Web Portal (Next.js)

### 2.1 MVP Functions
* **Landing Page:** Clear "no ticket sales" disclaimer, value proposition, store badges, and an instant **Lite 3D Viewer** centered on Helsinki/Vantaa.
* **SEO Route & City Pages:** Static/SSR pages (e.g., `/fi/helsinki/tram-4`) with lightweight search and deep links (*Universal Links / App Links*) to open the mobile app.
* **Attribution & Legal Pages:** Privacy policy, data licenses, and contributor guide link.

### 2.2 Post-MVP Functions
* **Developer API Tab (`/api`):** Interactive OpenAPI/AsyncAPI docs, sandbox playground, API key management, usage meters, and Stripe billing portal.
* **Embeddable Map Snippet:** Lightweight iframe/widget for transit blogs or city dashboards.

---

## 3. Backend & Unified API (Ingestion, Normalization, Gateway)

### 3.1 MVP Functions
* **Adapter Ingestion Workers**
  * Connect to upstream feeds (HSL MQTT, Fintraffic VR, Waltti/GTFS-RT), parse payloads, and normalize into the unified JSON schema.
  * Attach mandatory `attribution` metadata and `asset` (`model_type`, `livery_id`) mapping.
* **Spatial Cache & Fan-Out**
  * Store latest vehicle states in Redis with TTL and `GEOSEARCH` indexing.
  * Push delta/snapshot updates over WebSocket filtered by `region` or `bbox`.
* **Static Transit Catalog**
  * Ingest and index GTFS stops, routes, and `shapes.txt` geometries in PostgreSQL/PostGIS.
* **Health & Observability**
  * Per-adapter lag/heartbeat metrics, dead-feed alerts, and structured error logs.

### 3.2 Post-MVP Functions
* **On-Demand Region Orchestrator:** Spin up/tear down non-core country workers based on active subscriber counts.
* **Map-Matching Pipeline:** Snap noisy GPS coordinates to road/rail shapes and compute confidence/heading flags.
* **Historical Analytics:** Store time-series delays and trajectories for `GET /v1/vehicles/{id}/history` and route reliability endpoints.
* **API Monetization Controls:** API key auth, per-tier rate limits, quota enforcement, webhook/Stripe billing sync.

---

## 4. 3D Asset & Open-Source Tooling

* **Asset Validation:** Automated CI check for `.glb` poly budget, pivot placement, and Draco/Meshopt compression.
* **Livery Registry:** Schema validation for city JSON liveries (`primary`, `accent`, `mode`, `operator`, `license`).
* **Contributor "Add a City" Template:** CLI/script to scaffold a new adapter + livery config and verify sample output.