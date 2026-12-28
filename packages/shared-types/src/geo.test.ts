import { describe, expect, it } from 'vitest';
import {
  classifyVehicleLevel,
  computeBearing,
  evaluateVehicleFreshness,
  isPointInPolygon,
  parseIsoDurationSeconds,
  haversineDistanceMeters,
  isPointInBBox,
  isValidCoordinate,
  lerpBearing,
  normalizeBearing,
  parseBBoxParam,
  shortestAngleDelta,
} from './geo.js';
import { UnifiedVehicleSchema } from './index.js';

describe('shared-types geo utilities', () => {
  it('normalizes bearings into [0, 360)', () => {
    expect(normalizeBearing(-10)).toBe(350);
    expect(normalizeBearing(370)).toBe(10);
    expect(normalizeBearing(0)).toBe(0);
    expect(normalizeBearing(null)).toBeNull();
  });

  it('computes shortest angle delta and lerps across north wraparound', () => {
    expect(shortestAngleDelta(350, 10)).toBe(20);
    expect(shortestAngleDelta(10, 350)).toBe(-20);
    expect(lerpBearing(350, 10, 0.5)).toBe(0);
  });

  it('validates coordinates and bounding boxes', () => {
    expect(isValidCoordinate(60.1699, 24.9384)).toBe(true);
    expect(isValidCoordinate(95, 24.9384)).toBe(false);
    expect(isPointInBBox(60.17, 24.94, [24.8, 60.1, 25.2, 60.4])).toBe(true);
    expect(isPointInBBox(61.0, 24.94, [24.8, 60.1, 25.2, 60.4])).toBe(false);
    expect(parseBBoxParam('24.8,60.1,25.2,60.4')).toEqual([24.8, 60.1, 25.2, 60.4]);
    expect(parseBBoxParam('25.2,60.1,24.8,60.4')).toBeNull();
  });

  it('computes reasonable distance and bearing in Helsinki', () => {
    const d = haversineDistanceMeters(60.1719, 24.9414, 60.1699, 24.9384);
    expect(d).toBeGreaterThan(250);
    expect(d).toBeLessThan(350);
    const b = computeBearing(60.1699, 24.9384, 60.1799, 24.9384);
    expect(b).toBeCloseTo(0, 1);
  });

  it('evaluates vehicle freshness lifecycle accurately', () => {
    const now = Date.parse('2026-12-28T10:00:00.000Z');
    expect(
      evaluateVehicleFreshness(
        { lastSeen: '2026-12-28T09:59:55.000Z', delaySeconds: 0 },
        now,
        30_000,
        90_000,
      ),
    ).toBe('live');
    expect(
      evaluateVehicleFreshness(
        { lastSeen: '2026-12-28T09:59:55.000Z', delaySeconds: 240 },
        now,
        30_000,
        90_000,
      ),
    ).toBe('delayed');
    expect(
      evaluateVehicleFreshness(
        { lastSeen: '2026-12-28T09:59:15.000Z', delaySeconds: 0 },
        now,
        30_000,
        90_000,
      ),
    ).toBe('stale');
    expect(
      evaluateVehicleFreshness(
        { lastSeen: '2026-12-28T09:58:00.000Z', delaySeconds: 0 },
        now,
        30_000,
        90_000,
      ),
    ).toBe('offline');
  });

  it('uses the source timestamp so republished old positions are not shown as live', () => {
    const now = Date.parse('2026-12-28T10:00:00.000Z');
    expect(
      evaluateVehicleFreshness(
        {
          timestamp: '2026-12-28T09:00:00.000Z',
          lastSeen: '2026-12-28T09:59:59.000Z',
          delaySeconds: 0,
        },
        now,
        30_000,
        90_000,
      ),
    ).toBe('offline');
  });

  it('parses ISO-8601 durations used by SIRI feeds', () => {
    expect(parseIsoDurationSeconds('P0Y0M0DT0H0M35.000S')).toBe(35);
    expect(parseIsoDurationSeconds('-PT88S')).toBe(-88);
    expect(parseIsoDurationSeconds('PT1M5S')).toBe(65);
    expect(parseIsoDurationSeconds('PT0S')).toBe(0);
    expect(parseIsoDurationSeconds('garbage')).toBeNull();
    expect(parseIsoDurationSeconds(undefined)).toBeNull();
  });

  it('classifies underground vehicles only for matching modes inside tunnel zones', () => {
    const zone = {
      id: 'metro',
      name: 'Metro tunnel',
      modes: ['metro' as const],
      polygon: [
        [24.55, 60.1],
        [24.97, 60.1],
        [24.97, 60.21],
        [24.55, 60.21],
      ] as Array<[number, number]>,
    };
    expect(isPointInPolygon(60.17, 24.94, zone.polygon)).toBe(true);
    expect(classifyVehicleLevel('metro', 60.1704, 24.9414, [zone])).toBe('underground');
    expect(classifyVehicleLevel('metro', 60.2108, 25.0794, [zone])).toBe('surface');
    expect(classifyVehicleLevel('tram', 60.1704, 24.9414, [zone])).toBe('surface');
  });

  it('validates UnifiedVehicle schema', () => {
    const parsed = UnifiedVehicleSchema.safeParse({
      id: 'fi-hsl:bus:101',
      region: 'fi-hsl',
      country: 'FI',
      city: 'Helsinki',
      operator: 'HSL',
      mode: 'bus',
      route: '600',
      headsign: 'Lentoasema',
      position: { lat: 60.1719, lon: 24.9414, bearing: 180, speedMs: 10.5, snapped: true },
      delaySeconds: 30,
      asset: { modelType: 'bus_articulated', liveryId: 'helsinki_hsl_trunk' },
      timestamp: '2026-12-28T10:00:00.000Z',
      lastSeen: '2026-12-28T10:00:00.000Z',
      status: 'live',
      attribution: { source: 'HSL / Digitransit', license: 'CC BY 4.0' },
    });
    expect(parsed.success).toBe(true);
  });
});
