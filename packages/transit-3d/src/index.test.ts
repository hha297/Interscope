import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import type { UnifiedVehicle, VehicleModelType } from '@interscope/shared-types';
import {
  advanceInterpolation,
  applyVehicleUpdate,
  createInterpolatedState,
  sampleInterpolatedPose,
} from './interpolation.js';
import { resolveLivery } from './livery.js';
import {
  DEFAULT_ORTHOPHOTO_OVERLAYS,
  SATELLITE_LAYER_ID,
  SATELLITE_PAINT_DEFAULTS,
  SATELLITE_SOURCE_ID,
  isDarkChromeStyle,
  orthophotoLayerId,
  resolveMapStyle,
  resolveSatelliteTileUrl,
} from './mapStyles.js';
import {
  buildHeadingIconId,
  buildIllustrationImageId,
  buildMarkerBadgeSpec,
  formatVehicleMarkerLabel,
} from './markers.js';
import { VehicleModelFactory } from './models.js';

const SAMPLE_VEHICLE: UnifiedVehicle = {
  id: 'fi-hsl:tram:4-1',
  region: 'fi-hsl',
  country: 'FI',
  city: 'Helsinki',
  operator: 'HSL',
  mode: 'tram',
  route: '4',
  headsign: 'Munkkiniemi',
  position: { lat: 60.17, lon: 24.94, bearing: 350, speedMs: 8, snapped: true },
  delaySeconds: 0,
  asset: { modelType: 'tram_module', liveryId: 'helsinki_hsl_tram' },
  timestamp: '2026-12-28T10:00:00.000Z',
  lastSeen: '2026-12-28T10:00:00.000Z',
  status: 'live',
  attribution: { source: 'Mock', license: 'MIT' },
};

describe('transit-3d core utilities', () => {
  it('interpolates position and bearing across 360/0 wraparound smoothly', () => {
    const state = createInterpolatedState(SAMPLE_VEHICLE, 0);
    state.targetLat = 60.18;
    state.targetBearing = 10;
    advanceInterpolation(state, 0.2, 6);

    expect(state.currentLat).toBeGreaterThan(60.17);
    expect(state.currentLat).toBeLessThan(60.18);
    expect(state.currentBearing > 350 || state.currentBearing < 10).toBe(true);
  });

  it('resolves known Helsinki liveries (including HSL purple commuter train) and falls back gracefully', () => {
    expect(resolveLivery('helsinki_hsl_trunk').primary).toBe('#FF6319');
    expect(resolveLivery('helsinki_hsl_train').primary).toBe('#8C4799');
    expect(resolveLivery('finland_vr_train').primary).toBe('#00873E');
    expect(resolveLivery('unknown_livery', 'tram').id).toBe('helsinki_hsl_tram');
    expect(resolveLivery('unknown_livery').id).toBe('generic_default');
  });

  it('formats transit vehicle marker labels clearly for all modes', () => {
    expect(formatVehicleMarkerLabel('bus', '600', 'full')).toBe('Bus 600');
    expect(formatVehicleMarkerLabel('tram', '7', 'full')).toBe('Tram 7');
    expect(formatVehicleMarkerLabel('train', 'IC24', 'full')).toBe('IC24');
    expect(formatVehicleMarkerLabel('train', 'P', 'full')).toBe('Train P');
    expect(formatVehicleMarkerLabel('metro', 'M1', 'full')).toBe('Metro M1');
    expect(formatVehicleMarkerLabel('ferry', 'F1', 'full')).toBe('Ferry F1');
    expect(formatVehicleMarkerLabel('bus', '600', 'compact')).toBe('600');
    expect(formatVehicleMarkerLabel('tram', null, 'full')).toBe('Tram');
  });

  it('produces distinct badge specs for selected, delayed, and stale states', () => {
    const normal = buildMarkerBadgeSpec(SAMPLE_VEHICLE, false, 'light', 'full');
    const selected = buildMarkerBadgeSpec(SAMPLE_VEHICLE, true, 'light', 'full');
    const stale = buildMarkerBadgeSpec(
      { ...SAMPLE_VEHICLE, status: 'stale' },
      false,
      'light',
      'full',
    );
    expect(normal.imageId).not.toBe(selected.imageId);
    expect(selected.selected).toBe(true);
    expect(stale.stale).toBe(true);
    expect(stale.accentColor).toBe('#696969');

    const underground = buildMarkerBadgeSpec(
      { ...SAMPLE_VEHICLE, position: { ...SAMPLE_VEHICLE.position, level: 'underground' } },
      false,
      'light',
      'full',
    );
    expect(underground.underground).toBe(true);
    expect(underground.imageId).not.toBe(normal.imageId);
  });

  it('interpolates smoothly along the buffered snapshot timeline without jumping', () => {
    let state = createInterpolatedState(SAMPLE_VEHICLE, 0);
    state = applyVehicleUpdate(
      state,
      { ...SAMPLE_VEHICLE, position: { ...SAMPLE_VEHICLE.position, lat: 60.172, lon: 24.94 } },
      2000,
    );
    state = applyVehicleUpdate(
      state,
      { ...SAMPLE_VEHICLE, position: { ...SAMPLE_VEHICLE.position, lat: 60.174, lon: 24.94 } },
      4000,
    );
    // Render time sits behind live time (nowMs - renderDelayMs) -> smoothly between sample 0 and 1
    sampleInterpolatedPose(state, 4000, 0.05);
    expect(state.currentLat).toBeGreaterThan(60.17);
    expect(state.currentLat).toBeLessThan(60.174);
  });

  it('builds every supported 3D vehicle model type with frustumCulled=false and disposes cleanly', () => {
    const factory = new VehicleModelFactory();
    const types: VehicleModelType[] = [
      'bus_standard',
      'bus_articulated',
      'bus_double_decker',
      'tram_module',
      'metro_car',
      'train_car',
      'ferry',
    ];
    for (const modelType of types) {
      const group = factory.buildVehicleGroup(modelType, resolveLivery('helsinki_hsl_bus'));
      expect(group.children.length).toBeGreaterThanOrEqual(4);
      expect(group.frustumCulled).toBe(false);
      for (const child of group.children) {
        expect(child.frustumCulled).toBe(false);
      }
    }
    const ring = factory.buildSelectionRing();
    expect(ring.group.children.length).toBe(2);
    expect(ring.outerMaterial).toBeDefined();
    factory.dispose();
  });

  it('maps local meter-space (+X East, +Y Up, -Z North) accurately into MapLibre Mercator space with CCW winding', () => {
    const ox = 0.56928;
    const oy = 0.28962;
    const oz = 0;
    const s = 5e-8;
    const rotX = new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(1, 0, 0), Math.PI / 2);
    const sceneToMercator = new THREE.Matrix4()
      .makeTranslation(ox, oy, oz)
      .scale(new THREE.Vector3(s, -s, s))
      .multiply(rotX);

    // Local +X (1m East) -> Mercator +X
    const east = new THREE.Vector3(1, 0, 0).applyMatrix4(sceneToMercator);
    expect(east.x).toBeCloseTo(ox + s, 12);
    expect(east.y).toBeCloseTo(oy, 12);
    expect(east.z).toBeCloseTo(oz, 12);

    // Local +Y (1m Up) -> Mercator +Z
    const up = new THREE.Vector3(0, 1, 0).applyMatrix4(sceneToMercator);
    expect(up.x).toBeCloseTo(ox, 12);
    expect(up.y).toBeCloseTo(oy, 12);
    expect(up.z).toBeCloseTo(oz + s, 12);

    // Local -Z (1m North, vehicle nose at bearing 0) -> Mercator -Y (North)
    const north = new THREE.Vector3(0, 0, -1).applyMatrix4(sceneToMercator);
    expect(north.x).toBeCloseTo(ox, 12);
    expect(north.y).toBeCloseTo(oy - s, 12);
    expect(north.z).toBeCloseTo(oz, 12);

    // Bearing 90 deg (East): rotation.y = -PI/2 rotates nose (0,0,-1) to (+1,0,0) East
    const noseEast = new THREE.Vector3(0, 0, -1).applyAxisAngle(
      new THREE.Vector3(0, 1, 0),
      -Math.PI / 2,
    );
    expect(noseEast.x).toBeCloseTo(1, 6);
    expect(noseEast.z).toBeCloseTo(0, 6);

    // Determinant must be negative (mapping right-handed meter space to left-handed Mercator)
    // so front-facing CCW triangles remain CCW in WebGL NDC
    expect(sceneToMercator.determinant()).toBeLessThan(0);
  });

  it('resolves all 3 map styles and dark chrome flags accurately', () => {
    expect(isDarkChromeStyle('street')).toBe(false);
    expect(isDarkChromeStyle('dark')).toBe(true);
    expect(isDarkChromeStyle('satellite')).toBe(true);

    const sat = resolveMapStyle('satellite');
    expect(typeof sat).toBe('object');
    if (typeof sat === 'object') {
      expect(sat.sources[SATELLITE_SOURCE_ID]).toBeDefined();
      expect(sat.layers.some((l) => l.id === SATELLITE_LAYER_ID)).toBe(true);
    }
    expect(SATELLITE_PAINT_DEFAULTS['raster-brightness-max']).toBe(0.85);
    expect(SATELLITE_PAINT_DEFAULTS['raster-saturation']).toBe(-0.15);
    expect(SATELLITE_PAINT_DEFAULTS['raster-fade-duration']).toBe(300);
    expect(resolveSatelliteTileUrl('https://custom.tiles/{z}/{y}/{x}.png')).toBe(
      'https://custom.tiles/{z}/{y}/{x}.png',
    );
    expect(resolveSatelliteTileUrl(undefined, 'pk.test_token')).toContain(
      'api.mapbox.com/v4/mapbox.satellite/{z}/{x}/{y}@2x.jpg90?access_token=pk.test_token',
    );
    expect(DEFAULT_ORTHOPHOTO_OVERLAYS.length).toBeGreaterThanOrEqual(1);
    for (const overlay of DEFAULT_ORTHOPHOTO_OVERLAYS) {
      const [w, s, e, n] = overlay.bounds;
      expect(w).toBeLessThan(e);
      expect(s).toBeLessThan(n);
      expect(overlay.minzoom).toBeLessThan(overlay.maxzoom);
      expect(overlay.tiles.length).toBeGreaterThan(0);
      expect(overlay.attribution.length).toBeGreaterThan(0);
      expect(orthophotoLayerId(overlay.id)).toBe(`${overlay.id}-layer`);
    }
    expect(typeof resolveMapStyle('street')).toBe('string');
    expect(typeof resolveMapStyle('dark')).toBe('string');
  });

  it('localizes vehicle marker prefixes and updates contact shadow opacity cleanly', () => {
    expect(formatVehicleMarkerLabel('bus', '502', 'full', { bus: 'Bussi' })).toBe('Bussi 502');
    expect(formatVehicleMarkerLabel('tram', '7', 'full', { tram: 'Ratikka' })).toBe('Ratikka 7');
    expect(formatVehicleMarkerLabel('bus', '502', 'full', { bus: 'Buýt' })).toBe('Buýt 502');

    const localized = buildMarkerBadgeSpec(SAMPLE_VEHICLE, false, 'light', 'full', {
      tram: 'Ratikka',
    });
    const english = buildMarkerBadgeSpec(SAMPLE_VEHICLE, false, 'light', 'full');
    expect(localized.imageId).not.toBe(english.imageId);
    expect(localized.label).toBe('Ratikka 4');

    const factory = new VehicleModelFactory();
    const group = factory.buildVehicleGroup('bus_standard', resolveLivery('helsinki_hsl_bus'));
    expect(group.children[0]?.position.y).toBeCloseTo(0.05, 4);
    factory.setShadowOpacity(0.44);
    const shadowMesh = group.children[0] as THREE.Mesh;
    expect((shadowMesh.material as THREE.MeshBasicMaterial).opacity).toBeCloseTo(0.44, 4);
    expect((shadowMesh.material as THREE.MeshBasicMaterial).depthWrite).toBe(false);
    factory.dispose();
  });

  it('builds deterministic ids for heading icons and top-down vehicle illustrations', () => {
    expect(buildHeadingIconId('#007AC9', false, false, false)).not.toBe(
      buildHeadingIconId('#007AC9', true, false, false),
    );
    expect(buildIllustrationImageId('bus_articulated', 'helsinki_hsl_trunk', '#FF6319', false, false)).toContain(
      'bus_articulated',
    );
  });
});
