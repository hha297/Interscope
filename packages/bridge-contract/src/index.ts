import { z } from 'zod';
import {
  BBoxSchema,
  TransportModeSchema,
  UnifiedVehicleSchema,
} from '@interscope/shared-types';

export const BRIDGE_CONTRACT_VERSION = 1 as const;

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
    }),
  }),
  z.object({
    version: z.literal(BRIDGE_CONTRACT_VERSION).default(BRIDGE_CONTRACT_VERSION),
    type: z.literal('MAP_SET_THEME'),
    payload: z.object({
      theme: z.enum(['dark', 'light', 'satellite']),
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
