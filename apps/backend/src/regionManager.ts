import type {
  AdapterHealth,
  RegionRuntimeStatus,
  TransitAdapter,
  UnifiedVehicle,
} from '@interscope/shared-types';
import { MockTransitAdapter } from '@interscope/adapter-mock';
import { HslMqttAdapter } from '@interscope/adapter-hsl-mqtt';
import { DigitransitMqttAdapter } from '@interscope/adapter-digitransit-mqtt';
import { FintrafficVrAdapter } from '@interscope/adapter-fintraffic-vr';
import { ItsFactoryAdapter } from '@interscope/adapter-itsfactory';
import { FoliAdapter } from '@interscope/adapter-foli';
import { EnturAdapter } from '@interscope/adapter-entur';
import { TallinnGpsAdapter } from '@interscope/adapter-tallinn';
import type { AppConfig } from './config.js';
import { findRegion } from './catalog.js';

export type AdapterFactory = (regionId: string) => TransitAdapter[];

const WALTTI_MQTT_FEEDS: Record<string, string> = {
  'fi-oulu': 'OULU',
  'fi-jyvaskyla': 'LINKKI',
  'fi-vaasa': 'Vaasa',
  'fi-rovaniemi': 'Rovaniemi',
  'fi-kuopio': 'Kuopio',
  'fi-lahti': 'Lahti',
  'fi-joensuu': 'Joensuu',
  'fi-lappeenranta': 'Lappeenranta',
  'fi-hameenlinna': 'Hameenlinna',
  'fi-kotka': 'Kotka',
  'fi-kouvola': 'Kouvola',
  'fi-mikkeli': 'Mikkeli',
  'fi-pori': 'Pori',
  'fi-rauma': 'Rauma',
  'fi-salo': 'Salo',
  'fi-kajaani': 'Kajaani',
};

export function createDefaultAdapterFactory(config: AppConfig): AdapterFactory {
  return (regionId: string): TransitAdapter[] => {
    const region = findRegion(regionId);
    if (!region) return [];

    if (config.mockFeeds) {
      if (regionId === 'fi-hsl') {
        return [
          new MockTransitAdapter({
            region: regionId,
            maxVehicles: config.mockVehicleCount,
            tickIntervalMs: config.mockTickIntervalMs,
          }),
        ];
      }
      return [];
    }

    switch (regionId) {
      case 'fi-hsl': {
        const list: TransitAdapter[] = [];
        if (config.hslFeedEnabled) {
          list.push(
            new HslMqttAdapter({
              region: 'fi-hsl',
              mqttUrl: config.hslMqttUrl,
              flushIntervalMs: 1000,
            }),
          );
        }
        return list;
      }
      case 'fi-tampere':
        return [new ItsFactoryAdapter({ region: regionId, bbox: region.bbox, pollIntervalMs: 3000 })];
      case 'fi-turku':
        return [new FoliAdapter({ region: regionId, bbox: region.bbox, pollIntervalMs: 4000 })];
      case 'fi-rail':
        return config.vrFeedEnabled
          ? [
              new FintrafficVrAdapter({
                region: regionId,
                baseUrl: config.fintrafficBaseUrl,
                userAgent: config.fintrafficUserAgent,
                bbox: region.bbox,
                pollIntervalMs: 4000,
              }),
            ]
          : [];
      case 'ee-tallinn':
        return [new TallinnGpsAdapter({ region: regionId, bbox: region.bbox, pollIntervalMs: 10000 })];
      case 'no-bergen':
      case 'no-trondheim':
      case 'no-stavanger':
      case 'no-oslo':
        return [
          new EnturAdapter({
            region: regionId,
            city: region.city,
            bbox: region.bbox,
            clientName: config.enturClientName,
            pollIntervalMs: 5000,
          }),
        ];
      default: {
        const feedId = WALTTI_MQTT_FEEDS[regionId];
        if (feedId) {
          return [
            new DigitransitMqttAdapter({
              region: regionId,
              feedId,
              city: region.city,
              operator: region.operators[0] ?? feedId,
              flushIntervalMs: 1000,
            }),
          ];
        }
        return [];
      }
    }
  };
}

interface RegionRuntime {
  regionId: string;
  adapters: TransitAdapter[];
  status: RegionRuntimeStatus;
  subscribers: number;
  idleTimer: ReturnType<typeof setTimeout> | null;
  startPromise: Promise<void> | null;
}

export interface RegionManagerCallbacks {
  onBatch: (regionId: string, vehicles: UnifiedVehicle[]) => void;
  onStatusChange: (regionId: string, status: RegionRuntimeStatus) => void;
}

/**
 * Manages on-demand lifecycle for regional transit ingestion workers.
 *
 * - Default/pinned regions stay running continuously.
 * - Other regions start on first subscriber and stop cleanly after `idleShutdownMs`
 *   with zero subscribers (never torn down while anyone is subscribed).
 */
export class RegionManager {
  private readonly runtimes = new Map<string, RegionRuntime>();

  constructor(
    private readonly factory: AdapterFactory,
    private readonly callbacks: RegionManagerCallbacks,
    private readonly idleShutdownMs: number,
    private readonly pinnedRegions: Set<string>,
  ) {}

  getStatus(regionId: string): RegionRuntimeStatus {
    return this.runtimes.get(regionId)?.status ?? 'idle';
  }

  getActiveAdapterIds(): string[] {
    const out: string[] = [];
    for (const r of this.runtimes.values()) {
      for (const a of r.adapters) out.push(a.id);
    }
    return out;
  }

  async getAllHealth(): Promise<AdapterHealth[]> {
    const checks: Promise<AdapterHealth>[] = [];
    for (const r of this.runtimes.values()) {
      for (const a of r.adapters) {
        checks.push(a.healthCheck());
      }
    }
    return Promise.all(checks);
  }

  async ensureActive(regionId: string): Promise<void> {
    let runtime = this.runtimes.get(regionId);
    if (!runtime) {
      const adapters = this.factory(regionId);
      if (adapters.length === 0) return;
      runtime = {
        regionId,
        adapters,
        status: 'starting',
        subscribers: 0,
        idleTimer: null,
        startPromise: null,
      };
      this.runtimes.set(regionId, runtime);
    }

    if (runtime.idleTimer) {
      clearTimeout(runtime.idleTimer);
      runtime.idleTimer = null;
    }

    if (runtime.status === 'active') return;
    if (runtime.startPromise) return runtime.startPromise;

    runtime.status = 'starting';
    this.callbacks.onStatusChange(regionId, 'starting');

    runtime.startPromise = (async () => {
      try {
        for (const adapter of runtime!.adapters) {
          adapter.onUpdate?.((batch) => {
            this.callbacks.onBatch(regionId, batch);
          });
          await adapter.connect();
          const initial = await adapter.getVehicles();
          if (initial.length > 0) {
            this.callbacks.onBatch(regionId, initial);
          }
        }
        runtime!.status = 'active';
        this.callbacks.onStatusChange(regionId, 'active');
      } catch (err) {
        runtime!.status = 'error';
        this.callbacks.onStatusChange(regionId, 'error');
        console.error(
          JSON.stringify({
            level: 'error',
            msg: 'Region adapter failed to start',
            region: regionId,
            err: err instanceof Error ? err.message : String(err),
          }),
        );
      } finally {
        runtime!.startPromise = null;
      }
    })();

    return runtime.startPromise;
  }

  async retain(regionId: string): Promise<void> {
    await this.ensureActive(regionId);
    const runtime = this.runtimes.get(regionId);
    if (!runtime) return;
    runtime.subscribers++;
    if (runtime.idleTimer) {
      clearTimeout(runtime.idleTimer);
      runtime.idleTimer = null;
    }
  }

  release(regionId: string): void {
    const runtime = this.runtimes.get(regionId);
    if (!runtime) return;
    runtime.subscribers = Math.max(0, runtime.subscribers - 1);
    if (runtime.subscribers > 0 || this.pinnedRegions.has(regionId)) return;

    if (runtime.idleTimer) clearTimeout(runtime.idleTimer);
    runtime.idleTimer = setTimeout(() => {
      if (runtime.subscribers === 0 && !this.pinnedRegions.has(regionId)) {
        void this.stopRegion(regionId);
      }
    }, this.idleShutdownMs);
    (runtime.idleTimer as { unref?: () => void }).unref?.();
  }

  async stopRegion(regionId: string): Promise<void> {
    const runtime = this.runtimes.get(regionId);
    if (!runtime) return;
    if (runtime.idleTimer) {
      clearTimeout(runtime.idleTimer);
      runtime.idleTimer = null;
    }
    for (const adapter of runtime.adapters) {
      await adapter.disconnect();
    }
    this.runtimes.delete(regionId);
    this.callbacks.onStatusChange(regionId, 'idle');
  }

  async shutdownAll(): Promise<void> {
    const ids = Array.from(this.runtimes.keys());
    await Promise.all(ids.map((id) => this.stopRegion(id)));
  }
}
