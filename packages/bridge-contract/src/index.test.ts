import { describe, expect, it } from 'vitest';
import {
  BRIDGE_CONTRACT_VERSION,
  parseRNToWebMessage,
  parseWebToRNMessage,
  serializeBridgeMessage,
} from './index.js';

describe('bridge-contract', () => {
  it('parses valid RN -> Web commands', () => {
    const serialized = serializeBridgeMessage({
      version: BRIDGE_CONTRACT_VERSION,
      type: 'MAP_SET_FILTERS',
      payload: { modes: ['bus', 'tram'] },
    });
    const parsed = parseRNToWebMessage(serialized);
    expect(parsed).toEqual({
      version: 1,
      type: 'MAP_SET_FILTERS',
      payload: { modes: ['bus', 'tram'] },
    });
  });

  it('rejects malformed RN -> Web messages', () => {
    expect(parseRNToWebMessage('{bad json')).toBeNull();
    expect(parseRNToWebMessage({ type: 'UNKNOWN_EVENT' })).toBeNull();
    expect(
      parseRNToWebMessage({
        version: 1,
        type: 'MAP_SET_REGION',
        payload: { lat: 999, lon: 24.9, zoom: 13 },
      }),
    ).toBeNull();
  });

  it('parses valid Web -> RN events', () => {
    const parsed = parseWebToRNMessage({
      type: 'CAMERA_IDLE',
      payload: {
        bbox: [24.8, 60.1, 25.2, 60.4],
        zoom: 13.5,
      },
    });
    expect(parsed?.type).toBe('CAMERA_IDLE');
    expect(parsed?.version).toBe(1);
  });

  it('validates MAP_SET_THEME for light, dark, and satellite', () => {
    for (const theme of ['light', 'dark', 'satellite'] as const) {
      const parsed = parseRNToWebMessage({
        version: BRIDGE_CONTRACT_VERSION,
        type: 'MAP_SET_THEME',
        payload: { theme },
      });
      expect(parsed).toEqual({
        version: 1,
        type: 'MAP_SET_THEME',
        payload: { theme },
      });
    }
    expect(
      parseRNToWebMessage({
        version: BRIDGE_CONTRACT_VERSION,
        type: 'MAP_SET_THEME',
        payload: { theme: 'hybrid' },
      }),
    ).toBeNull();
  });
});
