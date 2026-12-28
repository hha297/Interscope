import { describe, expect, it } from 'vitest';
import { normalizeItsFactoryActivity } from './index.js';

describe('ITS Factory (Tampere) normalization', () => {
  it('normalizes a bus record from the live payload shape', () => {
    const v = normalizeItsFactoryActivity(
      {
        recordedAtTime: '2026-12-28T11:24:21.293Z',
        monitoredVehicleJourney: {
          lineRef: '81',
          vehicleLocation: { longitude: '23.5982857', latitude: '61.5485954' },
          operatorRef: '6990',
          bearing: '35.0',
          delay: 'P0Y0M0DT0H0M35.000S',
          vehicleRef: '6990_350',
          speed: '36.0',
        },
      },
      'fi-tampere',
      '2026-12-28T11:24:22.000Z',
    );
    expect(v?.id).toBe('fi-tampere:bus:6990_350');
    expect(v?.route).toBe('81');
    expect(v?.position.speedMs).toBe(10);
    expect(v?.position.bearing).toBe(35);
    expect(v?.delaySeconds).toBe(35);
    expect(v?.timestamp).toBe('2026-12-28T11:24:21.293Z');
  });

  it('classifies Tampere tramway vehicles as trams', () => {
    const v = normalizeItsFactoryActivity(
      {
        recordedAtTime: '2026-12-28T11:24:21.293Z',
        monitoredVehicleJourney: {
          lineRef: '1',
          vehicleLocation: { longitude: '23.78', latitude: '61.49' },
          operatorRef: '56920',
          vehicleRef: '56920_11',
        },
      },
      'fi-tampere',
      '2026-12-28T11:24:22.000Z',
    );
    expect(v?.mode).toBe('tram');
    expect(v?.asset.modelType).toBe('tram_module');
  });

  it('rejects records without valid coordinates', () => {
    expect(
      normalizeItsFactoryActivity(
        { monitoredVehicleJourney: { vehicleRef: 'x', vehicleLocation: { latitude: 'abc', longitude: '23' } } },
        'fi-tampere',
        '2026-12-28T11:24:22.000Z',
      ),
    ).toBeNull();
  });
});
