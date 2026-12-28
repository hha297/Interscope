import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import {
  TransportModeSchema,
  parseBBoxParam,
  type RouteInfo,
  type TransitAdapter,
} from '@interscope/shared-types';
import type { AppConfig } from './config.js';
import { STATIC_OPERATORS, STATIC_REGIONS, STATIC_STOPS, findRegion } from './catalog.js';
import { VehicleStore } from './store.js';
import { RealtimeGateway } from './realtime.js';
import { RouteDetailService } from './routeService.js';
import {
  RegionManager,
  createDefaultAdapterFactory,
  type AdapterFactory,
} from './regionManager.js';

const MODE_COLORS: Record<string, string> = {
  bus: '#007AC9',
  tram: '#008151',
  metro: '#CA4000',
  train: '#00873E',
  ferry: '#007A99',
};

export interface AppInstance {
  app: FastifyInstance;
  store: VehicleStore;
  gateway: RealtimeGateway;
  regions: RegionManager;
  shutdown: () => Promise<void>;
}

/**
 * Create backend server.
 * When `explicitAdapters` is passed (unit tests), they are bound to `config.defaultRegion`.
 * Otherwise, RegionManager runs on-demand real adapters per region.
 */
export async function createServer(
  config: AppConfig,
  explicitAdapters?: TransitAdapter[],
): Promise<AppInstance> {
  const app = Fastify({ logger: false });
  await app.register(cors, {
    origin: config.corsOrigin === '*' ? true : config.corsOrigin.split(',').map((s) => s.trim()),
  });

  const store = new VehicleStore(config.staleAfterMs, config.expiredAfterMs);
  const routeService = new RouteDetailService(config);

  let gatewayRef: RealtimeGateway | null = null;

  const adapterFactory: AdapterFactory = explicitAdapters
    ? (regionId: string) => (regionId === config.defaultRegion ? explicitAdapters : [])
    : createDefaultAdapterFactory(config);

  const regions = new RegionManager(
    adapterFactory,
    {
      onBatch: (regionId, batch) => {
        const results = store.upsertBatch(batch);
        gatewayRef?.broadcastBatch(
          regionId,
          results.map((r) => r.vehicle),
          [],
        );
      },
      onStatusChange: (regionId, status) => {
        gatewayRef?.broadcastRegionStatus(regionId, status);
      },
    },
    config.regionIdleShutdownMs,
    new Set([config.defaultRegion]),
  );

  const gateway = new RealtimeGateway(app.server, store, '/api/v1/realtime', {
    onSubscribe: (regionId) => regions.retain(regionId),
    onUnsubscribe: (regionId) => regions.release(regionId),
  });
  gatewayRef = gateway;

  const sweepTimer = setInterval(() => {
    const { stale, removedIds } = store.sweepFreshness();
    if (stale.length === 0 && removedIds.length === 0) return;

    const byRegion = new Map<string, { upserts: typeof stale; removed: string[] }>();
    for (const v of stale) {
      let bucket = byRegion.get(v.region);
      if (!bucket) {
        bucket = { upserts: [], removed: [] };
        byRegion.set(v.region, bucket);
      }
      bucket.upserts.push(v);
    }
    for (const r of removedIds) {
      let bucket = byRegion.get(r.region);
      if (!bucket) {
        bucket = { upserts: [], removed: [] };
        byRegion.set(r.region, bucket);
      }
      bucket.removed.push(r.id);
    }
    for (const [regionId, bucket] of byRegion.entries()) {
      gateway.broadcastBatch(regionId, bucket.upserts, bucket.removed);
    }
  }, 5000);
  (sweepTimer as { unref?: () => void }).unref?.();

  // Health endpoints
  const healthHandler = async () => {
    const adapterHealth = await regions.getAllHealth();
    return {
      status: 'ok',
      timestamp: new Date().toISOString(),
      mode: config.mockFeeds ? 'mock' : 'live',
      vehicleCount: store.count(),
      wsConnections: gateway.connectionCount,
      adapters: adapterHealth,
    };
  };

  app.get('/health', healthHandler);
  app.get('/ready', healthHandler);
  app.get('/api/v1/health', healthHandler);

  // Regions (searchable by country name, adminArea, city name, or region id)
  app.get('/api/v1/regions', async (request) => {
    const q = request.query as { country?: string; q?: string };
    const country = q.country?.toUpperCase();
    const search = q.q?.trim().toLowerCase();

    const items = STATIC_REGIONS.filter((r) => {
      if (country && r.country !== country) return false;
      if (search) {
        const hay = [
          r.id,
          r.name,
          r.city,
          r.adminArea,
          r.countryName,
          ...r.cities.map((c) => c.name),
          ...r.operators,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    }).map((r) => ({
      ...r,
      simulated: config.mockFeeds && r.id === config.defaultRegion,
      status: regions.getStatus(r.id),
      vehicleCount: store.count(r.id),
    }));
    return { regions: items };
  });

  // Operators
  app.get('/api/v1/operators', async (request) => {
    const q = request.query as { region?: string; country?: string };
    const country = q.country?.toUpperCase();
    const items = STATIC_OPERATORS.filter((op) => {
      if (q.region && op.region !== q.region) return false;
      if (country && op.country !== country) return false;
      return true;
    });
    return { operators: items };
  });

  // Routes (derived dynamically from active vehicles)
  app.get('/api/v1/routes', async (request) => {
    const q = request.query as { region?: string; mode?: string; q?: string };
    const modeParsed = q.mode ? TransportModeSchema.safeParse(q.mode) : null;
    const vehicles = store.query({
      region: q.region,
      mode: modeParsed?.success ? modeParsed.data : undefined,
      limit: 2500,
    });
    const map = new Map<string, RouteInfo>();
    const search = q.q?.toLowerCase();

    for (const v of vehicles) {
      if (!v.route) continue;
      const key = `${v.region}:${v.operator}:${v.mode}:${v.route}`;
      if (search && !`${v.route} ${v.headsign ?? ''} ${v.operator}`.toLowerCase().includes(search)) {
        continue;
      }
      const existing = map.get(key);
      if (existing) {
        existing.activeVehicles++;
      } else {
        map.set(key, {
          id: key,
          region: v.region,
          operator: v.operator,
          mode: v.mode,
          shortName: v.route,
          longName: v.headsign ?? `${v.operator} ${v.route}`,
          color: MODE_COLORS[v.mode] ?? '#007AC9',
          activeVehicles: 1,
        });
      }
    }

    return {
      routes: Array.from(map.values()).sort((a, b) => a.shortName.localeCompare(b.shortName)),
    };
  });

  // Stops
  app.get('/api/v1/stops', async (request) => {
    const q = request.query as { region?: string; q?: string };
    const search = q.q?.toLowerCase();
    const items = STATIC_STOPS.filter((s) => {
      if (q.region && s.region !== q.region) return false;
      if (search && !`${s.name} ${s.code ?? ''}`.toLowerCase().includes(search)) return false;
      return true;
    });
    return { stops: items };
  });

  // Vehicles snapshot (starts requested region on demand if valid and idle)
  app.get('/api/v1/vehicles', async (request, reply) => {
    const q = request.query as {
      region?: string;
      mode?: string;
      route?: string;
      operator?: string;
      bbox?: string;
      limit?: string;
    };

    const bbox = q.bbox ? parseBBoxParam(q.bbox) : undefined;
    if (q.bbox && !bbox) {
      return reply.status(400).send({
        error: 'INVALID_BBOX',
        message: 'bbox must be formatted as minLon,minLat,maxLon,maxLat with valid bounds.',
      });
    }

    let mode;
    if (q.mode) {
      const parsed = TransportModeSchema.safeParse(q.mode);
      if (!parsed.success) {
        return reply.status(400).send({
          error: 'INVALID_MODE',
          message: 'mode must be one of bus, tram, metro, train, ferry.',
        });
      }
      mode = parsed.data;
    }

    if (q.region && findRegion(q.region)) {
      await regions.ensureActive(q.region);
    }

    const limitNum = q.limit ? Math.min(2500, Math.max(1, Number(q.limit) || 2000)) : 2000;
    const vehicles = store.query({
      region: q.region,
      mode,
      route: q.route,
      operator: q.operator,
      bbox: bbox ?? undefined,
      limit: limitNum,
    });

    return {
      count: vehicles.length,
      serverTime: new Date().toISOString(),
      mode: config.mockFeeds ? 'mock' : 'live',
      regionStatus: q.region ? regions.getStatus(q.region) : undefined,
      vehicles,
    };
  });

  // Single vehicle
  app.get('/api/v1/vehicles/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const vehicle = store.getById(id);
    if (!vehicle) {
      return reply.status(404).send({
        error: 'VEHICLE_NOT_FOUND',
        message: `Vehicle ${id} not found or expired.`,
      });
    }
    return { vehicle };
  });

  // Complete route geometry & ordered stops for a selected vehicle
  app.get('/api/v1/vehicles/:id/route', async (request, reply) => {
    const { id } = request.params as { id: string };
    const vehicle = store.getById(id);
    if (!vehicle) {
      return reply.status(404).send({
        error: 'VEHICLE_NOT_FOUND',
        message: `Vehicle ${id} not found or expired.`,
      });
    }
    const route = await routeService.getVehicleRoute(vehicle);
    return { route };
  });

  // Warm up default region (does not block server start on external networks in live mode)
  if (explicitAdapters) {
    await regions.ensureActive(config.defaultRegion);
  } else {
    void regions.ensureActive(config.defaultRegion);
  }

  const shutdown = async () => {
    clearInterval(sweepTimer);
    await regions.shutdownAll();
    await gateway.close();
    await app.close();
  };

  return { app, store, gateway, regions, shutdown };
}
