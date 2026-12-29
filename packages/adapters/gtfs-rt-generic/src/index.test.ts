import { describe, expect, it, vi } from 'vitest';
import { decodeGtfsRtFeedMessage, GtfsRtGenericAdapter } from './index.js';

function encodeVarint(value: number): number[] {
  const bytes: number[] = [];
  let v = value >>> 0;
  while (v >= 0x80) {
    bytes.push((v & 0x7f) | 0x80);
    v >>>= 7;
  }
  bytes.push(v);
  return bytes;
}

function fieldBytes(fieldNum: number, payload: number[]): number[] {
  return [...encodeVarint((fieldNum << 3) | 2), ...encodeVarint(payload.length), ...payload];
}

function fieldString(fieldNum: number, str: string): number[] {
  return fieldBytes(fieldNum, Array.from(new TextEncoder().encode(str)));
}

function fieldFloat(fieldNum: number, value: number): number[] {
  const buf = new ArrayBuffer(4);
  new DataView(buf).setFloat32(0, value, true);
  return [...encodeVarint((fieldNum << 3) | 5), ...Array.from(new Uint8Array(buf))];
}

function fieldVarint(fieldNum: number, value: number): number[] {
  return [...encodeVarint((fieldNum << 3) | 0), ...encodeVarint(value)];
}

function buildSampleFeed(lat: number, lon: number, routeId: string, vehicleId: string): Uint8Array {
  const header = [...fieldString(1, '2.0'), ...fieldVarint(3, 1_760_000_000)];
  const trip = [...fieldString(1, 'trip-1'), ...fieldString(5, routeId), ...fieldVarint(6, 1)];
  const pos = [...fieldFloat(1, lat), ...fieldFloat(2, lon), ...fieldFloat(3, 90), ...fieldFloat(5, 12.5)];
  const vehDesc = [...fieldString(1, vehicleId)];
  const vp = [...fieldBytes(1, trip), ...fieldBytes(2, pos), ...fieldBytes(8, vehDesc)];
  const entity = [...fieldString(1, 'ent-1'), ...fieldBytes(4, vp)];
  return new Uint8Array([...fieldBytes(1, header), ...fieldBytes(2, entity)]);
}

describe('GtfsRtGenericAdapter', () => {
  it('decodes FeedMessage header and VehiclePosition entities', () => {
    const raw = buildSampleFeed(60.3929, 25.6651, '1', 'BUS-101');
    const decoded = decodeGtfsRtFeedMessage(raw);
    expect(decoded.headerTimestampSeconds).toBe(1_760_000_000);
    expect(decoded.vehicles).toHaveLength(1);
    expect(decoded.vehicles[0]?.routeId).toBe('1');
    expect(decoded.vehicles[0]?.vehicleId).toBe('BUS-101');
    expect(decoded.vehicles[0]?.lat).toBeCloseTo(60.3929, 3);
    expect(decoded.vehicles[0]?.lon).toBeCloseTo(25.6651, 3);
  });

  it('sends x-api-key header and filters vehicles by bbox', async () => {
    const inside = buildSampleFeed(60.3929, 25.6651, '2', 'PORVOO-1');
    const mockFetch = vi.fn().mockResolvedValue(new Response(inside, { status: 200 }));

    const adapter = new GtfsRtGenericAdapter({
      id: 'fintraffic-porvoo',
      region: 'fi-porvoo',
      country: 'FI',
      city: 'Porvoo',
      operator: 'Fintraffic',
      feedUrl: 'https://mobility-api.mobility-database.fintraffic.fi/gtfs-realtime/v2',
      apiKey: 'test-key-123',
      bbox: [25.4, 60.25, 25.9, 60.5],
      attribution: { source: 'Fintraffic Mobility Database', license: 'CC BY 4.0' },
      fetchImpl: mockFetch,
    });

    await adapter.pollOnce();
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const callInit = mockFetch.mock.calls[0]?.[1] as RequestInit;
    expect((callInit.headers as Record<string, string>)['x-api-key']).toBe('test-key-123');
    expect((await adapter.getVehicles())).toHaveLength(1);

    const farAdapter = new GtfsRtGenericAdapter({
      id: 'fintraffic-kemi',
      region: 'fi-kemi',
      country: 'FI',
      city: 'Kemi',
      operator: 'Fintraffic',
      feedUrl: 'https://mobility-api.mobility-database.fintraffic.fi/gtfs-realtime/v2',
      apiKey: 'test-key-123',
      bbox: [24.3, 65.65, 24.8, 65.85],
      attribution: { source: 'Fintraffic Mobility Database', license: 'CC BY 4.0' },
      fetchImpl: mockFetch,
    });

    await farAdapter.pollOnce();
    expect(await farAdapter.getVehicles()).toHaveLength(0);
  });
});
