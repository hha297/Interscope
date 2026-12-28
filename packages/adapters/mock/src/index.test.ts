import { describe, expect, it } from 'vitest';
import { MockTransitAdapter } from './index.js';

describe('MockTransitAdapter', () => {
  it('produces deterministic initial vehicles and advances smoothly', async () => {
    const a = new MockTransitAdapter({ seed: 42, maxVehicles: 20 });
    const b = new MockTransitAdapter({ seed: 42, maxVehicles: 20 });
    const ts = '2026-12-28T10:00:00.000Z';
    const vA1 = a.step(0, ts);
    const vB1 = b.step(0, ts);

    expect(vA1.length).toBe(20);
    expect(vA1[0]).toEqual(vB1[0]);

    const vA2 = a.step(5, '2026-12-28T10:00:05.000Z');
    expect(vA2[0]!.position.lat !== vA1[0]!.position.lat || vA2[0]!.position.lon !== vA1[0]!.position.lon).toBe(true);
    expect(vA2[0]!.position.bearing).not.toBeNull();
  });

  it('reports healthy status while connected', async () => {
    const adapter = new MockTransitAdapter({ tickIntervalMs: 60_000 });
    await adapter.connect();
    const health = await adapter.healthCheck();
    expect(health.status).toBe('healthy');
    expect(health.connected).toBe(true);
    expect(health.vehicleCount).toBeGreaterThan(0);
    await adapter.disconnect();
  });
});
