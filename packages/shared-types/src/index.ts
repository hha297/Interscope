import { z } from 'zod';

export const TransportModeSchema = z.enum(['bus', 'tram', 'metro', 'train', 'ferry']);
export type TransportMode = z.infer<typeof TransportModeSchema>;

export const VehicleStatusSchema = z.enum(['live', 'delayed', 'stale', 'offline']);
export type VehicleStatus = z.infer<typeof VehicleStatusSchema>;

export const VehicleModelTypeSchema = z.enum([
  'bus_standard',
  'bus_articulated',
  'bus_double_decker',
  'tram_module',
  'metro_car',
  'train_car',
  'ferry',
]);
export type VehicleModelType = z.infer<typeof VehicleModelTypeSchema>;

export const AttributionSchema = z.object({
  source: z.string().min(1),
  license: z.string().min(1),
  url: z.string().url().optional(),
});
export type Attribution = z.infer<typeof AttributionSchema>;

/**
 * Vertical level of the vehicle relative to street level.
 * - `surface`: running at grade / elevated (visible from the street)
 * - `underground`: running inside a known tunnel section (inferred from region tunnel geometry,
 *   never from guesswork about the source data)
 */
export const VehicleLevelSchema = z.enum(['surface', 'underground']);
export type VehicleLevel = z.infer<typeof VehicleLevelSchema>;

export const VehiclePositionSchema = z.object({
  lat: z.number().finite().min(-90).max(90),
  lon: z.number().finite().min(-180).max(180),
  bearing: z.number().finite().min(0).max(360).nullable(),
  speedMs: z.number().finite().min(0).max(150).nullable(),
  snapped: z.boolean(),
  level: VehicleLevelSchema.optional(),
});
export type VehiclePosition = z.infer<typeof VehiclePositionSchema>;

export const ArticulationTypeSchema = z.enum([
  'rigid',
  'articulated',
  'bi_articulated',
  'multi_car',
]);
export type ArticulationType = z.infer<typeof ArticulationTypeSchema>;

export const VehicleAssetSchema = z.object({
  modelType: VehicleModelTypeSchema,
  liveryId: z.string().min(1),
  /** Optional explicit physical consist length in meters from fleet/feed metadata. */
  lengthMeters: z.number().finite().min(4).max(400).optional(),
  /** Optional explicit number of coupled cars or articulated modules (1..16). */
  carCount: z.number().int().min(1).max(16).optional(),
  /** Optional articulation / coupling topology. */
  articulation: ArticulationTypeSchema.optional(),
});
export type VehicleAsset = z.infer<typeof VehicleAssetSchema>;

export const OperationalStateSchema = z.enum(['active', 'layover', 'stale', 'unknown']);
export type OperationalState = z.infer<typeof OperationalStateSchema>;

export const UnifiedVehicleSchema = z.object({
  id: z.string().min(1),
  sourceId: z.string().optional(),
  region: z.string().min(1),
  country: z.string().length(2),
  city: z.string().min(1),
  operator: z.string().min(1),
  mode: TransportModeSchema,
  route: z.string().nullable(),
  headsign: z.string().nullable().optional(),
  direction: z.string().nullable().optional(),
  tripId: z.string().nullable().optional(),
  position: VehiclePositionSchema,
  delaySeconds: z.number().finite().nullable(),
  asset: VehicleAssetSchema,
  timestamp: z.string().datetime(),
  lastSeen: z.string().datetime(),
  status: VehicleStatusSchema,
  operationalState: OperationalStateSchema.optional(),
  hasRoutePattern: z.boolean().optional(),
  headingTrusted: z.boolean().optional(),
  attribution: AttributionSchema,
});
export type UnifiedVehicle = z.infer<typeof UnifiedVehicleSchema>;

const NON_PASSENGER_TRAIN_ROUTES = new Set(['X', 'H', 'VET', 'V', 'LIV', 'MV', 'SAA']);

/**
 * Classify a vehicle's operational state without dropping it from the raw feed.
 * Used identically across backend, 3D engine, web, and mobile.
 */
export function classifyVehicleOperationalState(vehicle: Pick<
  UnifiedVehicle,
  'mode' | 'route' | 'status' | 'delaySeconds' | 'position' | 'operationalState' | 'hasRoutePattern'
>): {
  operationalState: OperationalState;
  headingTrusted: boolean;
} {
  const speedMs = vehicle.position.speedMs;
  const headingTrusted =
    vehicle.position.bearing !== null && (speedMs === null || speedMs >= 0.9);

  if (vehicle.operationalState) {
    return { operationalState: vehicle.operationalState, headingTrusted };
  }

  if (vehicle.status === 'stale' || vehicle.status === 'offline') {
    return { operationalState: 'stale', headingTrusted };
  }

  const routeUpper = (vehicle.route ?? '').trim().toUpperCase();
  const isTrain = vehicle.mode === 'train';
  const isNonPassengerCode = isTrain && NON_PASSENGER_TRAIN_ROUTES.has(routeUpper);
  const isParkedStaleSchedule =
    isTrain &&
    (speedMs !== null && speedMs < 0.8) &&
    (vehicle.delaySeconds ?? 0) > 1800;

  if (isNonPassengerCode || isParkedStaleSchedule || vehicle.hasRoutePattern === false) {
    return { operationalState: 'layover', headingTrusted };
  }

  return { operationalState: 'active', headingTrusted };
}

export const BBoxSchema = z.tuple([
  z.number().finite().min(-180).max(180), // minLon
  z.number().finite().min(-90).max(90),   // minLat
  z.number().finite().min(-180).max(180), // maxLon
  z.number().finite().min(-90).max(90),   // maxLat
]).refine(([minLon, minLat, maxLon, maxLat]) => minLon <= maxLon && minLat <= maxLat, {
  message: 'Invalid bounding box: min values must be <= max values',
});
export type BBox = z.infer<typeof BBoxSchema>;

export const LiveryConfigSchema = z.object({
  id: z.string().min(1),
  operator: z.string().min(1),
  country: z.string().length(2),
  city: z.string().min(1),
  mode: TransportModeSchema,
  primary: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  accent: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  glass: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  license: z.string().min(1),
});
export type LiveryConfig = z.infer<typeof LiveryConfigSchema>;

export const AdapterHealthStatusSchema = z.enum(['healthy', 'degraded', 'down', 'disabled']);
export type AdapterHealthStatus = z.infer<typeof AdapterHealthStatusSchema>;

export const AdapterHealthSchema = z.object({
  id: z.string(),
  region: z.string(),
  status: AdapterHealthStatusSchema,
  connected: z.boolean(),
  vehicleCount: z.number().int().min(0),
  lastMessageAt: z.string().datetime().nullable(),
  lastError: z.string().nullable(),
  latencyMs: z.number().nullable(),
});
export type AdapterHealth = z.infer<typeof AdapterHealthSchema>;

export const CityInfoSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  center: z.object({
    lat: z.number().min(-90).max(90),
    lon: z.number().min(-180).max(180),
  }),
  zoom: z.number().min(1).max(20),
  /** Optional municipal bounding box `[minLon, minLat, maxLon, maxLat]` to scope vehicles when multiple cities share a single feed. */
  bbox: BBoxSchema.optional(),
});
export type CityInfo = z.infer<typeof CityInfoSchema>;

export const RegionRuntimeStatusSchema = z.enum(['idle', 'starting', 'active', 'error']);
export type RegionRuntimeStatus = z.infer<typeof RegionRuntimeStatusSchema>;

export const RegionInfoSchema = z.object({
  id: z.string(),
  /** ISO 3166-1 alpha-2 code (machine use only; UIs display `countryName`). */
  country: z.string().length(2),
  countryName: z.string(),
  /** Administrative area (e.g. Uusimaa, Pirkanmaa, Vestland). */
  adminArea: z.string(),
  /** Primary city of the feed area. */
  city: z.string(),
  name: z.string(),
  cities: z.array(CityInfoSchema).min(1),
  operators: z.array(z.string()),
  modes: z.array(TransportModeSchema),
  bbox: BBoxSchema,
  center: z.object({
    lat: z.number().min(-90).max(90),
    lon: z.number().min(-180).max(180),
  }),
  defaultZoom: z.number().min(1).max(20),
  /** `partial` when some local operators do not publish realtime positions to the open feed. */
  coverage: z.enum(['full', 'partial']),
  coverageNote: z.string().nullable(),
  feeds: z.array(z.string()),
  simulated: z.boolean(),
  active: z.boolean(),
  status: RegionRuntimeStatusSchema,
  vehicleCount: z.number().int().min(0),
  attribution: AttributionSchema,
});
export type RegionInfo = z.infer<typeof RegionInfoSchema>;

/**
 * Known tunnel geometry used to infer `position.level` for vehicles of the given modes.
 * Polygon ring is [lon, lat] pairs (closing point optional).
 */
export interface TunnelZone {
  id: string;
  name: string;
  modes: TransportMode[];
  polygon: Array<[number, number]>;
}

export const OperatorInfoSchema = z.object({
  id: z.string(),
  name: z.string(),
  country: z.string().length(2),
  region: z.string(),
  modes: z.array(TransportModeSchema),
  officialUrl: z.string().url(),
  ticketUrl: z.string().url().optional(),
  attribution: AttributionSchema,
});
export type OperatorInfo = z.infer<typeof OperatorInfoSchema>;

export const RouteInfoSchema = z.object({
  id: z.string(),
  region: z.string(),
  operator: z.string(),
  mode: TransportModeSchema,
  shortName: z.string(),
  longName: z.string(),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  activeVehicles: z.number().int().min(0),
});
export type RouteInfo = z.infer<typeof RouteInfoSchema>;

export const StopInfoSchema = z.object({
  id: z.string(),
  region: z.string(),
  name: z.string(),
  code: z.string().nullable(),
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
  modes: z.array(TransportModeSchema),
});
export type StopInfo = z.infer<typeof StopInfoSchema>;

export const RouteStopStatusSchema = z.enum(['passed', 'current', 'upcoming', 'unknown']);
export type RouteStopStatus = z.infer<typeof RouteStopStatusSchema>;

export const RouteStopSchema = z.object({
  id: z.string(),
  name: z.string(),
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
  status: RouteStopStatusSchema,
  scheduledTime: z.string().nullable().optional(),
  actualTime: z.string().nullable().optional(),
  level: VehicleLevelSchema.optional(),
});
export type RouteStop = z.infer<typeof RouteStopSchema>;

export const RouteGeometrySourceSchema = z.enum([
  'official_shape',
  'stop_sequence',
  'unavailable',
]);
export type RouteGeometrySource = z.infer<typeof RouteGeometrySourceSchema>;

export const VehicleRouteDetailSchema = z.object({
  vehicleId: z.string(),
  route: z.string().nullable(),
  operator: z.string(),
  mode: TransportModeSchema,
  origin: z.string().nullable(),
  destination: z.string().nullable(),
  direction: z.string().nullable(),
  currentStopName: z.string().nullable(),
  nextStopName: z.string().nullable(),
  available: z.boolean(),
  geometrySource: RouteGeometrySourceSchema,
  note: z.string().nullable(),
  /** Ordered [lon, lat] coordinates for the route line. Empty when unavailable. */
  geometry: z.array(z.tuple([z.number(), z.number()])),
  stops: z.array(RouteStopSchema),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  attribution: AttributionSchema,
});
export type VehicleRouteDetail = z.infer<typeof VehicleRouteDetailSchema>;

// WebSocket Realtime Protocol v1
export const WS_PROTOCOL_VERSION = 1;

export const ClientSubscribeMessageSchema = z.object({
  version: z.literal(WS_PROTOCOL_VERSION).optional().default(WS_PROTOCOL_VERSION),
  type: z.literal('SUBSCRIBE_REGION'),
  region: z.string().min(1),
  bbox: BBoxSchema.optional(),
  modes: z.array(TransportModeSchema).optional(),
});

export const ClientPingMessageSchema = z.object({
  version: z.literal(WS_PROTOCOL_VERSION).optional().default(WS_PROTOCOL_VERSION),
  type: z.literal('PING'),
  ts: z.number().optional(),
});

export const ClientUnsubscribeMessageSchema = z.object({
  version: z.literal(WS_PROTOCOL_VERSION).optional().default(WS_PROTOCOL_VERSION),
  type: z.literal('UNSUBSCRIBE'),
});

export const ClientWsMessageSchema = z.discriminatedUnion('type', [
  ClientSubscribeMessageSchema,
  ClientUnsubscribeMessageSchema,
  ClientPingMessageSchema,
]);
export type ClientWsMessage = z.infer<typeof ClientWsMessageSchema>;

export type ServerWsMessage =
  | {
      version: 1;
      type: 'SNAPSHOT';
      region: string;
      vehicles: UnifiedVehicle[];
      serverTime: string;
    }
  | {
      version: 1;
      type: 'VEHICLE_CREATED' | 'VEHICLE_UPDATED';
      region: string;
      vehicle: UnifiedVehicle;
    }
  | {
      version: 1;
      type: 'VEHICLE_REMOVED';
      region: string;
      vehicleId: string;
    }
  | {
      version: 1;
      /** Batched upserts/removals for one ingest cycle (preferred high-throughput event). */
      type: 'VEHICLES_BATCH';
      region: string;
      upserts: UnifiedVehicle[];
      removed: string[];
      serverTime: string;
    }
  | {
      version: 1;
      type: 'FEED_STATUS_CHANGED';
      adapter: AdapterHealth;
    }
  | {
      version: 1;
      type: 'REGION_STATUS_CHANGED';
      region: string;
      active: boolean;
      status: RegionRuntimeStatus;
      vehicleCount: number;
    }
  | {
      version: 1;
      type: 'PONG';
      ts?: number;
      serverTime: string;
    }
  | {
      version: 1;
      type: 'ERROR';
      code: string;
      message: string;
    };

export interface TransitAdapter {
  readonly id: string;
  readonly region: string;
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  getVehicles(): Promise<UnifiedVehicle[]>;
  healthCheck(): Promise<AdapterHealth>;
  onUpdate?(handler: (vehicles: UnifiedVehicle[]) => void): void;
}
