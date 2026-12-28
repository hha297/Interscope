import { describe, expect, it } from 'vitest';
import { normalizeEnturVehicle } from './index.js';

describe('Entur normalization', () => {
  it('normalizes a bus from the GraphQL payload shape', () => {
    const v = normalizeEnturVehicle(
      {
        vehicleId: '3610200371',
        codespace: { codespaceId: 'SKY' },
        mode: 'BUS',
        lastUpdated: '2026-12-28T11:20:33Z',
        bearing: 250.46,
        speed: null,
        delay: 213,
        line: { publicCode: '3' },
        destinationName: 'Bergen busstasjon',
        location: { latitude: 60.39, longitude: 5.33 },
      },
      'no-bergen',
      'Bergen',
      '2026-12-28T11:20:40.000Z',
    );
    expect(v?.id).toBe('no-bergen:bus:SKY-3610200371');
    expect(v?.route).toBe('3');
    expect(v?.delaySeconds).toBe(213);
    expect(v?.attribution.license).toBe('NLOD');
    expect(v?.timestamp).toBe('2026-12-28T11:20:33.000Z');
  });

  it('maps rail and water modes and drops unsupported modes', () => {
    const base = {
      vehicleId: '1',
      lastUpdated: '2026-12-28T11:20:33Z',
      location: { latitude: 60.39, longitude: 5.33 },
    };
    expect(normalizeEnturVehicle({ ...base, mode: 'RAIL' }, 'r', 'c', '2026-12-28T11:20:40.000Z')?.mode).toBe('train');
    expect(normalizeEnturVehicle({ ...base, mode: 'WATER' }, 'r', 'c', '2026-12-28T11:20:40.000Z')?.mode).toBe('ferry');
    expect(normalizeEnturVehicle({ ...base, mode: 'AIR' }, 'r', 'c', '2026-12-28T11:20:40.000Z')).toBeNull();
  });
});
