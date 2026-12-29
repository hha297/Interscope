import {
  computeBearing,
  destinationPoint,
  lerpBearing,
  shortestAngleDelta,
  type UnifiedVehicle,
} from '@interscope/shared-types';

export interface PositionSample {
  receivedMs: number;
  lat: number;
  lon: number;
  bearing: number | null;
  speedMs: number | null;
}

export interface InterpolatedVehicleState {
  id: string;
  currentLat: number;
  currentLon: number;
  currentBearing: number;
  targetLat: number;
  targetLon: number;
  targetBearing: number;
  speedMs: number;
  lastUpdateMs: number;
  /** Adaptive render delay (ms) based on observed update interval so motion stays continuous. */
  renderDelayMs: number;
  avgIntervalMs: number;
  samples: PositionSample[];
  data: UnifiedVehicle;
}

const MAX_SAMPLES = 6;
const MIN_RENDER_DELAY_MS = 1200;
const MAX_RENDER_DELAY_MS = 6000;
const MAX_DEAD_RECKON_MS = 3500;

export function createInterpolatedState(
  vehicle: UnifiedVehicle,
  nowMs: number,
): InterpolatedVehicleState {
  const bearing = vehicle.position.bearing ?? 0;
  return {
    id: vehicle.id,
    currentLat: vehicle.position.lat,
    currentLon: vehicle.position.lon,
    currentBearing: bearing,
    targetLat: vehicle.position.lat,
    targetLon: vehicle.position.lon,
    targetBearing: bearing,
    speedMs: vehicle.position.speedMs ?? 0,
    lastUpdateMs: nowMs,
    renderDelayMs: 2200,
    avgIntervalMs: 1500,
    samples: [
      {
        receivedMs: nowMs,
        lat: vehicle.position.lat,
        lon: vehicle.position.lon,
        bearing: vehicle.position.bearing,
        speedMs: vehicle.position.speedMs,
      },
    ],
    data: vehicle,
  };
}

export function applyVehicleUpdate(
  existing: InterpolatedVehicleState | undefined,
  vehicle: UnifiedVehicle,
  nowMs: number,
): InterpolatedVehicleState {
  if (!existing) {
    return createInterpolatedState(vehicle, nowMs);
  }

  const last = existing.samples[existing.samples.length - 1];
  const dLat = last ? vehicle.position.lat - last.lat : 0;
  const dLon = last ? vehicle.position.lon - last.lon : 0;
  const approxDistM = last
    ? Math.hypot(dLat * 111_320, dLon * 111_320 * Math.cos((vehicle.position.lat * Math.PI) / 180))
    : 0;
  const moved =
    !last ||
    Math.abs(dLat) > 1e-6 ||
    Math.abs(dLon) > 1e-6;

  // Hold the last valid moving bearing when stationary or drifting < 2.8m (prevents stopped trains from spinning sideways across tracks)
  const isStationary =
    (vehicle.position.speedMs !== null && vehicle.position.speedMs < 0.9) ||
    (last !== undefined && approxDistM < 2.8);

  let nextBearing = vehicle.position.bearing;
  if (isStationary && existing.targetBearing !== 0) {
    nextBearing = existing.targetBearing;
  } else if (nextBearing === null && last && moved && approxDistM >= 2.8) {
    nextBearing = computeBearing(last.lat, last.lon, vehicle.position.lat, vehicle.position.lon);
  }
  const resolvedBearing = nextBearing ?? existing.targetBearing;

  if (moved) {
    const dt = last ? Math.max(150, Math.min(15_000, nowMs - last.receivedMs)) : 1500;
    const avgIntervalMs = existing.avgIntervalMs * 0.7 + dt * 0.3;
    const renderDelayMs = Math.max(
      MIN_RENDER_DELAY_MS,
      Math.min(MAX_RENDER_DELAY_MS, avgIntervalMs * 1.45),
    );

    const nextSamples = [
      ...existing.samples,
      {
        receivedMs: nowMs,
        lat: vehicle.position.lat,
        lon: vehicle.position.lon,
        bearing: resolvedBearing,
        speedMs: vehicle.position.speedMs,
      },
    ];
    if (nextSamples.length > MAX_SAMPLES) {
      nextSamples.splice(0, nextSamples.length - MAX_SAMPLES);
    }

    return {
      ...existing,
      targetLat: vehicle.position.lat,
      targetLon: vehicle.position.lon,
      targetBearing: resolvedBearing,
      speedMs: vehicle.position.speedMs ?? existing.speedMs,
      lastUpdateMs: nowMs,
      avgIntervalMs,
      renderDelayMs,
      samples: nextSamples,
      data: nextBearing !== null && vehicle.position.bearing === null
        ? { ...vehicle, position: { ...vehicle.position, bearing: resolvedBearing } }
        : vehicle,
    };
  }

  return {
    ...existing,
    speedMs: vehicle.position.speedMs ?? existing.speedMs,
    lastUpdateMs: nowMs,
    data: vehicle.position.bearing === null && existing.targetBearing !== 0
      ? { ...vehicle, position: { ...vehicle.position, bearing: existing.targetBearing } }
      : vehicle,
  };
}

/**
 * Sample the buffered position timeline slightly behind live time (`nowMs - renderDelayMs`)
 * so discrete 1–5s GPS packets produce silky continuous 60fps motion without stop-start jitter.
 */
export function sampleInterpolatedPose(
  state: InterpolatedVehicleState,
  nowMs: number,
  dtSeconds: number,
): void {
  const samples = state.samples;
  if (samples.length === 0) return;

  let desiredLat = state.targetLat;
  let desiredLon = state.targetLon;
  let desiredBearing = state.targetBearing;

  if (samples.length === 1) {
    desiredLat = samples[0]!.lat;
    desiredLon = samples[0]!.lon;
    desiredBearing = samples[0]!.bearing ?? state.currentBearing;
  } else {
    const renderTime = nowMs - state.renderDelayMs;
    const first = samples[0]!;
    const last = samples[samples.length - 1]!;

    if (renderTime <= first.receivedMs) {
      desiredLat = first.lat;
      desiredLon = first.lon;
      desiredBearing = first.bearing ?? state.currentBearing;
    } else if (renderTime >= last.receivedMs) {
      // Short bounded dead reckoning when a packet arrives slightly late
      const extraMs = Math.min(MAX_DEAD_RECKON_MS, renderTime - last.receivedMs);
      const speed = last.speedMs ?? 0;
      const bearing = last.bearing ?? state.currentBearing;
      if (speed > 0.5 && extraMs > 0) {
        const projected = destinationPoint(last.lat, last.lon, bearing, (speed * extraMs) / 1000);
        desiredLat = projected.lat;
        desiredLon = projected.lon;
      } else {
        desiredLat = last.lat;
        desiredLon = last.lon;
      }
      desiredBearing = bearing;
    } else {
      // Find bracketing pair [a, b] where a.receivedMs <= renderTime <= b.receivedMs
      for (let i = 0; i < samples.length - 1; i++) {
        const a = samples[i]!;
        const b = samples[i + 1]!;
        if (renderTime >= a.receivedMs && renderTime <= b.receivedMs) {
          const span = Math.max(1, b.receivedMs - a.receivedMs);
          const t = (renderTime - a.receivedMs) / span;
          desiredLat = a.lat + (b.lat - a.lat) * t;
          desiredLon = a.lon + (b.lon - a.lon) * t;
          const bA = a.bearing ?? state.currentBearing;
          const bB = b.bearing ?? bA;
          desiredBearing = lerpBearing(bA, bB, t);
          break;
        }
      }
    }
  }

  // Final micro-smoothing pass to absorb sample-buffer transitions or GPS outliers
  const clampedDt = Math.max(0, Math.min(0.1, dtSeconds));
  const posAlpha = 1 - Math.exp(-10.0 * clampedDt);
  const rotAlpha = 1 - Math.exp(-7.5 * clampedDt);

  // If the jump is unrealistically large (e.g. teleport/route reassignment > 800m), snap cleanly
  if (
    Math.abs(desiredLat - state.currentLat) > 0.008 ||
    Math.abs(desiredLon - state.currentLon) > 0.014
  ) {
    state.currentLat = desiredLat;
    state.currentLon = desiredLon;
    state.currentBearing = desiredBearing;
    return;
  }

  state.currentLat += (desiredLat - state.currentLat) * posAlpha;
  state.currentLon += (desiredLon - state.currentLon) * posAlpha;

  const angleDiff = shortestAngleDelta(state.currentBearing, desiredBearing);
  state.currentBearing = ((state.currentBearing + angleDiff * rotAlpha) % 360 + 360) % 360;
}

/**
 * Legacy helper kept for compatibility with direct unit tests.
 */
export function advanceInterpolation(
  state: InterpolatedVehicleState,
  dtSeconds: number,
  smoothingFactor = 6.0,
): void {
  const alpha = 1 - Math.exp(-smoothingFactor * Math.max(0, Math.min(0.25, dtSeconds)));
  state.currentLat += (state.targetLat - state.currentLat) * alpha;
  state.currentLon += (state.targetLon - state.currentLon) * alpha;
  state.currentBearing = lerpBearing(state.currentBearing, state.targetBearing, alpha);
}
