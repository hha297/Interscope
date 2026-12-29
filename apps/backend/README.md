# `@interscope/backend` — Interscope Unified Transit API & Realtime Gateway

Fastify REST + WebSocket backend that normalizes multiple open public transit feeds into a single `UnifiedVehicle` contract, proxies official route geometries & stop lists, and powers real multi-modal OTP2 journey planning and live stop departures.

---

## Key Responsibilities

- **Unified Ingestion (`RegionManager`):** Lazily activates and shuts down per-region adapters (`packages/adapters/*`) with idle cleanup so memory stays bounded.
- **Realtime WebSocket Gateway (`/api/v1/realtime`):** Streams batched vehicle deltas scoped by region and mode filters directly to web and mobile WebView clients.
- **Operational State Classification (No Hard-Dropping):** Preserves raw feed fidelity—only invalid coordinates, schema failures, duplicates, or expired telemetry TTL are dropped; parked/unassigned units (e.g. `speed === 0 && delay > 1800s`) remain available with classification metadata.
- **Route Shapes & Stop Departures (`RouteDetailService`):** Proxies official street/track route polylines and live upcoming departures (`GET /api/v1/stops/departures`) via Digitransit Routing v2.
- **Multi-Modal Journey Planner (`GET /api/v1/plan`):** Proxies Digitransit OTP2 GraphQL routing returning exact decoded leg geometries, real stop names, wait times, and intermediate stop counts.

---

## Core Endpoints

| Method | Path | Description |
| :--- | :--- | :--- |
| `GET` | `/health` · `/ready` · `/api/v1/health` | Health & active adapter status |
| `GET` | `/api/v1/regions` | Supported countries, regions & cities |
| `GET` | `/api/v1/operators` | Connected operators & attribution |
| `GET` | `/api/v1/routes` | Active routes filtered by region / mode |
| `GET` | `/api/v1/stops` | Stop lookup |
| `GET` | `/api/v1/stops/departures` | Live upcoming departures for a clicked stop (`lat`, `lon`, `regionId`, `count`) |
| `GET` | `/api/v1/vehicles` | Normalized vehicle snapshot (`country`, `region`, `modes`, `status`, `sort`, `order`, `limit`) |
| `GET` | `/api/v1/vehicles/:id` | Single vehicle snapshot |
| `GET` | `/api/v1/vehicles/:id/route` | Complete route polyline geometry & ordered stops |
| `GET` | `/api/v1/plan` | Multi-modal A → B journey planner (`fromLat`, `fromLon`, `toLat`, `toLon`, `regionId`, `numItineraries`) |
| `WS` | `/api/v1/realtime` | Batched live vehicle delta stream |

---

## Environment Variables

Configure via root `.env` (never commit real API keys):

| Variable | Purpose | Default |
| :--- | :--- | :--- |
| `PORT` | HTTP/WebSocket port | `8080` |
| `HOST` | Bind host | `0.0.0.0` |
| `CORS_ORIGIN` | Allowed CORS origin | `*` |
| `DEFAULT_REGION` | Region warmed on startup | `fi-hsl` |
| `MOCK_FEEDS` | Set `true` for offline deterministic simulation | `false` |
| `HSL_FEED_ENABLED` | Enable HSL HFP v2 MQTT feed | `true` |
| `DIGITRANSIT_MQTT_URL` | HSL MQTT broker URL | `wss://mqtt.hsl.fi:443/` |
| `DIGITRANSIT_SUBSCRIPTION_KEY` | Required for OTP2 routing (`/api/v1/plan`), route shapes & stop departures | `""` |
| `VR_FEED_ENABLED` | Enable Fintraffic / Digitraffic rail feed | `true` |
| `FINNTRAFFIC_BASE_URL` | Digitraffic Railway API base URL | `https://rata.digitraffic.fi/api/v1` |
| `FINTRAFFIC_MOBILITY_API_KEY` | Optional national GTFS-RT v2 API key | `""` |
| `VEHICLE_STALE_AFTER_MS` | Threshold for `stale` status | `45000` |
| `VEHICLE_EXPIRED_AFTER_MS` | Threshold for sweeping expired vehicles | `120000` |
| `REGION_IDLE_SHUTDOWN_MS` | Idle timeout before shutting down unused regions | `90000` |

---

## Scripts

Run from the monorepo root:

```bash
pnpm --filter @interscope/backend dev        # Run in watch mode
pnpm --filter @interscope/backend build      # Compile TypeScript (tsc -p tsconfig.json)
pnpm --filter @interscope/backend start      # Run compiled dist/index.js
pnpm --filter @interscope/backend test       # Run backend tests
pnpm --filter @interscope/backend typecheck  # Type check
```

---

## Project Structure

```text
apps/backend/src/
├── index.ts          # Process entrypoint & graceful shutdown
├── config.ts         # Typed environment loader
├── server.ts         # Fastify routes & CORS registration
├── realtime.ts       # WebSocket gateway & delta broadcasting
├── store.ts          # In-memory live vehicle store + freshness sweeping
├── regionManager.ts  # Lazy per-region adapter lifecycle manager
├── catalog.ts        # Supported countries, regions, cities & static stops
├── routeService.ts   # Route shapes, OTP2 /plan & /stops/departures
├── auth.ts           # Auth helpers
└── server.test.ts    # Automated API tests
```
