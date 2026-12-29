import { describe, expect, it } from 'vitest';
import {
  BASEMAP_MODES,
  BRIDGE_CONTRACT_VERSION,
  normalizeBasemapMode,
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

  it('validates MAP_SET_THEME (6 basemaps + legacy) and MAP_SET_BASEMAP', () => {
    for (const theme of ['light', 'dark', 'satellite', 'street', ...BASEMAP_MODES] as const) {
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
    for (const basemap of BASEMAP_MODES) {
      const parsed = parseRNToWebMessage({
        version: BRIDGE_CONTRACT_VERSION,
        type: 'MAP_SET_BASEMAP',
        payload: { basemap },
      });
      expect(parsed).toEqual({
        version: 1,
        type: 'MAP_SET_BASEMAP',
        payload: { basemap },
      });
    }
    expect(normalizeBasemapMode('light')).toBe('open-bright');
    expect(normalizeBasemapMode('street')).toBe('open-bright');
    expect(normalizeBasemapMode('dark')).toBe('open-dark');
    expect(normalizeBasemapMode('satellite')).toBe('google-satellite');
    expect(normalizeBasemapMode('mapbox-globe')).toBe('osm-standard');
    expect(normalizeBasemapMode('mapbox-markers')).toBe('osm-standard');
    expect(normalizeBasemapMode('google-default')).toBe('osm-standard');
    expect(normalizeBasemapMode('osm-standard')).toBe('osm-standard');

    expect(
      parseRNToWebMessage({
        version: BRIDGE_CONTRACT_VERSION,
        type: 'MAP_SET_THEME',
        payload: { theme: 'hybrid' },
      }),
    ).toBeNull();
  });

  it('validates MAP_SET_OPTIONS, MAP_SET_PAUSED, and MAP_SET_QUALITY', () => {
    expect(
      parseRNToWebMessage({
        type: 'MAP_SET_OPTIONS',
        payload: { show3DModels: true, pitch: 52, vehicleRenderMode: 'auto' },
      })?.type,
    ).toBe('MAP_SET_OPTIONS');

    expect(
      parseRNToWebMessage({
        type: 'MAP_SET_PAUSED',
        payload: { paused: true },
      }),
    ).toEqual({ version: 1, type: 'MAP_SET_PAUSED', payload: { paused: true } });

    expect(
      parseRNToWebMessage({
        type: 'MAP_SET_QUALITY',
        payload: { quality: 'battery_saver' },
      })?.type,
    ).toBe('MAP_SET_QUALITY');

    expect(
      parseRNToWebMessage({
        type: 'MAP_SET_OPTIONS',
        payload: { pitch: 120 },
      }),
    ).toBeNull();
  });

  it('validates MAP_FOLLOW_VEHICLE mode and followSatelliteUnderlay options', () => {
    expect(
      parseRNToWebMessage({
        type: 'MAP_FOLLOW_VEHICLE',
        payload: { vehicleId: 'fi-hsl:tram:3', mode: 'pov' },
      }),
    ).toEqual({
      version: 1,
      type: 'MAP_FOLLOW_VEHICLE',
      payload: { vehicleId: 'fi-hsl:tram:3', mode: 'pov' },
    });

    // Legacy payload without optional mode still parses cleanly
    expect(
      parseRNToWebMessage({
        type: 'MAP_FOLLOW_VEHICLE',
        payload: { vehicleId: null },
      }),
    ).toEqual({
      version: 1,
      type: 'MAP_FOLLOW_VEHICLE',
      payload: { vehicleId: null },
    });

    expect(
      parseRNToWebMessage({
        type: 'MAP_SET_OPTIONS',
        payload: { followSatelliteUnderlay: true },
      }),
    ).toEqual({
      version: 1,
      type: 'MAP_SET_OPTIONS',
      payload: { followSatelliteUnderlay: true },
    });
  });
});
