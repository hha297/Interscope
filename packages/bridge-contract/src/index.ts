import { z } from 'zod';
import {
  BBoxSchema,
  TransportModeSchema,
  UnifiedVehicleSchema,
} from '@interscope/shared-types';

export const BRIDGE_CONTRACT_VERSION = 1 as const;

export const BASEMAP_MODES = [
  'mapbox-3d',
  'mapbox-2d-overlay',
  'google-satellite',
  'open-bright',
  'open-dark',
  'osm-standard',
] as const;

export const DEFAULT_BASEMAP_MODE = 'mapbox-3d' as const;

export const BasemapModeSchema = z.enum(BASEMAP_MODES);
export type BasemapMode = z.infer<typeof BasemapModeSchema>;

export const LegacyMapThemeSchema = z.enum([
  'dark',
  'light',
  'satellite',
  'street',
  'mapbox-globe',
  'mapbox-markers',
  'google-default',
]);
export type LegacyMapTheme = z.infer<typeof LegacyMapThemeSchema>;

export const MapThemeValueSchema = z.union([BasemapModeSchema, LegacyMapThemeSchema]);
export type MapThemeValue = z.infer<typeof MapThemeValueSchema>;

export function normalizeBasemapMode(input: MapThemeValue): BasemapMode {
  switch (input) {
    case 'light':
    case 'street':
      return 'open-bright';
    case 'dark':
      return 'open-dark';
    case 'satellite':
      return 'google-satellite';
    case 'mapbox-globe':
    case 'mapbox-markers':
    case 'google-default':
      return 'osm-standard';
    default:
      return input;
  }
}

export const RNToWebMessageSchema = z.discriminatedUnion('type', [
  z.object({
    version: z.literal(BRIDGE_CONTRACT_VERSION).default(BRIDGE_CONTRACT_VERSION),
    type: z.literal('MAP_SET_REGION'),
    payload: z.object({
      region: z.string().min(1).optional(),
      lat: z.number().finite().min(-90).max(90),
      lon: z.number().finite().min(-180).max(180),
      zoom: z.number().finite().min(1).max(20),
      pitch: z.number().finite().min(0).max(65).optional(),
      bearing: z.number().finite().min(-360).max(360).optional(),
    }),
  }),
  z.object({
    version: z.literal(BRIDGE_CONTRACT_VERSION).default(BRIDGE_CONTRACT_VERSION),
    type: z.literal('MAP_SET_FILTERS'),
    payload: z.object({
      modes: z.array(TransportModeSchema),
      routeQuery: z.string().optional(),
    }),
  }),
  z.object({
    version: z.literal(BRIDGE_CONTRACT_VERSION).default(BRIDGE_CONTRACT_VERSION),
    type: z.literal('MAP_FOLLOW_VEHICLE'),
    payload: z.object({
      vehicleId: z.string().min(1).nullable(),
      mode: z.enum(['follow', 'follow3d', 'pov']).optional(),
    }),
  }),
  z.object({
    version: z.literal(BRIDGE_CONTRACT_VERSION).default(BRIDGE_CONTRACT_VERSION),
    type: z.literal('MAP_SELECT_VEHICLE'),
    payload: z.object({
      vehicleId: z.string().min(1).nullable(),
      flyTo: z.boolean().optional(),
    }),
  }),
  z.object({
    version: z.literal(BRIDGE_CONTRACT_VERSION).default(BRIDGE_CONTRACT_VERSION),
    type: z.literal('MAP_SET_THEME'),
    payload: z.object({
      theme: MapThemeValueSchema,
    }),
  }),
  z.object({
    version: z.literal(BRIDGE_CONTRACT_VERSION).default(BRIDGE_CONTRACT_VERSION),
    type: z.literal('MAP_SET_BASEMAP'),
    payload: z.object({
      basemap: BasemapModeSchema,
    }),
  }),
  z.object({
    version: z.literal(BRIDGE_CONTRACT_VERSION).default(BRIDGE_CONTRACT_VERSION),
    type: z.literal('MAP_SET_QUALITY'),
    payload: z.object({
      quality: z.enum(['high', 'balanced', 'battery_saver']),
    }),
  }),
  z.object({
    version: z.literal(BRIDGE_CONTRACT_VERSION).default(BRIDGE_CONTRACT_VERSION),
    type: z.literal('MAP_SET_OPTIONS'),
    payload: z.object({
      show3DModels: z.boolean().optional(),
      showMarkers: z.boolean().optional(),
      showUnderground: z.boolean().optional(),
      pitch: z.number().finite().min(0).max(82).optional(),
      vehicleRenderMode: z.enum(['auto', '3d', 'icon2d', 'illustration2d']).optional(),
      followSatelliteUnderlay: z.boolean().optional(),
    }),
  }),
  z.object({
    version: z.literal(BRIDGE_CONTRACT_VERSION).default(BRIDGE_CONTRACT_VERSION),
    type: z.literal('MAP_SET_PAUSED'),
    payload: z.object({
      paused: z.boolean(),
    }),
  }),
  z.object({
    version: z.literal(BRIDGE_CONTRACT_VERSION).default(BRIDGE_CONTRACT_VERSION),
    type: z.literal('MAP_SET_USER_LOCATION'),
    payload: z.object({
      lat: z.number().finite().min(-90).max(90),
      lon: z.number().finite().min(-180).max(180),
      accuracyMeters: z.number().finite().min(0).nullable().optional(),
      flyTo: z.boolean().optional(),
      zoom: z.number().finite().min(1).max(20).optional(),
    }),
  }),
  z.object({
    version: z.literal(BRIDGE_CONTRACT_VERSION).default(BRIDGE_CONTRACT_VERSION),
    type: z.literal('BRIDGE_PING'),
    payload: z.object({
      ts: z.number(),
    }),
  }),
]);
export type RNToWebMessage = z.infer<typeof RNToWebMessageSchema>;

export const WebToRNMessageSchema = z.discriminatedUnion('type', [
  z.object({
    version: z.literal(BRIDGE_CONTRACT_VERSION).default(BRIDGE_CONTRACT_VERSION),
    type: z.literal('MAP_READY'),
    payload: z
      .object({
        engineVersion: z.string().optional(),
        renderer: z.string().optional(),
      })
      .optional(),
  }),
  z.object({
    version: z.literal(BRIDGE_CONTRACT_VERSION).default(BRIDGE_CONTRACT_VERSION),
    type: z.literal('VEHICLE_SELECTED'),
    payload: z.object({
      vehicleId: z.string().min(1),
      snapshot: UnifiedVehicleSchema.optional(),
    }),
  }),
  z.object({
    version: z.literal(BRIDGE_CONTRACT_VERSION).default(BRIDGE_CONTRACT_VERSION),
    type: z.literal('VEHICLE_DESELECTED'),
  }),
  z.object({
    version: z.literal(BRIDGE_CONTRACT_VERSION).default(BRIDGE_CONTRACT_VERSION),
    type: z.literal('CAMERA_IDLE'),
    payload: z.object({
      bbox: BBoxSchema,
      zoom: z.number().finite(),
      pitch: z.number().finite().optional(),
      bearing: z.number().finite().optional(),
    }),
  }),
  z.object({
    version: z.literal(BRIDGE_CONTRACT_VERSION).default(BRIDGE_CONTRACT_VERSION),
    type: z.literal('STREAM_STATUS'),
    payload: z.object({
      connected: z.boolean(),
      region: z.string(),
      vehicleCount: z.number().int().min(0).optional(),
      error: z.string().optional(),
    }),
  }),
  z.object({
    version: z.literal(BRIDGE_CONTRACT_VERSION).default(BRIDGE_CONTRACT_VERSION),
    type: z.literal('FOLLOW_RELEASED'),
    payload: z.object({
      vehicleId: z.string(),
      reason: z.enum(['user_pan', 'vehicle_expired', 'vehicle_removed', 'manual']),
    }),
  }),
  z.object({
    version: z.literal(BRIDGE_CONTRACT_VERSION).default(BRIDGE_CONTRACT_VERSION),
    type: z.literal('BRIDGE_ERROR'),
    payload: z.object({
      code: z.string(),
      message: z.string(),
    }),
  }),
  z.object({
    version: z.literal(BRIDGE_CONTRACT_VERSION).default(BRIDGE_CONTRACT_VERSION),
    type: z.literal('BRIDGE_PONG'),
    payload: z.object({
      ts: z.number(),
    }),
  }),
]);
export type WebToRNMessage = z.infer<typeof WebToRNMessageSchema>;

export function parseRNToWebMessage(raw: string | unknown): RNToWebMessage | null {
  try {
    const data = typeof raw === 'string' ? JSON.parse(raw) : raw;
    const result = RNToWebMessageSchema.safeParse(data);
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

export function parseWebToRNMessage(raw: string | unknown): WebToRNMessage | null {
  try {
    const data = typeof raw === 'string' ? JSON.parse(raw) : raw;
    const result = WebToRNMessageSchema.safeParse(data);
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

export function serializeBridgeMessage(msg: RNToWebMessage | WebToRNMessage): string {
  return JSON.stringify(msg);
}
