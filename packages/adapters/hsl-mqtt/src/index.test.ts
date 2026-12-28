import { describe, expect, it } from 'vitest';
import { normalizeHslMessage } from './index.js';

describe('hsl-mqtt normalization', () => {
  it('normalizes a valid HSL HFP v2 VP payload', () => {
    const topic = '/hfp/v2/journey/ongoing/vp/bus/0012/01234/1600/1/Lentoasema/10:00/123456/0/60;17/29/44/85';
    const result = normalizeHslMessage(
      topic,
      {
        VP: {
          desi: '600',
          oper: 12,
          veh: 1234,
          tst: '2026-12-28T10:00:05.000Z',
          spd: 12.4,
          hdg: 185,
          lat: 60.2932,
          long: 25.041,
          dl: -45,
        },
      },
      'fi-hsl',
      '2026-12-28T10:00:06.000Z',
    );

    expect(result).not.toBeNull();
    expect(result?.id).toBe('fi-hsl:bus:12-1234');
    expect(result?.route).toBe('600');
    expect(result?.headsign).toBe('Lentoasema');
    expect(result?.asset.liveryId).toBe('helsinki_hsl_trunk');
    expect(result?.delaySeconds).toBe(45);
    expect(result?.position.snapped).toBe(false);
    expect(result?.position.level).toBe('surface');
  });

  it('classifies Helsinki Metro inside the central tunnel as underground', () => {
    const topic = '/hfp/v2/journey/ongoing/vp/metro/0050/00101/M1/1/Kivenlahti/10:00/123456/0/60;17/24/94/0';
    const central = normalizeHslMessage(
      topic,
      { VP: { desi: 'M1', oper: 50, veh: 101, lat: 60.1704, long: 24.9414 } },
      'fi-hsl',
      '2026-12-28T10:00:06.000Z',
    );
    const east = normalizeHslMessage(
      topic,
      { VP: { desi: 'M1', oper: 50, veh: 102, lat: 60.2108, long: 25.0794 } },
      'fi-hsl',
      '2026-12-28T10:00:06.000Z',
    );
    expect(central?.position.level).toBe('underground');
    expect(east?.position.level).toBe('surface');
  });

  it('assigns HSL purple commuter train livery to HSL train messages', () => {
    const topic = '/hfp/v2/journey/ongoing/vp/train/0090/00012/I/1/Lentoasema/10:00/123456/0/60;17/24/94/0';
    const res = normalizeHslMessage(
      topic,
      { VP: { desi: 'I', oper: 90, veh: 12, lat: 60.1719, long: 24.9414 } },
      'fi-hsl',
      '2026-12-28T10:00:06.000Z',
    );
    expect(res?.mode).toBe('train');
    expect(res?.asset.liveryId).toBe('helsinki_hsl_train');
  });

  it('rejects messages with invalid coordinates', () => {
    const topic = '/hfp/v2/journey/ongoing/vp/tram/0040/00001/1004/1/Test/10:00/1/0/60;17/0/0/0';
    expect(normalizeHslMessage(topic, { VP: { veh: 1, lat: 999, long: 24.9 } })).toBeNull();
    expect(normalizeHslMessage(topic, {})).toBeNull();
  });
});
