# Architecture Decision Records (ADR)

## ADR-001: Node.js / TypeScript Backend for MVP
- **Status:** Accepted (2026-12-28)
- **Context:** The master specification prefers Go for ingestion and realtime, while allowing Node.js/TypeScript where appropriate. The current workstation has Node.js v22.17.0 and pnpm 10.14.0 installed, and Go is not installed. `docs/system_design.md` also lists Node.js/TS as a valid choice for single-language velocity.
- **Decision:** Implement `apps/backend` in TypeScript using Fastify + `ws`, sharing `@interscope/shared-types` and `@interscope/adapter-*` directly with zero duplicated schemas.
- **Trade-off:** Higher memory ceiling per WebSocket connection than Go at extreme scale; can migrate hot ingestion/fan-out workers to Go later without changing client API contracts.

## ADR-002: Dual-Mode Storage (In-Memory MVP + PostGIS/Redis Ready)
- **Status:** Accepted (2026-12-28)
- **Context:** Local development and CI should run reliably without requiring PostgreSQL or Redis binaries installed on the host.
- **Decision:** Provide `VehicleStore` in-memory implementation for immediate zero-dependency mock mode, alongside `apps/backend/migrations/001_initial_schema.sql` and `docker-compose.yml` for PostgreSQL/PostGIS + Redis deployment.

## ADR-003: Shared `@interscope/transit-3d` Engine
- **Status:** Accepted (2026-12-28)
- **Context:** Mobile WebView and Next.js web portal must share one rendering package.
- **Decision:** Build `packages/transit-3d` on MapLibre GL JS + Three.js `CustomLayerInterface` with zoom-based LOD, exponential motion interpolation, fake ground shadows, and configurable RGB-mask livery definitions (`assets/liveries/finland.json`).

## ADR-004: Ignore Unrelated Reference File `docs/DESIGN-mastercard.md`
- **Status:** Accepted (2026-12-28)
- **Context:** `docs/DESIGN-mastercard.md` exists in `docs/` as a visual layout reference.
- **Decision:** Never copy third-party trademarks, logos, or proprietary fonts. Use only generic editorial spacing/pill geometry principles adapted to Interscope's own transit identity.
