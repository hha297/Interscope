import {
  PollingTransitAdapter,
  fetchJson,
  toFiniteNumber,
  toIsoTimestamp,
} from '@interscope/adapter-core';
import {
  isValidCoordinate,
  normalizeBearing,
  parseIsoDurationSeconds,
  type BBox,
  type UnifiedVehicle,
} from '@interscope/shared-types';

/**
 * Föli (Turku region) SIRI Vehicle Monitoring JSON.
 * Endpoint verified 2026-12-28: https://data.foli.fi/siri/vm (public, no API key).
 * License: CC BY 4.0 (Föli / Turku Region Public Transport).
 */
export interface FoliVehicle {
  recordedattime?: number;
  monitored?: boolean;
  lineref?: string;
  directionref?: string;
  blockref?: string;
  publishedlinename?: string;
  destinationname?: string;
  longitude?: number | string;
  latitude?: number | string;
  bearing?: number | string;
  delay?: string;
  delaysecs?: number;
  vehicleref?: string;
}

export interface FoliResponse {
  status?: string;
  result?: {
    vehicles?: Record<string, FoliVehicle>;
  };
}

const ATTRIBUTION = {
  source: 'Föli / Turku Region Public Transport',
  license: 'CC BY 4.0',
  url: 'https://data.foli.fi/',
};

export function normalizeFoliVehicle(
  key: string,
  raw: FoliVehicle,
  region: string,
  nowIso: string,
): UnifiedVehicle | null {
  if (raw.monitored === false) return null;
  const lat = toFiniteNumber(raw.latitude);
  const lon = toFiniteNumber(raw.longitude);
  if (lat === null || lon === null || !isValidCoordinate(lat, lon)) return null;
  const vehicleRef = raw.vehicleref ?? key;

  const delaySeconds =
    typeof raw.delaysecs === 'number' && Number.isFinite(raw.delaysecs)
      ? Math.round(raw.delaysecs)
      : parseIsoDurationSeconds(raw.delay);

  return {
    id: `${region}:bus:${vehicleRef}`,
    sourceId: vehicleRef,
    region,
    country: 'FI',
    city: 'Turku',
    operator: 'Föli',
    mode: 'bus',
    route: (raw.publishedlinename ?? raw.lineref)?.trim() || null,
    headsign: raw.destinationname?.trim() || null,
    direction: raw.directionref?.trim() || null,
    tripId: raw.blockref?.trim() || null,
    position: {
      lat,
      lon,
      bearing: normalizeBearing(toFiniteNumber(raw.bearing)),
      speedMs: null,
      snapped: false,
    },
    delaySeconds,
    asset: { modelType: 'bus_standard', liveryId: 'generic_bus' },
    timestamp: toIsoTimestamp(raw.recordedattime, nowIso),
    lastSeen: nowIso,
    status: 'live',
    attribution: ATTRIBUTION,
  };
}

export interface FoliAdapterOptions {
  region: string;
  bbox?: BBox;
  pollIntervalMs?: number;
  url?: string;
}

export class FoliAdapter extends PollingTransitAdapter {
  private readonly url: string;

  constructor(options: FoliAdapterOptions) {
    super({
      id: 'foli-turku',
      region: options.region,
      bbox: options.bbox,
      pollIntervalMs: options.pollIntervalMs ?? 4000,
    });
    this.url = options.url ?? 'https://data.foli.fi/siri/vm';
  }

  protected async fetchVehicles(signal: AbortSignal): Promise<UnifiedVehicle[]> {
    const data = await fetchJson<FoliResponse>(this.url, { signal });
    const vehicles = data.result?.vehicles;
    if (!vehicles || typeof vehicles !== 'object') {
      throw new Error('Föli response missing result.vehicles');
    }
    const nowIso = new Date().toISOString();
    const out: UnifiedVehicle[] = [];
    for (const [key, raw] of Object.entries(vehicles)) {
      const v = normalizeFoliVehicle(key, raw, this.region, nowIso);
      if (v) out.push(v);
    }
    return out;
  }
}
