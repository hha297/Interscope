import {
  PollingTransitAdapter,
  fetchJson,
  toFiniteNumber,
  toIsoTimestamp,
} from '@interscope/adapter-core';
import {
  isValidCoordinate,
  normalizeBearing,
  type BBox,
  type TransportMode,
  type UnifiedVehicle,
  type VehicleModelType,
} from '@interscope/shared-types';

/**
 * Entur (Norway) realtime Vehicles GraphQL API.
 * Endpoint verified 2026-12-28: https://api.entur.io/realtime/v2/vehicles/graphql
 * No API key; the `ET-Client-Name` header is mandatory (format "<company>-<application>").
 * License: NLOD (Norwegian Licence for Open Government Data).
 * Coverage note: only operators that publish SIRI-VM to Entur appear (e.g. Ruter/Oslo city
 * vehicles were absent at verification time).
 */
export interface EnturVehicle {
  vehicleId?: string;
  codespace?: { codespaceId?: string };
  mode?: string;
  lastUpdated?: string;
  bearing?: number | null;
  speed?: number | null;
  delay?: number | null;
  line?: { publicCode?: string | null; lineName?: string | null };
  serviceJourney?: { id?: string | null } | null;
  destinationName?: string | null;
  location?: { latitude?: number; longitude?: number };
}

interface EnturGraphQlResponse {
  data?: { vehicles?: EnturVehicle[] };
  errors?: Array<{ message?: string }>;
}

const MODE_MAP: Record<string, { mode: TransportMode; modelType: VehicleModelType; livery: string }> = {
  BUS: { mode: 'bus', modelType: 'bus_standard', livery: 'generic_bus' },
  COACH: { mode: 'bus', modelType: 'bus_standard', livery: 'generic_bus' },
  TRAM: { mode: 'tram', modelType: 'tram_module', livery: 'generic_tram' },
  METRO: { mode: 'metro', modelType: 'metro_car', livery: 'generic_metro' },
  RAIL: { mode: 'train', modelType: 'train_car', livery: 'generic_train' },
  WATER: { mode: 'ferry', modelType: 'ferry', livery: 'generic_ferry' },
  FERRY: { mode: 'ferry', modelType: 'ferry', livery: 'generic_ferry' },
};

export function normalizeEnturVehicle(
  raw: EnturVehicle,
  region: string,
  city: string,
  nowIso: string,
): UnifiedVehicle | null {
  const lat = toFiniteNumber(raw.location?.latitude);
  const lon = toFiniteNumber(raw.location?.longitude);
  if (lat === null || lon === null || !isValidCoordinate(lat, lon)) return null;
  if (!raw.vehicleId) return null;
  const mapped = raw.mode ? MODE_MAP[raw.mode.toUpperCase()] : undefined;
  if (!mapped) return null; // AIR, TAXI, unknown modes are out of scope

  const codespace = raw.codespace?.codespaceId ?? 'ENT';
  const speed = toFiniteNumber(raw.speed);
  const delay = toFiniteNumber(raw.delay);

  return {
    id: `${region}:${mapped.mode}:${codespace}-${raw.vehicleId}`,
    sourceId: raw.vehicleId,
    region,
    country: 'NO',
    city,
    operator: codespace,
    mode: mapped.mode,
    route: raw.line?.publicCode?.trim() || null,
    headsign: raw.destinationName?.trim() || null,
    tripId: raw.serviceJourney?.id?.trim() || undefined,
    position: {
      lat,
      lon,
      bearing: normalizeBearing(toFiniteNumber(raw.bearing)),
      speedMs: speed !== null && speed >= 0 ? speed : null,
      snapped: false,
    },
    delaySeconds: delay !== null ? Math.round(delay) : null,
    asset: { modelType: mapped.modelType, liveryId: mapped.livery },
    timestamp: toIsoTimestamp(raw.lastUpdated, nowIso),
    lastSeen: nowIso,
    status: 'live',
    attribution: {
      source: `Entur (${codespace})`,
      license: 'NLOD',
      url: 'https://developer.entur.org/',
    },
  };
}

export interface EnturAdapterOptions {
  region: string;
  city: string;
  bbox: BBox;
  clientName: string;
  pollIntervalMs?: number;
  url?: string;
}

const QUERY = `query Vehicles($minLat: Float!, $minLon: Float!, $maxLat: Float!, $maxLon: Float!) {
  vehicles(boundingBox: { minLat: $minLat, minLon: $minLon, maxLat: $maxLat, maxLon: $maxLon }) {
    vehicleId
    codespace { codespaceId }
    mode
    lastUpdated
    bearing
    speed
    delay
    line { publicCode }
    serviceJourney { id }
    destinationName
    location { latitude longitude }
  }
}`;

export class EnturAdapter extends PollingTransitAdapter {
  private readonly url: string;
  private readonly clientName: string;
  private readonly city: string;
  private readonly box: BBox;

  constructor(options: EnturAdapterOptions) {
    super({
      id: `entur-${options.region}`,
      region: options.region,
      bbox: options.bbox,
      pollIntervalMs: options.pollIntervalMs ?? 5000,
    });
    this.url = options.url ?? 'https://api.entur.io/realtime/v2/vehicles/graphql';
    this.clientName = options.clientName;
    this.city = options.city;
    this.box = options.bbox;
  }

  protected async fetchVehicles(signal: AbortSignal): Promise<UnifiedVehicle[]> {
    const [minLon, minLat, maxLon, maxLat] = this.box;
    const data = await fetchJson<EnturGraphQlResponse>(this.url, {
      method: 'POST',
      signal,
      headers: {
        'Content-Type': 'application/json',
        'ET-Client-Name': this.clientName,
      },
      body: JSON.stringify({ query: QUERY, variables: { minLat, minLon, maxLat, maxLon } }),
    });
    if (data.errors && data.errors.length > 0) {
      throw new Error(`Entur GraphQL error: ${data.errors[0]?.message ?? 'unknown'}`);
    }
    const list = data.data?.vehicles;
    if (!Array.isArray(list)) throw new Error('Entur response missing data.vehicles');
    const nowIso = new Date().toISOString();
    const out: UnifiedVehicle[] = [];
    for (const raw of list) {
      const v = normalizeEnturVehicle(raw, this.region, this.city, nowIso);
      if (v) out.push(v);
    }
    return out;
  }
}
