import { describe, expect, it } from 'vitest';
import type { UnifiedVehicle } from '@interscope/shared-types';
import { PollingTransitAdapter, toFiniteNumber, toIsoTimestamp } from './index.js';

function makeVehicle(id: string, ts: string, lat: number, lon: number): UnifiedVehicle {
  return {
    id,
    region: 'test',
    country: 'FI',
    city: 'Test',
    operator: 'Test',
    mode: 'bus',
    route: '1',
    headsign: null,
    position: { lat, lon, bearing: null, speedMs: null, snapped: false },
    delaySeconds: null,
    asset: { modelType: 'bus_standard', liveryId: 'generic_bus' },
    timestamp: ts,
    lastSeen: ts,
    status: 'live',
    attribution: { source: 'Test', license: 'MIT' },
  };
}

class FakeAdapter extends PollingTransitAdapter {
  queue: UnifiedVehicle[][] = [];
  constructor() {
    super({ id: 'fake', region: 'test', pollIntervalMs: 60_000, bbox: [24, 60, 26, 61] });
  }
  protected async fetchVehicles(): Promise<UnifiedVehicle[]> {
    return this.queue.shift() ?? [];
  }
  async poll(): Promise<void> {
    // Access the private poll through connect/disconnect cycle
    await this.connect();
    await this.disconnect();
  }
}

describe('PollingTransitAdapter', () => {
  it('suppresses duplicates, out-of-order records, and vehicles outside the bbox', async () => {
    const adapter = new FakeAdapter();
    const emitted: UnifiedVehicle[][] = [];
    adapter.onUpdate((batch) => emitted.push(batch));

    adapter.queue.push([
      makeVehicle('a', '2026-12-28T10:00:00.000Z', 60.5, 25),
      makeVehicle('outside', '2026-12-28T10:00:00.000Z', 59, 10),
    ]);
    await adapter.poll();

    adapter.queue.push([
      makeVehicle('a', '2026-12-28T10:00:00.000Z', 60.5, 25), // duplicate
      makeVehicle('a', '2026-12-28T09:59:00.000Z', 60.4, 25), // out-of-order
    ]);
    await adapter.poll();

    adapter.queue.push([makeVehicle('a', '2026-12-28T10:00:05.000Z', 60.51, 25)]);
    await adapter.poll();

    expect(emitted.length).toBe(2);
    expect(emitted[0]!.map((v) => v.id)).toEqual(['a']);
    expect(emitted[1]![0]!.position.lat).toBe(60.51);
    const health = await adapter.healthCheck();
    expect(health.vehicleCount).toBe(1);
    expect(health.lastError).toBeNull();
  });

  it('parses numbers and timestamps defensively', () => {
    expect(toFiniteNumber('36.7')).toBe(36.7);
    expect(toFiniteNumber('')).toBeNull();
    expect(toFiniteNumber('abc')).toBeNull();
    expect(toIsoTimestamp(1798456813, 'x')).toBe('2026-12-28T11:20:13.000Z');
    expect(toIsoTimestamp('2026-12-28T11:20:09.321Z', 'x')).toBe('2026-12-28T11:20:09.321Z');
    expect(toIsoTimestamp(undefined, 'fallback')).toBe('fallback');
  });
});
