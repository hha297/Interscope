import { PollingTransitAdapter, fetchText, toFiniteNumber } from '@interscope/adapter-core';
import {
  isValidCoordinate,
  normalizeBearing,
  type BBox,
  type TransportMode,
  type UnifiedVehicle,
} from '@interscope/shared-types';

/**
 * Tallinn public transport live GPS feed (CSV).
 * Endpoint verified 2026-12-28: https://transport.tallinn.ee/gps.txt (public, no API key).
 *
 * Row format: type,line,lon*1e6,lat*1e6,(unused),heading,vehicleId,(flag),(unused),destination
 * Vehicle type: 1 = trolleybus (rendered as bus), 2 = bus, 3 = tram.
 * The feed carries no per-row timestamp; the fetch time is used as the observation time.
 * License: published by Tallinn city (Tallinna Transport); terms not machine-verified.
 */
const TYPE_MAP: Record<string, TransportMode> = { '1': 'bus', '2': 'bus', '3': 'tram' };

const ATTRIBUTION = {
  source: 'Tallinna Transport (transport.tallinn.ee)',
  license: 'Tallinn open data — see transport.tallinn.ee terms',
  url: 'https://transport.tallinn.ee/',
};

export function normalizeTallinnRow(row: string, region: string, nowIso: string): UnifiedVehicle | null {
  const parts = row.split(',');
  if (parts.length < 7) return null;
  const [type, line, lonRaw, latRaw, , headingRaw, vehicleId] = parts;
  const mode = type ? TYPE_MAP[type] : undefined;
  if (!mode || !vehicleId) return null;
  const lonE6 = toFiniteNumber(lonRaw);
  const latE6 = toFiniteNumber(latRaw);
  if (lonE6 === null || latE6 === null) return null;
  const lat = latE6 / 1e6;
  const lon = lonE6 / 1e6;
  if (!isValidCoordinate(lat, lon)) return null;
  const destination = parts.slice(9).join(',').trim();

  return {
    id: `${region}:${mode}:${type}-${vehicleId.trim()}`,
    sourceId: vehicleId.trim(),
    region,
    country: 'EE',
    city: 'Tallinn',
    operator: 'Tallinna Linnatranspordi AS',
    mode,
    route: line?.trim() || null,
    headsign: destination || null,
    position: {
      lat,
      lon,
      bearing: normalizeBearing(toFiniteNumber(headingRaw)),
      speedMs: null,
      snapped: false,
    },
    delaySeconds: null,
    asset:
      mode === 'tram'
        ? { modelType: 'tram_module', liveryId: 'generic_tram' }
        : { modelType: 'bus_standard', liveryId: 'generic_bus' },
    timestamp: nowIso,
    lastSeen: nowIso,
    status: 'live',
    attribution: ATTRIBUTION,
  };
}

export interface TallinnAdapterOptions {
  region: string;
  bbox?: BBox;
  pollIntervalMs?: number;
  url?: string;
}

export class TallinnGpsAdapter extends PollingTransitAdapter {
  private readonly url: string;
  private readonly lastPositions = new Map<string, string>();

  constructor(options: TallinnAdapterOptions) {
    super({
      id: 'tallinn-gps',
      region: options.region,
      bbox: options.bbox,
      pollIntervalMs: options.pollIntervalMs ?? 10_000,
    });
    this.url = options.url ?? 'https://transport.tallinn.ee/gps.txt';
  }

  protected async fetchVehicles(signal: AbortSignal): Promise<UnifiedVehicle[]> {
    const text = await fetchText(this.url, {
      signal,
      headers: {
        'User-Agent': 'InterscopeTransitTracker/0.1 (+https://github.com/hha297/Interscope)',
        Accept: 'text/plain,*/*',
      },
    });
    const nowIso = new Date().toISOString();
    const out: UnifiedVehicle[] = [];
    for (const row of text.split(/\r?\n/)) {
      if (!row.trim()) continue;
      const v = normalizeTallinnRow(row, this.region, nowIso);
      if (!v) continue;
      // The feed has no timestamps: only treat a row as a new observation when it moved
      const key = `${v.position.lat},${v.position.lon}`;
      const prev = this.lastPositions.get(v.id);
      this.lastPositions.set(v.id, key);
      if (prev === key) continue;
      out.push(v);
    }
    return out;
  }
}
