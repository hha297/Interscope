import {
  isValidCoordinate,
  type AdapterHealth,
  type Attribution,
  type BBox,
  type TransitAdapter,
  type TransportMode,
  type UnifiedVehicle,
  type VehicleModelType,
} from '@interscope/shared-types';
import { decodeGtfsRtFeedMessage, type DecodedVehiclePosition } from './protobuf.js';

export { decodeGtfsRtFeedMessage, type DecodedFeedMessage, type DecodedVehiclePosition } from './protobuf.js';

export interface GtfsRtGenericAdapterOptions {
  /** Unique adapter ID, e.g. `fintraffic-gtfsrt-porvoo`. */
  id: string;
  region: string;
  country: string;
  city: string;
  operator: string;
  feedUrl: string;
  /** Optional API key value sent via `apiKeyHeader` (default: `x-api-key`). */
  apiKey?: string;
  apiKeyHeader?: string;
  extraHeaders?: Record<string, string>;
  /** Optional geographic filter `[minLon, minLat, maxLon, maxLat]`. */
  bbox?: BBox;
  defaultMode?: TransportMode;
  pollIntervalMs?: number;
  requestTimeoutMs?: number;
  attribution: Attribution;
  /** Optional custom resolver to normalize route short names from GTFS-RT `route_id`. */
  formatRoute?: (rawRouteId: string | undefined, vehicle: DecodedVehiclePosition) => string | null;
  /** Optional custom fetch override (useful for unit tests). */
  fetchImpl?: typeof fetch;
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

export class GtfsRtGenericAdapter implements TransitAdapter {
  readonly id: string;
  readonly region: string;
  private readonly options: GtfsRtGenericAdapterOptions;
  private readonly vehicles = new Map<string, UnifiedVehicle>();
  private readonly fetchImpl: typeof fetch;
  private handlers: Array<(vehicles: UnifiedVehicle[]) => void> = [];
  private timer: ReturnType<typeof setTimeout> | null = null;
  private running = false;
  private connected = false;
  private lastMessageAt: string | null = null;
  private lastError: string | null = null;
  private latencyMs: number | null = null;
  private failureCount = 0;

  constructor(options: GtfsRtGenericAdapterOptions) {
    this.id = options.id;
    this.region = options.region;
    this.options = options;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  onUpdate(handler: (vehicles: UnifiedVehicle[]) => void): void {
    this.handlers.push(handler);
  }

  async connect(): Promise<void> {
    if (this.running) return;
    this.running = true;
    await this.pollOnce();
    this.scheduleNext();
  }

  async disconnect(): Promise<void> {
    this.running = false;
    this.connected = false;
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  async getVehicles(): Promise<UnifiedVehicle[]> {
    return Array.from(this.vehicles.values());
  }

  async healthCheck(): Promise<AdapterHealth> {
    const status =
      !this.running
        ? 'disabled'
        : this.connected && this.failureCount === 0
          ? 'healthy'
          : this.failureCount > 0 && this.vehicles.size > 0
            ? 'degraded'
            : 'down';
    return {
      id: this.id,
      region: this.region,
      status,
      connected: this.connected,
      vehicleCount: this.vehicles.size,
      lastMessageAt: this.lastMessageAt,
      lastError: this.lastError,
      latencyMs: this.latencyMs,
    };
  }

  private scheduleNext(): void {
    if (!this.running) return;
    const baseMs = this.options.pollIntervalMs ?? 8000;
    const delayMs =
      this.failureCount === 0
        ? baseMs
        : Math.min(60_000, baseMs * Math.pow(1.6, Math.min(this.failureCount, 5)));
    this.timer = setTimeout(async () => {
      this.timer = null;
      await this.pollOnce();
      this.scheduleNext();
    }, delayMs);
  }

  async pollOnce(): Promise<void> {
    const started = Date.now();
    const headers: Record<string, string> = {
      Accept: 'application/x-protobuf, application/octet-stream, */*',
      ...(this.options.extraHeaders ?? {}),
    };
    if (this.options.apiKey) {
      headers[this.options.apiKeyHeader ?? 'x-api-key'] = this.options.apiKey;
    }

    try {
      const res = await this.fetchImpl(this.options.feedUrl, {
        headers,
        signal: AbortSignal.timeout(this.options.requestTimeoutMs ?? 10_000),
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} ${res.statusText}`);
      }
      const bytes = new Uint8Array(await res.arrayBuffer());
      const feed = decodeGtfsRtFeedMessage(bytes);
      const nowIso = new Date().toISOString();
      const mode = this.options.defaultMode ?? 'bus';
      const next = new Map<string, UnifiedVehicle>();

      for (const item of feed.vehicles) {
        if (item.lat === null || item.lon === null || !isValidCoordinate(item.lat, item.lon)) {
          continue;
        }
        if (this.options.bbox) {
          const [minLon, minLat, maxLon, maxLat] = this.options.bbox;
          if (item.lon < minLon || item.lon > maxLon || item.lat < minLat || item.lat > maxLat) {
            continue;
          }
        }
        const rawId = item.vehicleId || item.entityId || item.tripId;
        if (!rawId) continue;

        const tsSeconds = item.timestampSeconds ?? feed.headerTimestampSeconds;
        const tsIso =
          tsSeconds && Number.isFinite(tsSeconds) && tsSeconds > 1_000_000_000
            ? new Date(tsSeconds * 1000).toISOString()
            : nowIso;
        const route = this.options.formatRoute
          ? this.options.formatRoute(item.routeId, item)
          : item.routeId ?? null;
        const normalizedBearing =
          item.bearing !== null && Number.isFinite(item.bearing)
            ? ((item.bearing % 360) + 360) % 360
            : null;
        const normalizedSpeed =
          item.speedMs !== null && Number.isFinite(item.speedMs) && item.speedMs >= 0 && item.speedMs <= 150
            ? item.speedMs
            : null;

        const id = `${this.region}:${rawId}`;
        next.set(id, {
          id,
          sourceId: rawId,
          region: this.region,
          country: this.options.country,
          city: this.options.city,
          operator: this.options.operator,
          mode,
          route,
          headsign: null,
          direction: item.directionId !== undefined ? String(item.directionId) : null,
          tripId: item.tripId ?? null,
          position: {
            lat: item.lat,
            lon: item.lon,
            bearing: normalizedBearing,
            speedMs: normalizedSpeed,
            snapped: false,
          },
          delaySeconds: null,
          asset: {
            modelType: modelForMode(mode),
            liveryId: defaultLiveryForMode(mode),
          },
          timestamp: tsIso,
          lastSeen: nowIso,
          status: 'live',
          attribution: this.options.attribution,
        });
      }

      this.vehicles.clear();
      for (const [k, v] of next.entries()) this.vehicles.set(k, v);

      this.connected = true;
      this.failureCount = 0;
      this.lastError = null;
      this.lastMessageAt = nowIso;
      this.latencyMs = Date.now() - started;

      const snapshot = Array.from(this.vehicles.values());
      for (const handler of this.handlers) {
        handler(snapshot);
      }
    } catch (err) {
      this.failureCount++;
      this.connected = false;
      this.latencyMs = Date.now() - started;
      this.lastError = err instanceof Error ? err.message : String(err);
    }
  }
}
