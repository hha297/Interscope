-- Interscope Initial PostgreSQL + PostGIS Schema
-- Milestone 1: Operators, Regions, Routes, Stops, Shapes, API Keys, Historical Telemetry

CREATE EXTENSION IF NOT EXISTS postgis;

CREATE TABLE IF NOT EXISTS regions (
  id TEXT PRIMARY KEY,
  country CHAR(2) NOT NULL,
  city TEXT NOT NULL,
  name TEXT NOT NULL,
  bbox GEOMETRY(POLYGON, 4326) NOT NULL,
  center_lat DOUBLE PRECISION NOT NULL,
  center_lon DOUBLE PRECISION NOT NULL,
  default_zoom REAL NOT NULL DEFAULT 13.0,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  attribution_source TEXT NOT NULL,
  attribution_license TEXT NOT NULL,
  attribution_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS operators (
  id TEXT PRIMARY KEY,
  region_id TEXT NOT NULL REFERENCES regions(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  country CHAR(2) NOT NULL,
  modes TEXT[] NOT NULL,
  official_url TEXT NOT NULL,
  ticket_url TEXT,
  attribution_source TEXT NOT NULL,
  attribution_license TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS routes (
  id TEXT PRIMARY KEY,
  region_id TEXT NOT NULL REFERENCES regions(id) ON DELETE CASCADE,
  operator_id TEXT NOT NULL REFERENCES operators(id) ON DELETE CASCADE,
  mode TEXT NOT NULL CHECK (mode IN ('bus', 'tram', 'metro', 'train', 'ferry')),
  short_name TEXT NOT NULL,
  long_name TEXT NOT NULL,
  color CHAR(7) NOT NULL DEFAULT '#007AC9',
  shape_geom GEOMETRY(LINESTRING, 4326),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_routes_region_mode ON routes(region_id, mode);
CREATE INDEX IF NOT EXISTS idx_routes_shape_geom ON routes USING GIST(shape_geom);

CREATE TABLE IF NOT EXISTS stops (
  id TEXT PRIMARY KEY,
  region_id TEXT NOT NULL REFERENCES regions(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  code TEXT,
  modes TEXT[] NOT NULL,
  location GEOMETRY(POINT, 4326) NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_stops_region ON stops(region_id);
CREATE INDEX IF NOT EXISTS idx_stops_location ON stops USING GIST(location);

CREATE TABLE IF NOT EXISTS api_keys (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_email TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  tier TEXT NOT NULL CHECK (tier IN ('sandbox', 'pro', 'business')),
  rate_limit_per_min INTEGER NOT NULL DEFAULT 60,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_used_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS vehicle_history (
  id BIGSERIAL PRIMARY KEY,
  vehicle_id TEXT NOT NULL,
  region_id TEXT NOT NULL,
  route TEXT,
  mode TEXT NOT NULL,
  lat DOUBLE PRECISION NOT NULL,
  lon DOUBLE PRECISION NOT NULL,
  bearing REAL,
  speed_ms REAL,
  delay_seconds INTEGER,
  recorded_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_vehicle_history_lookup
  ON vehicle_history(vehicle_id, recorded_at DESC);
