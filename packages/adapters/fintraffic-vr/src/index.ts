import { PollingTransitAdapter, fetchJson } from '@interscope/adapter-core';
import {
  isValidCoordinate,
  type BBox,
  type UnifiedVehicle,
} from '@interscope/shared-types';

/**
 * Fintraffic Digitraffic Railway API train-locations/latest item.
 * Note: Digitraffic requires `Accept-Encoding: gzip` (returns HTTP 406 otherwise).
 * Reference: https://www.digitraffic.fi/en/railway-traffic/
 * License: CC BY 4.0
 */
export interface DigitrafficTrainLocation {
  trainNumber: number;
  departureDate: string;
  timestamp: string;
  location: {
    type: 'Point';
    coordinates: [number, number]; // [lon, lat]
  };
  speed?: number; // km/h
}

export interface DigitrafficTrainMeta {
  trainNumber: number;
  commuterLineid?: string | null;
  trainType?: { name?: string | null; trainCategory?: { name?: string | null } | null } | null;
}

interface GraphQlMetaResponse {
  data?: {
    currentlyRunningTrains?: DigitrafficTrainMeta[];
  };
}

export interface FintrafficVrAdapterOptions {
  baseUrl?: string;
  graphQlUrl?: string;
  userAgent?: string;
  pollIntervalMs?: number;
  region?: string;
  bbox?: BBox;
  city?: string;
}

export function normalizeTrainLocation(
  raw: DigitrafficTrainLocation,
  region = 'fi-rail',
  nowIso = new Date().toISOString(),
  meta?: DigitrafficTrainMeta,
  city = 'Finland',
): UnifiedVehicle | null {
  if (!raw.location || raw.location.type !== 'Point' || !Array.isArray(raw.location.coordinates)) {
    return null;
  }
  const [lon, lat] = raw.location.coordinates;
  if (typeof lat !== 'number' || typeof lon !== 'number' || !isValidCoordinate(lat, lon)) {
    return null;
  }

  const timestamp = !Number.isNaN(Date.parse(raw.timestamp)) ? raw.timestamp : nowIso;
  const speedMs =
    typeof raw.speed === 'number' && Number.isFinite(raw.speed) && raw.speed >= 0
      ? Number((raw.speed / 3.6).toFixed(1))
      : null;

  let route = String(raw.trainNumber);
  let headsign: string | null = null;
  if (meta?.commuterLineid) {
    route = meta.commuterLineid;
    headsign = `Commuter #${raw.trainNumber}`;
  } else if (meta?.trainType?.name) {
    const tName = meta.trainType.name.trim();
    route = tName === 'IC' || tName === 'S' || tName === 'PYO' ? `${tName}${raw.trainNumber}` : `${tName} ${raw.trainNumber}`;
    headsign = meta.trainType.trainCategory?.name ?? null;
  }

  return {
    id: `${region}:train:vr-${raw.trainNumber}`,
    sourceId: String(raw.trainNumber),
    region,
    country: 'FI',
    city,
    operator: 'VR',
    mode: 'train',
    route,
    headsign,
    position: {
      lat,
      lon,
      bearing: null,
      speedMs,
      snapped: false,
      level: 'surface',
    },
    delaySeconds: null,
    asset: {
      modelType: 'train_car',
      liveryId: 'finland_vr_train',
    },
    timestamp,
    lastSeen: nowIso,
    status: 'live',
    attribution: {
      source: 'Fintraffic / Digitraffic',
      license: 'CC BY 4.0',
      url: 'https://www.digitraffic.fi/en/railway-traffic/',
    },
  };
}

const META_QUERY = `{
  currentlyRunningTrains(where: {operator: {shortCode: {equals: "vr"}}}) {
    trainNumber
    commuterLineid
    trainType { name trainCategory { name } }
  }
}`;

export class FintrafficVrAdapter extends PollingTransitAdapter {
  private readonly baseUrl: string;
  private readonly graphQlUrl: string;
  private readonly userAgent: string;
  private readonly city: string;
  private readonly metaCache = new Map<number, DigitrafficTrainMeta>();
  private lastMetaRefreshMs = 0;

  constructor(options: FintrafficVrAdapterOptions = {}) {
    super({
      id: `fintraffic-vr-${options.region ?? 'fi-rail'}`,
      region: options.region ?? 'fi-rail',
      bbox: options.bbox,
      pollIntervalMs: options.pollIntervalMs ?? 4000,
    });
    this.baseUrl = (options.baseUrl ?? 'https://rata.digitraffic.fi/api/v1').replace(/\/+$/, '');
    this.graphQlUrl = options.graphQlUrl ?? 'https://rata.digitraffic.fi/api/v2/graphql/graphql';
    this.userAgent = options.userAgent ?? 'InterscopeTransitTracker/0.1';
    this.city = options.city ?? 'Finland';
  }

  private async refreshMetaIfNeeded(signal: AbortSignal): Promise<void> {
    if (Date.now() - this.lastMetaRefreshMs < 60_000 && this.metaCache.size > 0) return;
    try {
      const res = await fetchJson<GraphQlMetaResponse>(this.graphQlUrl, {
        method: 'POST',
        signal,
        headers: {
          'Content-Type': 'application/json',
          'Digitraffic-User': this.userAgent,
          'Accept-Encoding': 'gzip',
        },
        body: JSON.stringify({ query: META_QUERY }),
      });
      const list = res.data?.currentlyRunningTrains;
      if (Array.isArray(list)) {
        for (const item of list) {
          this.metaCache.set(item.trainNumber, item);
        }
        this.lastMetaRefreshMs = Date.now();
      }
    } catch {
      // Metadata enrichment is optional; locations continue working without it
    }
  }

  protected async fetchVehicles(signal: AbortSignal): Promise<UnifiedVehicle[]> {
    await this.refreshMetaIfNeeded(signal);
    const data = await fetchJson<DigitrafficTrainLocation[]>(
      `${this.baseUrl}/train-locations/latest`,
      {
        signal,
        headers: {
          'Digitraffic-User': this.userAgent,
          'Accept-Encoding': 'gzip',
        },
      },
    );
    if (!Array.isArray(data)) {
      throw new Error('Digitraffic train-locations response was not an array');
    }
    const nowIso = new Date().toISOString();
    const out: UnifiedVehicle[] = [];
    for (const item of data) {
      const normalized = normalizeTrainLocation(
        item,
        this.region,
        nowIso,
        this.metaCache.get(item.trainNumber),
        this.city,
      );
      if (normalized) out.push(normalized);
    }
    return out;
  }
}
