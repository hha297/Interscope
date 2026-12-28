import mqtt, { type MqttClient } from 'mqtt';
import {
  isValidCoordinate,
  type AdapterHealth,
  type TransitAdapter,
  type TransportMode,
  type UnifiedVehicle,
  type VehicleModelType,
} from '@interscope/shared-types';
import { decodeGtfsRtVehiclePositions } from './protobuf.js';

export interface DigitransitMqttAdapterOptions {
  region: string;
  /** Feed ID on `mqtt.digitransit.fi`, e.g. `OULU`, `LINKKI`, `Vaasa`, `Rovaniemi`. */
  feedId: string;
  city: string;
  operator: string;
  mqttUrl?: string;
  flushIntervalMs?: number;
}

export interface ParsedDigitransitTopic {
  feedId: string;
  mode: TransportMode;
  routeId: string | null;
  directionId: string | null;
  headsign: string | null;
  tripId: string | null;
  vehicleId: string | null;
  shortName: string | null;
  color: string | null;
}

const DEFAULT_MQTT_URL = 'wss://mqtt.digitransit.fi:443/';

function mapMode(rawMode: string | undefined): TransportMode {
  switch ((rawMode ?? '').toUpperCase()) {
    case 'TRAM':
      return 'tram';
    case 'SUBWAY':
    case 'METRO':
      return 'metro';
    case 'RAIL':
    case 'TRAIN':
      return 'train';
    case 'FERRY':
      return 'ferry';
    case 'BUS':
    default:
      return 'bus';
  }
}

function modelForMode(mode: TransportMode): VehicleModelType {
  switch (mode) {
    case 'tram':
      return 'tram_module';
    case 'metro':
      return 'metro_car';
    case 'train':
      return 'train_car';
    case 'ferry':
      return 'ferry';
    case 'bus':
    default:
      return 'bus_standard';
  }
}

function defaultLiveryForMode(mode: TransportMode): string {
  switch (mode) {
    case 'tram':
      return 'generic_tram';
    case 'metro':
      return 'generic_metro';
    case 'train':
      return 'finland_vr_train';
    case 'ferry':
      return 'generic_ferry';
    case 'bus':
    default:
      return 'generic_bus';
  }
}

/**
 * Parse Digitransit GTFS-RT MQTT vehicle position topic:
 * `/gtfsrt/vp/{feedId}/{agencyId}/{agencyName}/{mode}/{routeId}/{directionId}/{headsign}/{tripId}/{nextStop}/{startTime}/{vehicleId}/{ghHead}/{gh1}/{gh2}/{gh3}/{shortName}/{color}/`
 */
export function parseDigitransitTopic(topic: string): ParsedDigitransitTopic | null {
  const parts = topic.split('/');
  if (parts.length < 14 || parts[1] !== 'gtfsrt' || parts[2] !== 'vp') return null;

  const feedId = parts[3] || '';
  const mode = mapMode(parts[6]);
  const routeId = parts[7] || null;
  const directionId = parts[8] || null;
  const headsign = parts[9] || null;
  const tripId = parts[10] || null;
  const vehicleId = parts[13] || null;
  const shortName = parts[18] || null;
  const color = parts[19] && /^[0-9A-Fa-f]{6}$/.test(parts[19]) ? `#${parts[19]}` : null;

  return {
    feedId,
    mode,
    routeId,
    directionId,
    headsign,
    tripId,
    vehicleId,
    shortName,
    color,
  };
}

export class DigitransitMqttAdapter implements TransitAdapter {
  readonly id: string;
  readonly region: string;
  private readonly options: Required<DigitransitMqttAdapterOptions>;
  private client: MqttClient | null = null;
  private flushTimer: ReturnType<typeof setInterval> | null = null;
  private readonly vehicles = new Map<string, UnifiedVehicle>();
  private readonly pending = new Map<string, UnifiedVehicle>();
  private readonly listeners = new Set<(vehicles: UnifiedVehicle[]) => void>();
  private connected = false;
  private lastMessageAt: string | null = null;
  private lastError: string | null = null;

  constructor(options: DigitransitMqttAdapterOptions) {
    this.options = {
      mqttUrl: DEFAULT_MQTT_URL,
      flushIntervalMs: 1000,
      ...options,
    };
    this.id = `digitransit-mqtt:${options.feedId.toLowerCase()}`;
    this.region = options.region;
  }

  onUpdate(listener: (vehicles: UnifiedVehicle[]) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  async connect(): Promise<void> {
    if (this.client) return;

    const topic = `/gtfsrt/vp/${this.options.feedId}/#`;
    this.client = mqtt.connect(this.options.mqttUrl, {
      reconnectPeriod: 3000,
      connectTimeout: 10_000,
      clean: true,
    });

    this.client.on('connect', () => {
      this.connected = true;
      this.lastError = null;
      this.client?.subscribe(topic, (err) => {
        if (err) {
          this.lastError = err.message;
        }
      });
    });

    this.client.on('close', () => {
      this.connected = false;
    });

    this.client.on('error', (err) => {
      this.lastError = err.message;
    });

    this.client.on('message', (msgTopic, payload) => {
      this.handleMessage(msgTopic, payload);
    });

    this.flushTimer = setInterval(() => this.flushPending(), this.options.flushIntervalMs);
    (this.flushTimer as { unref?: () => void }).unref?.();
  }

  private handleMessage(topic: string, payload: Uint8Array): void {
    const meta = parseDigitransitTopic(topic);
    if (!meta) return;

    let decoded;
    try {
      decoded = decodeGtfsRtVehiclePositions(payload);
    } catch {
      return;
    }

    const nowIso = new Date().toISOString();
    for (const vp of decoded) {
      if (vp.lat === null || vp.lon === null || !isValidCoordinate(vp.lat, vp.lon)) {
        continue;
      }

      const rawId = vp.vehicleId || vp.entityId || meta.vehicleId;
      if (!rawId) continue;

      const id = `${this.options.region}:${meta.mode}:${rawId}`;
      const tsIso =
        vp.timestampSeconds && vp.timestampSeconds > 1_000_000_000
          ? new Date(vp.timestampSeconds * 1000).toISOString()
          : nowIso;

      const prev = this.vehicles.get(id);
      if (prev && new Date(tsIso).getTime() < new Date(prev.timestamp).getTime()) {
        continue; // Ignore out-of-order stale frame
      }

      const routeLabel = meta.shortName || vp.routeId || meta.routeId || null;
      const bearing =
        vp.bearing !== null && Number.isFinite(vp.bearing)
          ? ((vp.bearing % 360) + 360) % 360
          : null;
      const speedMs =
        vp.speedMs !== null && Number.isFinite(vp.speedMs) && vp.speedMs >= 0 && vp.speedMs < 80
          ? vp.speedMs
          : null;

      const vehicle: UnifiedVehicle = {
        id,
        sourceId: rawId,
        region: this.options.region,
        country: 'FI',
        city: this.options.city,
        operator: this.options.operator,
        mode: meta.mode,
        route: routeLabel,
        headsign: meta.headsign,
        direction: meta.directionId ?? undefined,
        tripId: vp.tripId || meta.tripId || undefined,
        position: {
          lat: vp.lat,
          lon: vp.lon,
          bearing,
          speedMs,
          snapped: false,
          level: 'surface',
        },
        delaySeconds: null,
        asset: {
          modelType: modelForMode(meta.mode),
          liveryId: defaultLiveryForMode(meta.mode),
        },
        timestamp: tsIso,
        lastSeen: nowIso,
        status: 'live',
        attribution: {
          source: `${this.options.operator} / Digitransit Waltti GTFS-RT`,
          license: 'CC BY 4.0',
          url: 'https://digitransit.fi/en/developers/',
        },
      };

      this.vehicles.set(id, vehicle);
      this.pending.set(id, vehicle);
      this.lastMessageAt = nowIso;
    }
  }

  private flushPending(): void {
    if (this.pending.size === 0) return;
    const batch = Array.from(this.pending.values());
    this.pending.clear();
    for (const listener of this.listeners) {
      listener(batch);
    }
  }

  async disconnect(): Promise<void> {
    if (this.flushTimer) {
      clearInterval(this.flushTimer);
      this.flushTimer = null;
    }
    this.pending.clear();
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
      status: this.connected ? 'healthy' : this.lastError ? 'down' : 'degraded',
      connected: this.connected,
      lastMessageAt: this.lastMessageAt,
      vehicleCount: this.vehicles.size,
      lastError: this.lastError,
      latencyMs: null,
    };
  }
}

export * from './protobuf.js';
