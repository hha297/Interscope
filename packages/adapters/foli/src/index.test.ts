import { describe, expect, it } from 'vitest';
import { normalizeFoliVehicle } from './index.js';

describe('Föli (Turku) normalization', () => {
  it('normalizes a monitored vehicle and keeps SIRI delay semantics (negative = early)', () => {
    const v = normalizeFoliVehicle(
      '20014',
      {
        recordedattime: 1798456829,
        monitored: true,
        lineref: '901',
        publishedlinename: '901',
        destinationname: 'Korppoo',
        longitude: 22.26863,
        latitude: 60.41313,
        delay: '-PT88S',
        delaysecs: -88,
        vehicleref: '20014',
      },
      'fi-turku',
      '2026-12-28T11:20:30.000Z',
    );
    expect(v?.id).toBe('fi-turku:bus:20014');
    expect(v?.route).toBe('901');
    expect(v?.headsign).toBe('Korppoo');
    expect(v?.delaySeconds).toBe(-88);
    expect(v?.timestamp).toBe('2026-12-28T11:20:29.000Z');
    expect(v?.position.bearing).toBeNull();
  });

  it('skips unmonitored vehicles and invalid coordinates', () => {
    expect(
      normalizeFoliVehicle('1', { monitored: false, latitude: 60.4, longitude: 22.2 }, 'fi-turku', '2026-12-28T11:20:30.000Z'),
    ).toBeNull();
    expect(
      normalizeFoliVehicle('1', { monitored: true, latitude: 200, longitude: 22.2 }, 'fi-turku', '2026-12-28T11:20:30.000Z'),
    ).toBeNull();
  });
});
