import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import type { UnifiedVehicle, VehicleModelType } from '@interscope/shared-types';
import { activateClassRegistryForEngine } from './classRegistryShim.js';
import {
  advanceInterpolation,
  applyVehicleUpdate,
  createInterpolatedState,
  sampleInterpolatedPose,
} from './interpolation.js';
import { resolveLivery } from './livery.js';
import {
  DEFAULT_ORTHOPHOTO_OVERLAYS,
  MAPBOX_STANDARD_STYLE_URL,
  MAP_STYLE_OPTIONS,
  MODE_ELEVATION_OFFSET_METERS,
  SATELLITE_LAYER_ID,
  SATELLITE_PAINT_DEFAULTS,
  SATELLITE_SOURCE_ID,
  isDarkChromeStyle,
  normalizeMapStyleId,
  orthophotoLayerId,
  resolveBasemapProvider,
  resolveLightPresetFromTime,
  resolveMapStyle,
  resolveSatelliteTileUrl,
  sanitizeMapboxStyleForMapLibre,
  transformMapboxUrl,
  usesNativeMapboxEngine,
} from './mapStyles.js';
import {
  buildHeadingIconId,
  buildIllustrationImageId,
  buildMarkerBadgeSpec,
  formatVehicleMarkerLabel,
} from './markers.js';
import { VehicleModelFactory } from './models.js';
import {
  applyFollowAtmosphere,
  computeChaseCameraParams,
  computeHorizonScreenRatio,
  getAtmospherePreset,
} from './atmosphere.js';
import { HeroModelManager, resolveHeroModelUrl } from './heroModels.js';
import {
  CorridorTrackManager,
  sampleRouteAheadBearing,
  smoothCorridorPolyline,
  smoothGeoPolyline,
} from './railTrack.js';
import {
  LAYER_CORRIDOR_LANES_ID,
  StreetCorridorStyler,
  isNonTransitPoiLayer,
} from './streetCorridor.js';
import {
  BuildingRealismManager,
  CUSTOM_BUILDING_3D_LAYER_ID,
  buildBuildingColorExpression,
  renderFacadePatternImage,
} from './buildings3d.js';
import {
  City3DTilesManager,
  extractGlbFromB3dm,
  findMatchingCity3DTileset,
  resolveCity3DTilesets,
} from './city3dTiles.js';
import {
  resolveBatterySaverProfile,
  resolveVehiclePhysicalProfile,
  sampleConsistSegmentPoses,
} from './consist.js';
import { ConsistInstancedManager } from './consistInstancer.js';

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

  it('resolves all 6 mutually exclusive basemap modes, legacy aliases, and Mapbox URL transforms', () => {
    expect(MAP_STYLE_OPTIONS).toHaveLength(6);
    expect(normalizeMapStyleId('street')).toBe('open-bright');
    expect(normalizeMapStyleId('light')).toBe('open-bright');
    expect(normalizeMapStyleId('dark')).toBe('open-dark');
    expect(normalizeMapStyleId('satellite')).toBe('google-satellite');

    expect(isDarkChromeStyle('open-bright')).toBe(false);
    expect(isDarkChromeStyle('open-dark')).toBe(true);
    expect(isDarkChromeStyle('mapbox-3d')).toBe(false);
    expect(isDarkChromeStyle('osm-standard')).toBe(false);
    expect(isDarkChromeStyle('mapbox-2d-overlay')).toBe(false);
    expect(isDarkChromeStyle('google-satellite')).toBe(true);

    expect(resolveBasemapProvider('open-bright')).toBe('openfreemap');
    expect(resolveBasemapProvider('open-dark')).toBe('openfreemap');
    expect(resolveBasemapProvider('mapbox-3d')).toBe('mapbox');
    expect(resolveBasemapProvider('mapbox-2d-overlay')).toBe('mapbox');
    expect(resolveBasemapProvider('osm-standard')).toBe('osm');
    expect(resolveBasemapProvider('google-satellite')).toBe('google-3d-tiles');
    expect(resolveBasemapProvider('satellite')).toBe('google-3d-tiles');
    expect(usesNativeMapboxEngine('mapbox-3d')).toBe(true);
    expect(usesNativeMapboxEngine('osm-standard')).toBe(false);
    expect(usesNativeMapboxEngine('mapbox-2d-overlay')).toBe(true);
    expect(usesNativeMapboxEngine('open-bright')).toBe(false);
    expect(usesNativeMapboxEngine('google-satellite')).toBe(false);
    expect(MAPBOX_STANDARD_STYLE_URL).toBe('mapbox://styles/mapbox/standard');
    expect(MODE_ELEVATION_OFFSET_METERS.bus).toBeGreaterThan(0);
    expect(MODE_ELEVATION_OFFSET_METERS.tram).toBeGreaterThan(0);

    // Time-based auto lightPreset boundary tests (local clock)
    const at = (h: number, m: number) => new Date(2026, 5, 15, h, m, 0);
    expect(resolveLightPresetFromTime(at(2, 59))).toBe('night');
    expect(resolveLightPresetFromTime(at(3, 0))).toBe('dawn');
    expect(resolveLightPresetFromTime(at(8, 59))).toBe('dawn');
    expect(resolveLightPresetFromTime(at(9, 0))).toBe('day');
    expect(resolveLightPresetFromTime(at(14, 59))).toBe('day');
    expect(resolveLightPresetFromTime(at(15, 0))).toBe('dusk');
    expect(resolveLightPresetFromTime(at(20, 59))).toBe('dusk');
    expect(resolveLightPresetFromTime(at(21, 0))).toBe('night');
    expect(resolveLightPresetFromTime(at(0, 0))).toBe('night');

    // Mapbox styles resolve to HTTPS URL with token, or blank non-mixing backdrop without token
    expect(typeof resolveMapStyle('mapbox-3d', undefined, undefined, undefined, 'pk.test123')).toBe(
      'string',
    );
    expect(typeof resolveMapStyle('mapbox-3d')).toBe('object');
    expect(transformMapboxUrl('mapbox://mapbox.mapbox-streets-v8', 'pk.test123')).toContain(
      'https://api.mapbox.com/v4/mapbox.mapbox-streets-v8.json?secure&access_token=pk.test123',
    );
    expect(
      transformMapboxUrl('mapbox://fonts/mapbox/DIN Pro/0-255.pbf', 'pk.test123'),
    ).toContain('https://api.mapbox.com/fonts/v1/mapbox/DIN Pro/0-255.pbf?access_token=pk.test123');

    // Sanitizer strips Mapbox-only projection.name, fog, slot, and emissive-strength keys
    const sanitized = sanitizeMapboxStyleForMapLibre(
      {
        version: 8,
        projection: { name: 'mercator' },
        fog: { color: '#fff' },
        sprite: 'mapbox://sprites/mapbox/streets-v12/abc123',
        glyphs: 'mapbox://fonts/mapbox/{fontstack}/{range}.pbf',
        sources: {
          composite: { type: 'vector', url: 'mapbox://mapbox.mapbox-streets-v8' },
        },
        layers: [
          {
            id: 'road',
            type: 'line',
            slot: 'middle',
            paint: { 'line-color': '#fff', 'line-emissive-strength': 1 },
            layout: { 'line-cap': 'round', 'symbol-z-elevate': true },
          },
        ],
      },
      'pk.test123',
    ) as unknown as Record<string, unknown>;
    expect(sanitized.projection).toBeUndefined();
    expect(sanitized.fog).toBeUndefined();
    expect(
      transformMapboxUrl('mapbox://sprites/mapbox/streets-v12/abc123@2x.png', 'pk.test123'),
    ).toBe('https://api.mapbox.com/styles/v1/mapbox/streets-v12/sprite@2x.png?access_token=pk.test123');
    const roadLayer = (sanitized.layers as Array<Record<string, unknown>>)[0]!;
    expect(roadLayer.slot).toBeUndefined();
    expect((roadLayer.paint as Record<string, unknown>)['line-emissive-strength']).toBeUndefined();
    expect((roadLayer.layout as Record<string, unknown>)['symbol-z-elevate']).toBeUndefined();

    const sat = resolveMapStyle('google-satellite');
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

  it('computes speed-reactive chase camera parameters and Follow atmosphere presets', () => {
    const stopped = computeChaseCameraParams('follow', 0);
    const fast = computeChaseCameraParams('follow', 20);
    expect(fast.lookAheadMeters).toBeGreaterThan(stopped.lookAheadMeters);
    expect(fast.targetZoom).toBeLessThan(stopped.targetZoom);
    expect(stopped.targetPitch).toBeGreaterThanOrEqual(65);
    expect(stopped.targetPitch).toBeLessThanOrEqual(72);

    const chase3d = computeChaseCameraParams('follow3d', 8);
    const pov = computeChaseCameraParams('pov', 8);
    expect(chase3d.targetPitch).toBeGreaterThanOrEqual(65);
    expect(chase3d.targetPitch).toBeLessThanOrEqual(72);
    expect(pov.targetPitch).toBeGreaterThanOrEqual(78);
    expect(pov.targetPitch).toBeLessThanOrEqual(84);
    expect(pov.targetFov).toBeGreaterThanOrEqual(58);
    expect(pov.targetFov).toBeLessThanOrEqual(65);
    expect(pov.targetZoom).toBeGreaterThan(chase3d.targetZoom);
    expect(computeHorizonScreenRatio(72, 50)).toBeGreaterThan(0);
    expect(computeHorizonScreenRatio(72, 50)).toBeLessThanOrEqual(0.45);

    const streetAtmo = getAtmospherePreset('street');
    const darkAtmo = getAtmospherePreset('dark');
    expect(darkAtmo.emissiveBoost).toBeGreaterThan(streetAtmo.emissiveBoost);

    const scene = new THREE.Scene();
    applyFollowAtmosphere(null, scene, 'street', true);
    expect(scene.fog).toBeInstanceOf(THREE.FogExp2);
    applyFollowAtmosphere(null, scene, 'street', false);
    expect(scene.fog).toBeNull();
  });

  it('resolves hero model URLs with livery-over-mode priority and falls back cleanly', () => {
    const map = {
      tram: '/models/hero-tram.glb',
      helsinki_hsl_tram: '/models/hero-hsl-tram.glb',
    };
    expect(resolveHeroModelUrl(map, 'helsinki_hsl_tram', 'tram')).toBe('/models/hero-hsl-tram.glb');
    expect(resolveHeroModelUrl(map, 'other_tram', 'tram')).toBe('/models/hero-tram.glb');
    expect(resolveHeroModelUrl(map, 'helsinki_hsl_bus', 'bus')).toBeNull();

    const scene = new THREE.Scene();
    const mgr = new HeroModelManager(scene, undefined);
    expect(mgr.isHeroActiveFor('v1')).toBe(false);
    mgr.ensureForVehicle('v1', 'tram', resolveLivery('helsinki_hsl_tram'), '3', 'Meilahti', 1.0);
    expect(mgr.isHeroActiveFor('v1')).toBe(false); // No URL configured -> safe low-poly fallback
    mgr.release();
    mgr.dispose();
  });

  it('smooths sharp 90-degree corridor turns without overshooting and samples route-ahead bearing', () => {
    const sharp = [
      { x: 0, z: 0 },
      { x: 0, z: -40 },
      { x: 40, z: -40 },
    ];
    const smoothed = smoothCorridorPolyline(sharp, 12);
    expect(smoothed.length).toBeGreaterThan(4);
    for (const p of smoothed) {
      expect(Number.isFinite(p.x)).toBe(true);
      expect(Number.isFinite(p.z)).toBe(true);
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.x).toBeLessThanOrEqual(40);
      expect(p.z).toBeLessThanOrEqual(0);
      expect(p.z).toBeGreaterThanOrEqual(-40);
    }

    const geoSmoothed = smoothGeoPolyline(
      [
        [24.94, 60.168],
        [24.94, 60.17],
        [24.942, 60.17],
      ],
      10,
    );
    expect(geoSmoothed.length).toBeGreaterThan(4);

    // Approaching corner heading North (0 deg): ahead bearing curves East (> 10 deg)
    const ahead = sampleRouteAheadBearing(smoothed, 0, -24, 0, 20);
    expect(ahead).not.toBeNull();
    expect(ahead!).toBeGreaterThan(10);
    expect(ahead!).toBeLessThan(90);

    // Far off-route (> 24m) or opposite heading returns null
    expect(sampleRouteAheadBearing(smoothed, 100, 100, 0, 20)).toBeNull();
    expect(sampleRouteAheadBearing(smoothed, 0, -24, 180, 20)).toBeNull();
  });

  it('builds 3D dual-rail tram tracks and bus corridor strips with frustumCulled=false', () => {
    const scene = new THREE.Scene();
    const mgr = new CorridorTrackManager(scene);
    const pts = [
      { x: 0, z: 0 },
      { x: 0, z: -30 },
      { x: 20, z: -50 },
    ];

    mgr.updateRoute(pts, 'tram', '#00985F', false);
    expect(mgr.hasTrack()).toBe(true);
    mgr.setVisible(true);
    const trackGroup = scene.children[0] as THREE.Group;
    expect(trackGroup.visible).toBe(true);
    expect(trackGroup.frustumCulled).toBe(false);
    // Track bed + left steel rail + right steel rail + subtle center accent
    expect(trackGroup.children.length).toBe(4);
    for (const child of trackGroup.children) {
      expect(child.frustumCulled).toBe(false);
    }

    mgr.updateRoute(pts, 'bus', '#007AC9', true);
    expect(trackGroup.children.length).toBe(2);

    mgr.setVisible(false);
    expect(trackGroup.visible).toBe(false);
    mgr.dispose();
    expect(scene.children.length).toBe(0);
  });

  it('declutters non-transit POIs, applies street asphalt palette, and restores 100% on exit', () => {
    expect(isNonTransitPoiLayer({ id: 'poi_r1', type: 'symbol', 'source-layer': 'poi' })).toBe(true);
    expect(isNonTransitPoiLayer({ id: 'poi_r7', type: 'symbol', 'source-layer': 'poi' })).toBe(true);
    expect(isNonTransitPoiLayer({ id: 'poi_r20', type: 'symbol', 'source-layer': 'poi' })).toBe(true);
    expect(isNonTransitPoiLayer({ id: 'road_one_way_arrow', type: 'symbol', 'source-layer': 'transportation' })).toBe(true);
    expect(isNonTransitPoiLayer({ id: 'place_city', type: 'symbol', 'source-layer': 'place' })).toBe(true);

    expect(isNonTransitPoiLayer({ id: 'poi_transit', type: 'symbol', 'source-layer': 'poi' })).toBe(false);
    expect(isNonTransitPoiLayer({ id: 'highway-name-minor', type: 'symbol', 'source-layer': 'transportation_name' })).toBe(false);
    expect(isNonTransitPoiLayer({ id: 'highway-name-major', type: 'symbol', 'source-layer': 'transportation_name' })).toBe(false);
    expect(isNonTransitPoiLayer({ id: 'interscope-markers-full', type: 'symbol' })).toBe(false);

    const layers: Array<{
      id: string;
      type: string;
      source?: string;
      'source-layer'?: string;
      layout: Record<string, unknown>;
      paint: Record<string, unknown>;
    }> = [
      { id: 'background', type: 'background', layout: {}, paint: { 'background-color': '#f8f4f0' } },
      { id: 'road_minor', type: 'line', source: 'openmaptiles', 'source-layer': 'transportation', layout: {}, paint: { 'line-color': '#fff' } },
      { id: 'road_trunk_primary', type: 'line', source: 'openmaptiles', 'source-layer': 'transportation', layout: {}, paint: { 'line-color': '#fea' } },
      { id: 'poi_r1', type: 'symbol', source: 'openmaptiles', 'source-layer': 'poi', layout: { visibility: 'visible' }, paint: {} },
      { id: 'poi_transit', type: 'symbol', source: 'openmaptiles', 'source-layer': 'poi', layout: { visibility: 'visible' }, paint: {} },
      { id: 'highway-name-major', type: 'symbol', source: 'openmaptiles', 'source-layer': 'transportation_name', layout: { visibility: 'visible' }, paint: { 'text-color': '#666', 'text-halo-color': '#fff', 'text-halo-width': 1 } },
      { id: 'interscope-markers-full', type: 'symbol', layout: { visibility: 'visible' }, paint: {} },
    ];

    const mockMap = {
      getStyle: () => ({ layers }),
      getLayer: (id: string) => layers.find((l) => l.id === id),
      addLayer: (spec: { id: string; type: string; source?: string; 'source-layer'?: string; layout?: Record<string, unknown>; paint?: Record<string, unknown> }) => {
        layers.push({
          id: spec.id,
          type: spec.type,
          source: spec.source,
          'source-layer': spec['source-layer'],
          layout: spec.layout ?? {},
          paint: spec.paint ?? {},
        });
      },
      getLayoutProperty: (id: string, prop: string) => layers.find((l) => l.id === id)?.layout[prop],
      setLayoutProperty: (id: string, prop: string, val: unknown) => {
        const l = layers.find((x) => x.id === id);
        if (l) l.layout[prop] = val;
      },
      getPaintProperty: (id: string, prop: string) => layers.find((l) => l.id === id)?.paint[prop],
      setPaintProperty: (id: string, prop: string, val: unknown) => {
        const l = layers.find((x) => x.id === id);
        if (l) l.paint[prop] = val;
      },
    } as unknown as Parameters<StreetCorridorStyler['setDeclutter']>[0];

    const styler = new StreetCorridorStyler();
    styler.setDeclutter(mockMap, true);
    styler.setAsphaltPalette(mockMap, true, false);

    expect(layers.find((l) => l.id === 'poi_r1')?.layout.visibility).toBe('none');
    expect(layers.find((l) => l.id === 'poi_transit')?.layout.visibility).toBe('visible');
    expect(layers.find((l) => l.id === 'road_minor')?.paint['line-color']).toBe('#343940');
    expect(layers.find((l) => l.id === 'road_trunk_primary')?.paint['line-color']).toBe('#2E333A');
    expect(layers.find((l) => l.id === LAYER_CORRIDOR_LANES_ID)?.layout.visibility).toBe('visible');

    // Exit restores 100% of original state
    styler.setAsphaltPalette(mockMap, false, false);
    styler.setDeclutter(mockMap, false);

    expect(layers.find((l) => l.id === 'poi_r1')?.layout.visibility).toBe('visible');
    expect(layers.find((l) => l.id === 'road_minor')?.paint['line-color']).toBe('#fff');
    expect(layers.find((l) => l.id === 'road_trunk_primary')?.paint['line-color']).toBe('#fea');
    expect(layers.find((l) => l.id === 'background')?.paint['background-color']).toBe('#f8f4f0');
    expect(layers.find((l) => l.id === LAYER_CORRIDOR_LANES_ID)?.layout.visibility).toBe('none');
  });

  it('frames windshield POV per mode with natural pitch/FOV and hides ground ring bloat', () => {
    const bus = computeChaseCameraParams('pov', 8, 12, 'bus');
    const tram = computeChaseCameraParams('pov', 8, 28, 'tram');
    const train = computeChaseCameraParams('pov', 8, 40, 'train');
    expect(bus.targetPitch).toBeGreaterThanOrEqual(78);
    expect(bus.targetPitch).toBeLessThanOrEqual(84);
    expect(tram.lookAheadMeters).toBeGreaterThan(bus.lookAheadMeters);
    expect(train.lookAheadMeters).toBeGreaterThan(tram.lookAheadMeters);
    expect(tram.targetFov).toBeGreaterThanOrEqual(58);
    expect(tram.targetFov).toBeLessThanOrEqual(65);
  });

  it('generates procedural facade patterns and upgrades 3D buildings globally with safe height fallbacks', () => {
    for (const theme of ['light', 'dark', 'satellite'] as const) {
      const img = renderFacadePatternImage(theme, 'mid');
      expect(img.width).toBe(64);
      expect(img.height).toBe(64);
      expect(img.data.length).toBe(64 * 64 * 4);
      expect(img.data[3]).toBe(255);
    }

    const images = new Set<string>();
    const layers: Array<{
      id: string;
      type: string;
      source?: string;
      'source-layer'?: string;
      filter?: unknown;
      layout: Record<string, unknown>;
      paint: Record<string, unknown>;
    }> = [
      { id: 'building', type: 'fill', source: 'openmaptiles', 'source-layer': 'building', layout: {}, paint: {} },
    ];
    let lightApplied: Record<string, unknown> | null = null;

    const mockMap = {
      getStyle: () => ({ layers }),
      getLayer: (id: string) => layers.find((l) => l.id === id),
      addLayer: (spec: { id: string; type: string; source?: string; 'source-layer'?: string; filter?: unknown; layout?: Record<string, unknown>; paint?: Record<string, unknown> }) => {
        layers.push({
          id: spec.id,
          type: spec.type,
          source: spec.source,
          'source-layer': spec['source-layer'],
          filter: spec.filter,
          layout: spec.layout ?? {},
          paint: spec.paint ?? {},
        });
      },
      hasImage: (id: string) => images.has(id),
      addImage: (id: string) => {
        images.add(id);
      },
      setLayoutProperty: (id: string, prop: string, val: unknown) => {
        const l = layers.find((x) => x.id === id);
        if (l) l.layout[prop] = val;
      },
      setPaintProperty: (id: string, prop: string, val: unknown) => {
        const l = layers.find((x) => x.id === id);
        if (l) l.paint[prop] = val;
      },
      setFilter: (id: string, f: unknown) => {
        const l = layers.find((x) => x.id === id);
        if (l) l.filter = f;
      },
      setLight: (light: Record<string, unknown>) => {
        lightApplied = light;
      },
    } as unknown as Parameters<BuildingRealismManager['apply']>[0];

    const imgLightHigh = renderFacadePatternImage('light', 'high');
    let minR = 255;
    let maxR = 0;
    for (let i = 0; i < imgLightHigh.data.length; i += 4) {
      const r = imgLightHigh.data[i]!;
      if (r < minR) minR = r;
      if (r > maxR) maxR = r;
    }
    expect(maxR - minR).toBeLessThan(60);

    for (const theme of ['light', 'dark', 'satellite'] as const) {
      expect(buildBuildingColorExpression(theme)[0]).toBe('interpolate');
    }

    const mgr = new BuildingRealismManager();
    // Overview zoom (14 < 17.5): calm data-driven color, NO tiled facade pattern
    mgr.apply(mockMap, {
      styleReady: true,
      styleId: 'dark',
      quality: 'high',
      zoom: 14,
      facadeDetail: true,
      activeCutoutBbox: [24.9, 60.15, 24.98, 60.2],
    });

    const b3d = layers.find((l) => l.id === CUSTOM_BUILDING_3D_LAYER_ID);
    expect(b3d).toBeDefined();
    expect(b3d?.paint['fill-extrusion-vertical-gradient']).toBe(true);
    expect(JSON.stringify(b3d?.paint['fill-extrusion-height'])).toContain('coalesce');
    expect(b3d?.paint['fill-extrusion-pattern']).toBeUndefined();
    expect(JSON.stringify(b3d?.paint['fill-extrusion-color'])).toContain('interpolate');
    expect(JSON.stringify(b3d?.paint['fill-extrusion-color'])).toContain('["id"]');
    expect(JSON.stringify(b3d?.filter)).toContain('within');
    expect(lightApplied).not.toBeNull();

    // Close-up zoom (18 >= 17.5): tiled facade patterns remain disabled across all map styles
    mgr.apply(mockMap, {
      styleReady: true,
      styleId: 'dark',
      quality: 'high',
      zoom: 18,
      facadeDetail: true,
      activeCutoutBbox: [24.9, 60.15, 24.98, 60.2],
    });
    expect(b3d?.paint['fill-extrusion-pattern']).toBeUndefined();
    expect(mgr.isFacadeActive()).toBe(false);

    // Explicit facadeDetail=false disables pattern even at zoom 18
    mgr.apply(mockMap, {
      styleReady: true,
      styleId: 'dark',
      quality: 'high',
      zoom: 18,
      facadeDetail: false,
      activeCutoutBbox: [24.9, 60.15, 24.98, 60.2],
    });
    expect(b3d?.paint['fill-extrusion-pattern']).toBeUndefined();
    expect(mgr.isFacadeActive()).toBe(false);

    // battery_saver falls back to shaded color without pattern sampling
    mgr.apply(mockMap, {
      styleReady: true,
      styleId: 'street',
      quality: 'battery_saver',
      zoom: 18,
      facadeDetail: true,
      activeCutoutBbox: null,
    });
    expect(b3d?.paint['fill-extrusion-pattern']).toBeUndefined();
    expect(b3d?.paint['fill-extrusion-color']).toBeDefined();
    expect(JSON.stringify(b3d?.filter)).not.toContain('within');

    // Satellite / Google 3D Tiles mode sets hideAll=true so fill-extrusion is completely hidden
    mgr.apply(mockMap, {
      styleReady: true,
      styleId: 'satellite',
      quality: 'high',
      zoom: 16,
      facadeDetail: true,
      activeCutoutBbox: null,
      hideAll: true,
    });
    expect(b3d?.layout.visibility).toBe('none');
  });

  it('isolates global Set/Error _classRegistryKey between maplibre-gl and mapbox-gl to prevent worker omit crash', () => {
    const setAny = Set as unknown as { _classRegistryKey?: string };
    const errAny = Error as unknown as { _classRegistryKey?: string };
    const objAny = Object as unknown as { _classRegistryKey?: string };

    activateClassRegistryForEngine('mapbox');
    expect(objAny._classRegistryKey).toBe('Object');
    expect(setAny._classRegistryKey).toBeUndefined();
    expect(errAny._classRegistryKey).toBeUndefined();

    activateClassRegistryForEngine('maplibre');
    expect(objAny._classRegistryKey).toBe('Object');
    expect(setAny._classRegistryKey).toBe('Set');
    expect(errAny._classRegistryKey).toBe('Error');
  });

  it('resolves regional 3D Tilesets with env overrides, bbox matching, fallback, and b3dm extraction', () => {
    const resolved = resolveCity3DTilesets(undefined, {
      NEXT_PUBLIC_TILES3D_FI_HELSINKI_URL: 'https://cdn.example.com/helsinki/tileset.json',
    });
    const helsinki = findMatchingCity3DTileset(resolved, 60.17, 24.94, 16);
    expect(helsinki?.id).toBe('fi-helsinki-3d');
    expect(helsinki?.tilesetUrl).toBe('https://cdn.example.com/helsinki/tileset.json');

    // Outside configured bbox (Oulu) falls back cleanly to null
    expect(findMatchingCity3DTileset(resolved, 65.01, 25.47, 16)).toBeNull();

    // City3DTilesManager stays inactive in balanced / battery_saver
    const scene = new THREE.Scene();
    const tilesMgr = new City3DTilesManager(scene, resolved);
    expect(tilesMgr.getActiveTileset()).toBeNull();
    expect(tilesMgr.getActiveCutoutBbox()).toBeNull();
    tilesMgr.dispose();

    // Extract embedded GLB from valid b3dm header (28 bytes header + 4 bytes GLB)
    const buf = new ArrayBuffer(32);
    const view = new DataView(buf);
    view.setUint8(0, 'b'.charCodeAt(0));
    view.setUint8(1, '3'.charCodeAt(0));
    view.setUint8(2, 'd'.charCodeAt(0));
    view.setUint8(3, 'm'.charCodeAt(0));
    view.setUint32(4, 1, true);
    view.setUint32(8, 32, true);
    view.setUint32(28, 0x46546c67, true); // 'glTF'
    const glb = extractGlbFromB3dm(buf);
    expect(glb).not.toBeNull();
    expect(glb?.byteLength).toBe(4);
  });

  it('resolves realistic vehicle lengths & multi-car consists from feed metadata, route overrides, and mode defaults', () => {
    // Standard bus (Bus 22 -> 12.2m rigid 1-unit) vs trunk articulated buses (Bus 30 & Bus 560 -> 18.5m 2-section)
    const bus22 = resolveVehiclePhysicalProfile({
      ...SAMPLE_VEHICLE,
      mode: 'bus',
      route: '22',
      asset: { modelType: 'bus_standard', liveryId: 'helsinki_hsl_bus' },
    });
    const bus30 = resolveVehiclePhysicalProfile({
      ...SAMPLE_VEHICLE,
      mode: 'bus',
      route: '30',
      asset: { modelType: 'bus_standard', liveryId: 'helsinki_hsl_trunk' },
    });
    const bus560 = resolveVehiclePhysicalProfile({
      ...SAMPLE_VEHICLE,
      mode: 'bus',
      route: '560',
      asset: { modelType: 'bus_standard', liveryId: 'helsinki_hsl_bus' },
    });
    expect(bus22.carCount).toBe(1);
    expect(bus22.lengthMeters).toBeCloseTo(12.2, 1);
    expect(bus30.carCount).toBe(2);
    expect(bus30.lengthMeters).toBeCloseTo(18.5, 1);
    expect(bus560.carCount).toBe(2);
    expect(bus560.articulation).toBe('articulated');
    expect(bus560.segments.map((s) => s.role)).toEqual(['bus_art_front', 'bus_art_rear']);

    // Short classic tram (Tram 2 -> 25.4m) vs light-rail speed tram (Tram 15 -> 34.5m)
    const tram2 = resolveVehiclePhysicalProfile({ ...SAMPLE_VEHICLE, mode: 'tram', route: '2' });
    const tram15 = resolveVehiclePhysicalProfile({ ...SAMPLE_VEHICLE, mode: 'tram', route: '15' });
    expect(tram15.lengthMeters).toBeGreaterThan(tram2.lengthMeters + 7);
    expect(tram15.segments).toHaveLength(3);

    // Single-unit commuter train (Train A -> 2 cars) vs coupled 2-unit commuter train (Train I -> 4 cars)
    const trainA = resolveVehiclePhysicalProfile({
      ...SAMPLE_VEHICLE,
      mode: 'train',
      route: 'A',
      asset: { modelType: 'train_car', liveryId: 'helsinki_hsl_train' },
    });
    const trainI = resolveVehiclePhysicalProfile({
      ...SAMPLE_VEHICLE,
      mode: 'train',
      route: 'I',
      asset: { modelType: 'train_car', liveryId: 'helsinki_hsl_train' },
    });
    expect(trainA.carCount).toBe(2);
    expect(trainI.carCount).toBe(4);
    expect(trainI.lengthMeters).toBeGreaterThan(trainA.lengthMeters + 30);
    expect(trainI.segments.map((s) => s.role)).toEqual([
      'train_cab_front',
      'train_mid',
      'train_mid',
      'train_cab_rear',
    ]);

    // Explicit feed metadata overrides route defaults without naive single-box Z stretching
    const feed6Car = resolveVehiclePhysicalProfile({
      ...SAMPLE_VEHICLE,
      mode: 'train',
      route: 'A',
      asset: {
        modelType: 'train_car',
        liveryId: 'finland_vr_train',
        carCount: 6,
        lengthMeters: 152,
        articulation: 'multi_car',
      },
    });
    expect(feed6Car.carCount).toBe(6);
    expect(feed6Car.segments).toHaveLength(6);
    expect(feed6Car.cabOffsetMeters).toBeGreaterThan(75);

    // Custom route override hook + unknown route deterministic fallback
    const custom = resolveVehiclePhysicalProfile(
      { ...SAMPLE_VEHICLE, mode: 'bus', route: '999X', asset: { modelType: 'bus_standard', liveryId: 'generic_bus' } },
      { 'bus:999X': { lengthMeters: 18.8, carCount: 2, articulation: 'articulated', modelType: 'bus_articulated' } },
    );
    expect(custom.carCount).toBe(2);
    expect(custom.lengthMeters).toBeCloseTo(18.8, 1);

    // battery_saver collapses multi-car trains cleanly without huge single-box Z stretching
    const bs = resolveBatterySaverProfile(trainI);
    expect(bs.carCount).toBe(1);
    expect(bs.lengthMeters).toBeLessThanOrEqual(26);
  });

  it('orients coupled multi-car segments along curved track polylines and batches them in InstancedMesh', () => {
    const trainI = resolveVehiclePhysicalProfile({
      ...SAMPLE_VEHICLE,
      mode: 'train',
      route: 'I',
      asset: { modelType: 'train_car', liveryId: 'helsinki_hsl_train' },
    });

    // Gentle northbound curve turning northeast in local meter space (+X East, -Z North)
    const curve = [
      { x: 0, z: 60 },
      { x: 0, z: 20 },
      { x: 8, z: -15 },
      { x: 26, z: -50 },
      { x: 52, z: -80 },
    ];
    const poses = sampleConsistSegmentPoses(4, 2, 18, trainI, 1.0, curve);
    expect(poses).toHaveLength(4);
    // Lead car sits ahead (-Z/+X) of rear car, and tangent bearings vary smoothly along the curve
    expect(poses[0]!.z).toBeLessThan(poses[3]!.z);
    expect(poses[0]!.bearingDeg).not.toBeCloseTo(poses[3]!.bearingDeg, 1);

    // Verify InstancedMesh batching & hideAll/dispose lifecycle
    const scene = new THREE.Scene();
    const instancer = new ConsistInstancedManager(scene);
    instancer.beginFrame();
    for (let i = 0; i < trainI.segments.length; i++) {
      const seg = trainI.segments[i]!;
      const p = poses[i]!;
      instancer.pushSegment(
        seg.role,
        p.x,
        0,
        p.z,
        p.bearingDeg,
        seg.widthMeters,
        seg.heightMeters,
        seg.lengthMeters,
        1.0,
        '#8C4799',
        false,
        true,
      );
    }
    instancer.endFrame();

    const activeInstanced = scene.children.filter(
      (c) => (c as THREE.InstancedMesh).isInstancedMesh && (c as THREE.InstancedMesh).count > 0,
    );
    expect(activeInstanced.length).toBeGreaterThan(0);

    // POV / hideAll zeroes active instances cleanly
    instancer.hideAll();
    const afterHide = scene.children.filter(
      (c) => (c as THREE.InstancedMesh).isInstancedMesh && (c as THREE.InstancedMesh).count > 0,
    );
    expect(afterHide).toHaveLength(0);
    instancer.dispose();
  });
});
