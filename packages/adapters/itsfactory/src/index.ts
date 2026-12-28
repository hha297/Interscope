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
 * ITS Factory (Tampere, Nysse) SIRI-like Vehicle Activity JSON.
 * Endpoint verified 2026-12-28: https://data.itsfactory.fi/journeys/api/1/vehicle-activity
 * Public, no API key. License: CC BY 4.0 (ITS Factory / Tampere Regional Transport).
 */
export interface ItsFactoryVehicleActivity {
  recordedAtTime?: string;
  monitoredVehicleJourney?: {
    lineRef?: string;
    directionRef?: string;
    framedVehicleJourneyRef?: {
      datedVehicleJourneyRef?: string;
    };
    vehicleLocation?: { longitude?: string | number; latitude?: string | number };
    operatorRef?: string;
    bearing?: string | number;
    delay?: string;
    vehicleRef?: string;
    speed?: string | number;
  };
}

export interface ItsFactoryResponse {
  status?: string;
  body?: ItsFactoryVehicleActivity[];
}

/** Tampere tram (Tampereen Raitiotie) operator reference in the ITS Factory feed. */
export const TAMPERE_TRAM_OPERATOR_REFS = new Set(['56920']);

const ATTRIBUTION = {
  source: 'ITS Factory / Tampere Regional Transport (Nysse)',
  license: 'CC BY 4.0',
  url: 'https://data.itsfactory.fi/journeys/api/1/vehicle-activity',
};

export function normalizeItsFactoryActivity(
  item: ItsFactoryVehicleActivity,
  region: string,
  nowIso: string,
): UnifiedVehicle | null {
  const mvj = item.monitoredVehicleJourney;
  if (!mvj?.vehicleLocation || !mvj.vehicleRef) return null;
  const lat = toFiniteNumber(mvj.vehicleLocation.latitude);
  const lon = toFiniteNumber(mvj.vehicleLocation.longitude);
  if (lat === null || lon === null || !isValidCoordinate(lat, lon)) return null;

  const isTram = mvj.operatorRef !== undefined && TAMPERE_TRAM_OPERATOR_REFS.has(mvj.operatorRef);
  const mode = isTram ? 'tram' : 'bus';
  const speedKmh = toFiniteNumber(mvj.speed);
  const route = mvj.lineRef?.trim() || null;
  const direction = mvj.directionRef?.trim() || null;
  const tripId = mvj.framedVehicleJourneyRef?.datedVehicleJourneyRef?.trim() || null;

  return {
    id: `${region}:${mode}:${mvj.vehicleRef}`,
    sourceId: mvj.vehicleRef,
    region,
    country: 'FI',
    city: 'Tampere',
    operator: isTram ? 'Tampere Tramway' : 'Nysse',
    mode,
    route,
    headsign: null,
    direction,
    tripId,
    position: {
      lat,
      lon,
      bearing: normalizeBearing(toFiniteNumber(mvj.bearing)),
      speedMs: speedKmh !== null && speedKmh >= 0 ? Number((speedKmh / 3.6).toFixed(1)) : null,
      snapped: false,
    },
    delaySeconds: parseIsoDurationSeconds(mvj.delay),
    asset: isTram
      ? { modelType: 'tram_module', liveryId: 'generic_tram' }
      : { modelType: 'bus_standard', liveryId: 'generic_bus' },
    timestamp: toIsoTimestamp(item.recordedAtTime, nowIso),
    lastSeen: nowIso,
    status: 'live',
    attribution: ATTRIBUTION,
  };
}

export interface ItsFactoryAdapterOptions {
  region: string;
  bbox?: BBox;
  pollIntervalMs?: number;
  baseUrl?: string;
}

export class ItsFactoryAdapter extends PollingTransitAdapter {
  private readonly url: string;

  constructor(options: ItsFactoryAdapterOptions) {
    super({
      id: 'itsfactory-tampere',
      region: options.region,
      bbox: options.bbox,
      pollIntervalMs: options.pollIntervalMs ?? 3000,
    });
    const base = (options.baseUrl ?? 'https://data.itsfactory.fi/journeys/api/1').replace(/\/+$/, '');
    // Exclude onward calls: reduces payload ~8x (1.2 MB -> ~150 KB)
    this.url = `${base}/vehicle-activity?exclude-fields=monitoredVehicleJourney.onwardCalls`;
  }

  protected async fetchVehicles(signal: AbortSignal): Promise<UnifiedVehicle[]> {
    const data = await fetchJson<ItsFactoryResponse>(this.url, { signal });
    if (!Array.isArray(data.body)) {
      throw new Error('ITS Factory response missing body array');
    }
    const nowIso = new Date().toISOString();
    const out: UnifiedVehicle[] = [];
    for (const item of data.body) {
      const v = normalizeItsFactoryActivity(item, this.region, nowIso);
      if (v) out.push(v);
    }
    return out;
  }
}
