import { describe, expect, it } from 'vitest';
import { normalizeTrainLocation } from './index.js';

describe('fintraffic-vr normalization', () => {
  it('normalizes a valid Digitraffic train location without fabricating bearing or delay', () => {
    const result = normalizeTrainLocation(
      {
        trainNumber: 27,
        departureDate: '2026-12-28',
        timestamp: '2026-12-28T10:00:00.000Z',
        location: { type: 'Point', coordinates: [24.9414, 60.1719] },
        speed: 108,
      },
      'fi-hsl',
      '2026-12-28T10:00:01.000Z',
    );

    expect(result).not.toBeNull();
    expect(result?.id).toBe('fi-hsl:train:vr-27');
    expect(result?.position.speedMs).toBe(30);
    expect(result?.position.bearing).toBeNull();
    expect(result?.delaySeconds).toBeNull();
    expect(result?.attribution.license).toBe('CC BY 4.0');
  });

  it('enriches route labels using GraphQL metadata when available', () => {
    const ic = normalizeTrainLocation(
      {
        trainNumber: 24,
        departureDate: '2026-12-28',
        timestamp: '2026-12-28T10:00:00.000Z',
        location: { type: 'Point', coordinates: [24.94, 60.17] },
      },
      'fi-rail',
      '2026-12-28T10:00:01.000Z',
      { trainNumber: 24, trainType: { name: 'IC', trainCategory: { name: 'Long-distance' } } },
    );
    const commuter = normalizeTrainLocation(
      {
        trainNumber: 1664,
        departureDate: '2026-12-28',
        timestamp: '2026-12-28T10:00:00.000Z',
        location: { type: 'Point', coordinates: [24.94, 60.17] },
      },
      'fi-rail',
      '2026-12-28T10:00:01.000Z',
      { trainNumber: 1664, commuterLineid: 'O', trainType: { name: 'HL', trainCategory: { name: 'Commuter' } } },
    );
    expect(ic?.route).toBe('IC24');
    expect(commuter?.route).toBe('O');
  });

  it('rejects invalid coordinates', () => {
    expect(
      normalizeTrainLocation({
        trainNumber: 99,
        departureDate: '2026-12-28',
        timestamp: '2026-12-28T10:00:00.000Z',
        location: { type: 'Point', coordinates: [200, 60] },
      }),
    ).toBeNull();
  });
});
