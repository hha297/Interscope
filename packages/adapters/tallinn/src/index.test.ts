import { describe, expect, it } from 'vitest';
import { normalizeTallinnRow } from './index.js';

describe('Tallinn GPS normalization', () => {
  it('parses tram and bus rows from the live CSV format', () => {
    const tram = normalizeTallinnRow('3,T6,24813800,59426840,,263,96,Z,79,Suur-Paala', 'ee-tallinn', '2026-12-28T11:20:00.000Z');
    expect(tram?.mode).toBe('tram');
    expect(tram?.route).toBe('T6');
    expect(tram?.position.lat).toBeCloseTo(59.42684, 6);
    expect(tram?.position.lon).toBeCloseTo(24.8138, 6);
    expect(tram?.position.bearing).toBe(263);
    expect(tram?.headsign).toBe('Suur-Paala');

    const bus = normalizeTallinnRow('2,24,24704190,59408500,,26,1003,Z,119,Estonia', 'ee-tallinn', '2026-12-28T11:20:00.000Z');
    expect(bus?.mode).toBe('bus');
    expect(bus?.id).toBe('ee-tallinn:bus:2-1003');
  });

  it('rejects malformed rows', () => {
    expect(normalizeTallinnRow('garbage', 'ee-tallinn', '2026-12-28T11:20:00.000Z')).toBeNull();
    expect(normalizeTallinnRow('9,1,24,59,,0,1', 'ee-tallinn', '2026-12-28T11:20:00.000Z')).toBeNull();
  });
});
