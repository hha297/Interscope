import {
  evaluateVehicleFreshness,
  isPointInBBox,
  type BBox,
  type TransportMode,
  type UnifiedVehicle,
} from '@interscope/shared-types';

export interface VehicleQuery {
  region?: string;
  mode?: TransportMode;
  route?: string;
  operator?: string;
  bbox?: BBox;
  limit?: number;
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
    const limit = filter.limit ?? 500;
    const out: UnifiedVehicle[] = [];
    const routeLower = filter.route?.toLowerCase();
    const opLower = filter.operator?.toLowerCase();

    for (const v of this.vehicles.values()) {
      if (filter.region && v.region !== filter.region) continue;
      if (filter.mode && v.mode !== filter.mode) continue;
      if (opLower && v.operator.toLowerCase() !== opLower) continue;
      if (routeLower && (!v.route || v.route.toLowerCase() !== routeLower)) continue;
      if (filter.bbox && !isPointInBBox(v.position.lat, v.position.lon, filter.bbox)) continue;
      out.push(v);
      if (out.length >= limit) break;
    }
    return out;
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
