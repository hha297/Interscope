import {
  isPointInBBox,
  type AdapterHealth,
  type BBox,
  type TransitAdapter,
  type UnifiedVehicle,
} from '@interscope/shared-types';

export interface PollingAdapterOptions {
  id: string;
  region: string;
  pollIntervalMs: number;
  /** Optional geographic filter; vehicles outside the box are dropped. */
  bbox?: BBox;
  requestTimeoutMs?: number;
  maxBackoffMs?: number;
}

/**
 * Base class for HTTP-polled realtime feeds.
 *
 * - Uses a self-scheduling timer (never overlapping requests).
 * - Exponential backoff on failures, reset on success.
 * - Emits only vehicles whose source timestamp or position changed (duplicate suppression).
 * - Ignores out-of-order records (older source timestamp than the one already known).
 */
export abstract class PollingTransitAdapter implements TransitAdapter {
  readonly id: string;
  readonly region: string;

  protected readonly pollIntervalMs: number;
  protected readonly bbox: BBox | undefined;
  protected readonly requestTimeoutMs: number;
  private readonly maxBackoffMs: number;

  private readonly vehicles = new Map<string, UnifiedVehicle>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private running = false;
  private inFlight: AbortController | null = null;
  private consecutiveFailures = 0;
  private lastSuccessAt: string | null = null;
  private lastError: string | null = null;
  private lastLatencyMs: number | null = null;
  private updateHandler: ((vehicles: UnifiedVehicle[]) => void) | null = null;

  protected constructor(options: PollingAdapterOptions) {
    this.id = options.id;
    this.region = options.region;
    this.pollIntervalMs = options.pollIntervalMs;
    this.bbox = options.bbox;
    this.requestTimeoutMs = options.requestTimeoutMs ?? 12_000;
    this.maxBackoffMs = options.maxBackoffMs ?? 60_000;
  }

  /** Fetch and normalize the current feed contents. Throw on transport/format errors. */
  protected abstract fetchVehicles(signal: AbortSignal): Promise<UnifiedVehicle[]>;

  onUpdate(handler: (vehicles: UnifiedVehicle[]) => void): void {
    this.updateHandler = handler;
  }

  async connect(): Promise<void> {
    if (this.running) return;
    this.running = true;
    await this.pollOnce();
    this.scheduleNext();
  }

  async disconnect(): Promise<void> {
    this.running = false;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.inFlight?.abort();
    this.inFlight = null;
  }

  async getVehicles(): Promise<UnifiedVehicle[]> {
    return Array.from(this.vehicles.values());
  }

  async healthCheck(): Promise<AdapterHealth> {
    let status: AdapterHealth['status'];
    if (!this.running) status = 'disabled';
    else if (this.consecutiveFailures === 0 && this.lastSuccessAt) status = 'healthy';
    else if (this.consecutiveFailures < 3) status = 'degraded';
    else status = 'down';

    return {
      id: this.id,
      region: this.region,
      status,
      connected: this.running && this.consecutiveFailures === 0,
      vehicleCount: this.vehicles.size,
      lastMessageAt: this.lastSuccessAt,
      lastError: this.lastError,
      latencyMs: this.lastLatencyMs,
    };
  }

  private scheduleNext(): void {
    if (!this.running) return;
    const backoff =
      this.consecutiveFailures === 0
        ? this.pollIntervalMs
        : Math.min(this.maxBackoffMs, this.pollIntervalMs * 2 ** this.consecutiveFailures);
    this.timer = setTimeout(() => {
      void this.pollOnce().finally(() => this.scheduleNext());
    }, backoff);
    (this.timer as { unref?: () => void }).unref?.();
  }

  private async pollOnce(): Promise<void> {
    const controller = new AbortController();
    this.inFlight = controller;
    const timeout = setTimeout(() => controller.abort(), this.requestTimeoutMs);
    (timeout as { unref?: () => void }).unref?.();
    const started = Date.now();

    try {
      const fetched = await this.fetchVehicles(controller.signal);
      this.lastLatencyMs = Date.now() - started;
      const changed: UnifiedVehicle[] = [];

      for (const vehicle of fetched) {
        if (this.bbox && !isPointInBBox(vehicle.position.lat, vehicle.position.lon, this.bbox)) {
          continue;
        }
        const previous = this.vehicles.get(vehicle.id);
        if (previous) {
          const prevTs = Date.parse(previous.timestamp);
          const nextTs = Date.parse(vehicle.timestamp);
          if (nextTs < prevTs) continue; // out-of-order record
          const samePosition =
            previous.position.lat === vehicle.position.lat &&
            previous.position.lon === vehicle.position.lon;
          if (nextTs === prevTs && samePosition) continue; // duplicate record
        }
        this.vehicles.set(vehicle.id, vehicle);
        changed.push(vehicle);
      }

      this.consecutiveFailures = 0;
      this.lastError = null;
      this.lastSuccessAt = new Date().toISOString();
      if (changed.length > 0) {
        this.updateHandler?.(changed);
      }
    } catch (err) {
      if (!this.running) return;
      this.consecutiveFailures++;
      this.lastError = err instanceof Error ? err.message : String(err);
    } finally {
      clearTimeout(timeout);
      if (this.inFlight === controller) this.inFlight = null;
    }
  }
}

export interface FetchJsonOptions {
  method?: 'GET' | 'POST';
  headers?: Record<string, string>;
  body?: string;
  signal?: AbortSignal;
}

/**
 * Fetch JSON with explicit error reporting (HTTP status and content problems are thrown,
 * never silently swallowed).
 */
export async function fetchJson<T>(url: string, options: FetchJsonOptions = {}): Promise<T> {
  const response = await fetch(url, {
    method: options.method ?? 'GET',
    headers: {
      Accept: 'application/json',
      'Accept-Encoding': 'gzip',
      ...options.headers,
    },
    body: options.body,
    signal: options.signal,
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} ${response.statusText} from ${new URL(url).host}`);
  }
  return (await response.json()) as T;
}

export async function fetchText(url: string, options: FetchJsonOptions = {}): Promise<string> {
  const response = await fetch(url, {
    method: options.method ?? 'GET',
    headers: { 'Accept-Encoding': 'gzip', ...options.headers },
    body: options.body,
    signal: options.signal,
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} ${response.statusText} from ${new URL(url).host}`);
  }
  return response.text();
}

export function toFiniteNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

export function toIsoTimestamp(value: unknown, fallbackIso: string): string {
  if (typeof value === 'number' && Number.isFinite(value)) {
    // Accept epoch seconds or epoch milliseconds
    const ms = value < 1e12 ? value * 1000 : value;
    return new Date(ms).toISOString();
  }
  if (typeof value === 'string' && value.length > 0) {
    const ms = Date.parse(value);
    if (Number.isFinite(ms)) return new Date(ms).toISOString();
  }
  return fallbackIso;
}
