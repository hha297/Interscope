import {
  evaluateVehicleFreshness,
  isPointInBBox,
  type BBox,
  type TransportMode,
  type UnifiedVehicle,
} from '@interscope/shared-types';

export type VehicleSortField = 'route' | 'speed' | 'delay' | 'updated';
export type SortOrder = 'asc' | 'desc';

export interface VehicleQuery {
  country?: string;
  region?: string;
  city?: string;
  mode?: TransportMode;
  modes?: TransportMode[];
  route?: string;
  operator?: string;
  status?: UnifiedVehicle['status'];
  q?: string;
  bbox?: BBox;
  sort?: VehicleSortField;
  order?: SortOrder;
  offset?: number;
  limit?: number;
}

export interface VehiclePage {
  items: UnifiedVehicle[];
  total: number;
  offset: number;
  limit: number;
  hasMore: boolean;
}

export interface UpsertResult {
  kind: 'created' | 'updated';
  vehicle: UnifiedVehicle;
}

export class VehicleStore {
  private readonly vehicles = new Map<string, UnifiedVehicle>();

  constructor(
    private readonly staleAfterMs: number,
    private readonly expiredAfterMs: number,
  ) {}

  upsertBatch(batch: UnifiedVehicle[]): UpsertResult[] {
    const results: UpsertResult[] = [];
    for (const vehicle of batch) {
      const existing = this.vehicles.get(vehicle.id);
      this.vehicles.set(vehicle.id, vehicle);
      results.push({
        kind: existing ? 'updated' : 'created',
        vehicle,
      });
    }
    return results;
  }

  getById(id: string): UnifiedVehicle | undefined {
    return this.vehicles.get(id);
  }

  count(region?: string): number {
    if (!region) return this.vehicles.size;
    let total = 0;
    for (const v of this.vehicles.values()) {
      if (v.region === region) total++;
    }
    return total;
  }

  query(filter: VehicleQuery = {}): UnifiedVehicle[] {
    return this.queryPage(filter).items;
  }

  queryPage(filter: VehicleQuery = {}): VehiclePage {
    const limit = Math.max(1, Math.min(2500, filter.limit ?? 500));
    const offset = Math.max(0, filter.offset ?? 0);
    const matches: UnifiedVehicle[] = [];
    const countryUpper = filter.country?.toUpperCase();
    const cityLower = filter.city?.trim().toLowerCase();
    const routeLower = filter.route?.trim().toLowerCase();
    const opLower = filter.operator?.trim().toLowerCase();
    const qLower = filter.q?.trim().toLowerCase();
    const modeSet = filter.modes && filter.modes.length > 0 ? new Set(filter.modes) : null;

    for (const v of this.vehicles.values()) {
      if (countryUpper && v.country.toUpperCase() !== countryUpper) continue;
      if (filter.region && v.region !== filter.region) continue;
      if (cityLower && !v.city.toLowerCase().includes(cityLower)) continue;
      if (filter.mode && v.mode !== filter.mode) continue;
      if (modeSet && !modeSet.has(v.mode)) continue;
      if (opLower && v.operator.toLowerCase() !== opLower) continue;
      if (routeLower && (!v.route || v.route.toLowerCase() !== routeLower)) continue;
      if (filter.status && v.status !== filter.status) continue;
      if (filter.bbox && !isPointInBBox(v.position.lat, v.position.lon, filter.bbox)) continue;
      if (qLower) {
        const hay = `${v.route ?? ''} ${v.headsign ?? ''} ${v.operator} ${v.city} ${v.id}`.toLowerCase();
        if (!hay.includes(qLower)) continue;
      }
      matches.push(v);
    }

    if (filter.sort) {
      const dir = filter.order === 'desc' ? -1 : 1;
      matches.sort((a, b) => {
        switch (filter.sort) {
          case 'route':
            return (
              (a.route ?? '').localeCompare(b.route ?? '', undefined, { numeric: true }) * dir
            );
          case 'speed':
            return ((a.position.speedMs ?? -1) - (b.position.speedMs ?? -1)) * dir;
          case 'delay':
            return ((a.delaySeconds ?? -9999) - (b.delaySeconds ?? -9999)) * dir;
          case 'updated':
            return (new Date(a.lastSeen).getTime() - new Date(b.lastSeen).getTime()) * dir;
          default:
            return 0;
        }
      });
    }

    const total = matches.length;
    const items = matches.slice(offset, offset + limit);
    return {
      items,
      total,
      offset,
      limit,
      hasMore: offset + items.length < total,
    };
  }

  sweepFreshness(nowMs = Date.now()): {
    stale: UnifiedVehicle[];
    removedIds: Array<{ id: string; region: string }>;
  } {
    const stale: UnifiedVehicle[] = [];
    const removedIds: Array<{ id: string; region: string }> = [];

    for (const [id, v] of this.vehicles.entries()) {
      const nextStatus = evaluateVehicleFreshness(v, nowMs, this.staleAfterMs, this.expiredAfterMs);
      if (nextStatus === 'offline') {
        this.vehicles.delete(id);
        removedIds.push({ id, region: v.region });
      } else if (nextStatus !== v.status) {
        const updated: UnifiedVehicle = { ...v, status: nextStatus };
        this.vehicles.set(id, updated);
        if (nextStatus === 'stale') {
          stale.push(updated);
        }
      }
    }

    return { stale, removedIds };
  }
}
