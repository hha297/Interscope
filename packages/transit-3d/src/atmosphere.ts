import * as THREE from 'three';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { normalizeMapStyleId, type MapStyleInput } from './mapStyles.js';

export interface AtmospherePreset {
  skyColor: string;
  horizonColor: string;
  fogColor: string;
  fogBlend: number;
  atmosphereBlend: number;
  sceneFogDensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  keyColor: number;
  keyIntensity: number;
  fillColor: number;
  fillIntensity: number;
  shadowOpacity: number;
  emissiveBoost: number;
}

type AtmosphereBucket = 'light' | 'dark' | 'satellite';

const ATMOSPHERE_PRESETS: Record<AtmosphereBucket, AtmospherePreset> = {
  light: {
    skyColor: '#76A9D8',
    horizonColor: '#D6DFE8',
    fogColor: '#D6DFE8',
    fogBlend: 0.82,
    atmosphereBlend: 0.9,
    sceneFogDensity: 0.0014,
    hemiSky: 0xf5f9ff,
    hemiGround: 0x4b5563,
    hemiIntensity: 0.72,
    keyColor: 0xfff3e0,
    keyIntensity: 0.92,
    fillColor: 0xcbe4ff,
    fillIntensity: 0.32,
    shadowOpacity: 0.38,
    emissiveBoost: 0.65,
  },
  dark: {
    skyColor: '#0A111E',
    horizonColor: '#162030',
    fogColor: '#162030',
    fogBlend: 0.86,
    atmosphereBlend: 0.92,
    sceneFogDensity: 0.0018,
    hemiSky: 0x3b4f73,
    hemiGround: 0x11151d,
    hemiIntensity: 0.62,
    keyColor: 0xdbeafe,
    keyIntensity: 0.85,
    fillColor: 0x475569,
    fillIntensity: 0.28,
    shadowOpacity: 0.44,
    emissiveBoost: 1.5,
  },
  satellite: {
    skyColor: '#5B8BB8',
    horizonColor: '#C6D1DC',
    fogColor: '#C6D1DC',
    fogBlend: 0.78,
    atmosphereBlend: 0.82,
    sceneFogDensity: 0.0012,
    hemiSky: 0xf4f8fc,
    hemiGround: 0x3b4252,
    hemiIntensity: 0.7,
    keyColor: 0xfffaf0,
    keyIntensity: 0.95,
    fillColor: 0xdbeafe,
    fillIntensity: 0.3,
    shadowOpacity: 0.46,
    emissiveBoost: 0.85,
  },
};

export function getAtmospherePreset(styleId: MapStyleInput): AtmospherePreset {
  const norm = normalizeMapStyleId(styleId);
  if (norm === 'google-satellite') return ATMOSPHERE_PRESETS.satellite;
  if (norm === 'open-dark') return ATMOSPHERE_PRESETS.dark;
  return ATMOSPHERE_PRESETS.light;
}

export interface PovWindshieldConfig {
  eyeHeightMeters: number;
  noseOffsetMeters: number;
  pitchDeg: number;
  fovDeg: number;
  zoom: number;
}

export const POV_WINDSHIELD_PARAMS: Record<string, PovWindshieldConfig> = {
  bus: { eyeHeightMeters: 2.3, noseOffsetMeters: 6.2, pitchDeg: 79, fovDeg: 60, zoom: 20.3 },
  tram: { eyeHeightMeters: 2.3, noseOffsetMeters: 14.5, pitchDeg: 80, fovDeg: 62, zoom: 20.4 },
  metro: { eyeHeightMeters: 2.9, noseOffsetMeters: 18.5, pitchDeg: 81, fovDeg: 62, zoom: 20.2 },
  train: { eyeHeightMeters: 2.9, noseOffsetMeters: 18.5, pitchDeg: 81, fovDeg: 62, zoom: 20.2 },
  ferry: { eyeHeightMeters: 3.2, noseOffsetMeters: 16.0, pitchDeg: 78, fovDeg: 60, zoom: 19.8 },
};

/**
 * Compute smooth speed-reactive camera parameters for Follow, tight Chase, and
 * close-up First-Person Windshield POV (`'pov'`).
 */
export function computeChaseCameraParams(
  mode: 'follow' | 'follow3d' | 'pov',
  speedMs: number | null,
  vehicleLengthMeters = 12,
  vehicleMode?: string,
  cabOffsetMeters?: number,
): { lookAheadMeters: number; targetZoom: number; targetPitch: number; targetFov: number } {
  const safeSpeed = speedMs !== null && Number.isFinite(speedMs) ? Math.max(0, speedMs) : 0;
  // Normalize 0..22 m/s (~0..80 km/h)
  const speedRatio = Math.min(1, safeSpeed / 22);
  const lengthOffset = Math.max(0, Math.min(28, (vehicleLengthMeters - 11) * 0.34));
  const longConsistZoomPullback =
    vehicleLengthMeters > 60 ? 0.32 : vehicleLengthMeters > 32 ? 0.16 : 0;

  if (mode === 'pov') {
    const preset = (vehicleMode && POV_WINDSHIELD_PARAMS[vehicleMode]) || POV_WINDSHIELD_PARAMS.bus!;
    const noseMeters =
      cabOffsetMeters !== undefined && Number.isFinite(cabOffsetMeters)
        ? Math.max(preset.noseOffsetMeters, cabOffsetMeters)
        : preset.noseOffsetMeters;
    return {
      lookAheadMeters: noseMeters + speedRatio * 3.5,
      targetZoom: preset.zoom - speedRatio * 0.25,
      targetPitch: preset.pitchDeg,
      targetFov: preset.fovDeg,
    };
  }
  if (mode === 'follow3d') {
    return {
      lookAheadMeters: 7.5 + lengthOffset + speedRatio * 4.5,
      targetZoom: 18.95 - longConsistZoomPullback - speedRatio * 0.45,
      targetPitch: 68,
      targetFov: 45,
    };
  }
  return {
    lookAheadMeters: 8.5 + lengthOffset + speedRatio * 5,
    targetZoom: 18.45 - longConsistZoomPullback - speedRatio * 0.45,
    targetPitch: 66,
    targetFov: 44,
  };
}

/**
 * Compute approximate normalized vertical screen position (`0..0.45`) of the horizon
 * for positioning the soft CSS atmospheric horizon haze veil in Follow/POV.
 */
export function computeHorizonScreenRatio(pitchDeg: number, fovDeg: number): number {
  const safeFov = Math.max(10, Math.min(85, fovDeg));
  const safePitch = Math.max(0, Math.min(85, pitchDeg));
  const tanTilt = Math.tan(((90 - safePitch) * Math.PI) / 180);
  const tanHalfFov = Math.tan((safeFov * Math.PI) / 360);
  const ratio = 0.5 - tanTilt / (2 * Math.max(0.05, tanHalfFov));
  return Math.max(0, Math.min(0.45, ratio));
}

const skyAppliedMaps = new WeakSet<object>();

/**
 * Safely apply or clear MapLibre v5 sky gradient + horizon fog and Three.js `FogExp2`.
 * Scoped strictly to Follow/Chase/POV mode and skipped entirely in `battery_saver` or
 * before the MapLibre style finishes loading.
 */
export function applyFollowAtmosphere(
  map: MapLibreMap | null,
  scene: THREE.Scene,
  styleId: MapStyleInput,
  enabled: boolean,
  fogDensityScale = 1.0,
  styleReady = true,
): void {
  const setSkyFn = map as unknown as { setSky?: (sky: Record<string, unknown> | undefined) => void } | null;

  if (!enabled) {
    scene.fog = null;
    if (map && styleReady && skyAppliedMaps.has(map) && setSkyFn && typeof setSkyFn.setSky === 'function') {
      try {
        setSkyFn.setSky(undefined);
        skyAppliedMaps.delete(map);
      } catch {
        // Older style specs may ignore clearing sky
      }
    }
    return;
  }

  const preset = getAtmospherePreset(styleId);
  scene.fog = new THREE.FogExp2(preset.horizonColor, preset.sceneFogDensity * fogDensityScale);

  if (map && styleReady && setSkyFn && typeof setSkyFn.setSky === 'function') {
    try {
      setSkyFn.setSky({
        'sky-color': preset.skyColor,
        'sky-horizon-blend': preset.fogBlend,
        'horizon-color': preset.horizonColor,
        'horizon-fog-blend': 0.85,
        'fog-color': preset.fogColor,
        'fog-ground-blend': 0.65,
        'atmosphere-blend': preset.atmosphereBlend,
      });
      skyAppliedMaps.add(map);
    } catch {
      // Safe fallback when a custom style spec does not expose sky rendering
    }
  }
}
