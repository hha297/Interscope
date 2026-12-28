import mqtt, { type MqttClient } from 'mqtt';
import {
  classifyVehicleLevel,
  isValidCoordinate,
  normalizeBearing,
  type AdapterHealth,
  type TransitAdapter,
  type TransportMode,
  type TunnelZone,
  type UnifiedVehicle,
  type VehicleModelType,
} from '@interscope/shared-types';

/**
 * Raw HSL HFP v2 Vehicle Position payload shape.
 * Reference: https://digitransit.fi/en/developers/apis/5-realtime-api/vehicle-positions/high-frequency-positioning/
 */
export interface HslHfpVpMessage {
  VP?: {
    desi?: string;
    dir?: string;
    oper?: number;
    veh?: number;
    tst?: string;
    tsi?: number;
    spd?: number;
    hdg?: number;
    lat?: number;
    long?: number;
    dl?: number;
    route?: string;
  };
}

export interface HslMqttAdapterOptions {
  mqttUrl?: string;
  topics?: string[];
  region?: string;
  flushIntervalMs?: number;
}

/**
 * Known underground tunnel sections of the Helsinki Metro.
 * East of Kulosaari bridge (approx lon > 24.985) the metro runs mostly above ground on viaduct/surface;
 * west of Sörnäinen (central Helsinki, Lauttasaari, Espoo Länsimetro) it runs underground.
 */
export const HELSINKI_TUNNEL_ZONES: readonly TunnelZone[] = [
  {
    id: 'helsinki-metro-central-lansimetro',
    name: 'Helsinki Central & Länsimetro Tunnel',
    modes: ['metro'],
    polygon: [
      [24.58, 60.13],
      [24.972, 60.13],
      [24.972, 60.194],
      [24.84, 60.194],
      [24.58, 60.175],
    ],
  },
  {
    id: 'helsinki-metro-mellunmaki-spur',
    name: 'Helsinki East Metro Underground Segment',
    modes: ['metro'],
    polygon: [
      [25.095, 60.200],
      [25.158, 60.200],
      [25.158, 60.214],
      [25.095, 60.214],
    ],
  },
];

const DEFAULT_TOPICS = [
  '/hfp/v2/journey/ongoing/vp/bus/+/+/+/+/+/+/+/+/#',
  '/hfp/v2/journey/ongoing/vp/tram/+/+/+/+/+/+/+/+/#',
  '/hfp/v2/journey/ongoing/vp/metro/+/+/+/+/+/+/+/+/#',
  '/hfp/v2/journey/ongoing/vp/ferry/+/+/+/+/+/+/+/+/#',
  '/hfp/v2/journey/ongoing/vp/train/+/+/+/+/+/+/+/+/#',
];

function extractModeFromTopic(topic: string): TransportMode | null {
  const parts = topic.split('/');
  const mode = parts[6];
  if (mode === 'bus' || mode === 'tram' || mode === 'metro' || mode === 'ferry' || mode === 'train') {
    return mode;
  }
  return null;
}

function extractHeadsignFromTopic(topic: string): string | null {
  // /hfp/v2/journey/ongoing/vp/<mode>/<oper>/<veh>/<route>/<dir>/<headsign>/...
  const parts = topic.split('/');
  const raw = parts[11];
  if (!raw || raw === '+' || raw === '#') return null;
  const decoded = raw.replace(/_/g, ' ').trim();
  return decoded.length > 0 ? decoded : null;
}

function resolveAsset(mode: TransportMode, route: string | null): {
  modelType: VehicleModelType;
  liveryId: string;
} {
  switch (mode) {
    case 'tram':
      return { modelType: 'tram_module', liveryId: 'helsinki_hsl_tram' };
    case 'metro':
      return { modelType: 'metro_car', liveryId: 'helsinki_hsl_metro' };
    case 'ferry':
      return { modelType: 'ferry', liveryId: 'helsinki_hsl_ferry' };
    case 'train':
      return { modelType: 'train_car', liveryId: 'helsinki_hsl_train' };
    case 'bus':
    default: {
      const isTrunk =
        route !== null &&
        /^(200|300|400|500|510|520|530|550|560|570|600)$/.test(route);
      return {
        modelType: isTrunk ? 'bus_articulated' : 'bus_standard',
        liveryId: isTrunk ? 'helsinki_hsl_trunk' : 'helsinki_hsl_bus',
      };
    }
  }
}

export function normalizeHslMessage(
  topic: string,
  payload: HslHfpVpMessage,
  region = 'fi-hsl',
  nowIso = new Date().toISOString(),
): UnifiedVehicle | null {
  const vp = payload.VP;
  if (!vp) return null;
  if (typeof vp.lat !== 'number' || typeof vp.long !== 'number') return null;
  if (!isValidCoordinate(vp.lat, vp.long)) return null;

  const mode = extractModeFromTopic(topic);
  if (!mode) return null;

  const vehId = vp.veh !== undefined ? String(vp.veh) : null;
  const operId = vp.oper !== undefined ? String(vp.oper) : 'hsl';
  if (!vehId) return null;

  const route = vp.desi?.trim() || vp.route?.trim() || null;
  const headsign = extractHeadsignFromTopic(topic);
  const direction = vp.dir?.trim() || null;
  const tripId = vp.route?.trim() || null;
  const delaySeconds =
    typeof vp.dl === 'number' && Number.isFinite(vp.dl) ? Math.round(-vp.dl) : null;
  const speedMs =
    typeof vp.spd === 'number' && Number.isFinite(vp.spd) && vp.spd >= 0 ? vp.spd : null;
  const timestamp = vp.tst && !Number.isNaN(Date.parse(vp.tst)) ? vp.tst : nowIso;
  const level = classifyVehicleLevel(mode, vp.lat, vp.long, HELSINKI_TUNNEL_ZONES);

  return {
    id: `${region}:${mode}:${operId}-${vehId}`,
    sourceId: `${operId}-${vehId}`,
    region,
    country: 'FI',
    city: 'Helsinki',
    operator: mode === 'train' ? 'VR / HSL' : 'HSL',
    mode,
    route,
    headsign,
    direction,
    tripId,
    position: {
      lat: vp.lat,
      lon: vp.long,
      bearing: normalizeBearing(vp.hdg),
      speedMs,
      snapped: false,
      level,
    },
    delaySeconds,
    asset: resolveAsset(mode, route),
    timestamp,
    lastSeen: nowIso,
    status: delaySeconds !== null && delaySeconds >= 180 ? 'delayed' : 'live',
    attribution: {
      source: 'HSL / Digitransit (HFP v2)',
      license: 'CC BY 4.0',
      url: 'https://www.hsl.fi/',
    },
  };
}

export class HslMqttAdapter implements TransitAdapter {
  readonly id = 'hsl-mqtt';
  readonly region: string;
  private readonly mqttUrl: string;
  private readonly topics: string[];
  private readonly flushIntervalMs: number;
  private client: MqttClient | null = null;
  private readonly vehicles = new Map<string, UnifiedVehicle>();
  private lastMessageAt: string | null = null;
  private lastError: string | null = null;
  private connected = false;
  private updateHandler: ((vehicles: UnifiedVehicle[]) => void) | null = null;
  private flushTimer: ReturnType<typeof setInterval> | null = null;
  private readonly dirty = new Map<string, UnifiedVehicle>();

  constructor(options: HslMqttAdapterOptions = {}) {
    this.region = options.region ?? 'fi-hsl';
    this.mqttUrl = options.mqttUrl ?? 'wss://mqtt.hsl.fi:443/';
    this.topics = options.topics ?? DEFAULT_TOPICS;
    this.flushIntervalMs = options.flushIntervalMs ?? 1000;
  }

  onUpdate(handler: (vehicles: UnifiedVehicle[]) => void): void {
    this.updateHandler = handler;
  }

  async connect(): Promise<void> {
    if (this.client) return;

    this.client = mqtt.connect(this.mqttUrl, {
      reconnectPeriod: 5000,
      connectTimeout: 10000,
      clean: true,
    });

    this.client.on('connect', () => {
      this.connected = true;
      this.lastError = null;
      this.client?.subscribe(this.topics, { qos: 0 }, (err) => {
        if (err) {
          this.lastError = err.message;
        }
      });
    });

    this.client.on('message', (topic, messageBuffer) => {
      try {
        const parsed = JSON.parse(messageBuffer.toString('utf8')) as HslHfpVpMessage;
        const normalized = normalizeHslMessage(topic, parsed, this.region);
        if (!normalized) return;
        this.vehicles.set(normalized.id, normalized);
        this.dirty.set(normalized.id, normalized);
        this.lastMessageAt = normalized.lastSeen;
      } catch (err) {
        this.lastError = err instanceof Error ? err.message : 'Failed to parse HSL MQTT message';
      }
    });

    this.client.on('error', (err) => {
      this.lastError = err.message;
    });

    this.client.on('close', () => {
      this.connected = false;
    });

    this.flushTimer = setInterval(() => {
      if (this.dirty.size === 0) return;
      const batch = Array.from(this.dirty.values());
      this.dirty.clear();
      this.updateHandler?.(batch);
    }, this.flushIntervalMs);
    (this.flushTimer as { unref?: () => void }).unref?.();
  }

  async disconnect(): Promise<void> {
    if (this.flushTimer) {
      clearInterval(this.flushTimer);
      this.flushTimer = null;
    }
    if (this.client) {
      await new Promise<void>((resolve) => {
        this.client?.end(true, {}, () => resolve());
      });
      this.client = null;
    }
    this.connected = false;
  }

  async getVehicles(): Promise<UnifiedVehicle[]> {
    return Array.from(this.vehicles.values());
  }

  async healthCheck(): Promise<AdapterHealth> {
    return {
      id: this.id,
      region: this.region,
      status: this.connected ? 'healthy' : this.lastError ? 'degraded' : 'down',
      connected: this.connected,
      vehicleCount: this.vehicles.size,
      lastMessageAt: this.lastMessageAt,
      lastError: this.lastError,
      latencyMs: this.lastMessageAt ? Math.max(0, Date.now() - Date.parse(this.lastMessageAt)) : null,
    };
  }
}
