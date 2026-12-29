import {
  shortestAngleDelta,
  type ArticulationType,
  type TransportMode,
  type UnifiedVehicle,
  type VehicleModelType,
} from '@interscope/shared-types';
import type { LocalPoint } from './railTrack.js';

export type ConsistSegmentRole =
  | 'bus_rigid'
  | 'bus_double_decker'
  | 'bus_art_front'
  | 'bus_art_rear'
  | 'tram_front'
  | 'tram_mid'
  | 'tram_rear'
  | 'metro_cab_front'
  | 'metro_mid'
  | 'metro_cab_rear'
  | 'train_cab_front'
  | 'train_mid'
  | 'train_cab_rear'
  | 'ferry_hull';

export interface ConsistSegmentSpec {
  role: ConsistSegmentRole;
  lengthMeters: number;
  widthMeters: number;
  heightMeters: number;
  /** Signed longitudinal offset (meters) from consist center (+ = toward front nose `-Z`, - = toward tail `+Z`). */
  centerOffsetMeters: number;
  /** Whether to render a dark accordion bellows / inter-car coupler behind this segment. */
  hasCouplerBehind: boolean;
}

export interface VehiclePhysicalProfile {
  profileId: string;
  modelType: VehicleModelType;
  lengthMeters: number;
  widthMeters: number;
  heightMeters: number;
  carCount: number;
  articulation: ArticulationType;
  interCarGapMeters: number;
  /** Forward distance (meters) from consist center to front driver windshield for first-person POV. */
  cabOffsetMeters: number;
  segments: ConsistSegmentSpec[];
}

export interface RouteConsistOverride {
  lengthMeters: number;
  carCount: number;
  articulation: ArticulationType;
  modelType?: VehicleModelType;
  interCarGapMeters?: number;
  widthMeters?: number;
  heightMeters?: number;
}

/**
 * Key format: `"${mode}:${normalizedRoute}"` (e.g. `"bus:30"`, `"bus:560"`, `"tram:15"`, `"train:I"`),
 * or region-qualified `"${region}:${mode}:${normalizedRoute}"` (e.g. `"fi-hsl:bus:30"`).
 */
export type RouteConsistOverrideMap = Record<string, RouteConsistOverride>;

/**
 * Built-in realistic Nordic/European transit fleet & route consist table:
 * - HSL orange trunk & high-demand articulated bus lines (20, 30, 40, 200, 300, 400, 500..600) -> 18.5m 2-section articulated
 * - Light-rail speed trams (15 Raide-Jokeri, 13) -> 34.5m 3-module bi-articulated ForCity Smart Artic X54
 * - High-capacity city trams (4, 6, 7, 9, 1T) -> 30.8m 3-module tram; classic lines (1, 2, 3, 5, 8, 10) -> 25.4m
 * - HSL Metro (M1, M2) -> 88.4m 4-car coupled metro trainset
 * - Coupled 2-unit HSL commuter mainlines (I, P, K, R, Z) -> 83.6m 4-car coupled commuter consist
 * - Single-unit HSL commuter lines (A, E, L, U, Y, D, G, T) -> 45.2m 2-car commuter consist
 */
export const DEFAULT_ROUTE_CONSIST_OVERRIDES: RouteConsistOverrideMap = {
  // Articulated trunk & high-capacity bus routes (18.5 m)
  'bus:20': { lengthMeters: 18.5, carCount: 2, articulation: 'articulated', modelType: 'bus_articulated', interCarGapMeters: 0.65 },
  'bus:30': { lengthMeters: 18.5, carCount: 2, articulation: 'articulated', modelType: 'bus_articulated', interCarGapMeters: 0.65 },
  'bus:40': { lengthMeters: 18.5, carCount: 2, articulation: 'articulated', modelType: 'bus_articulated', interCarGapMeters: 0.65 },
  'bus:200': { lengthMeters: 18.5, carCount: 2, articulation: 'articulated', modelType: 'bus_articulated', interCarGapMeters: 0.65 },
  'bus:300': { lengthMeters: 18.5, carCount: 2, articulation: 'articulated', modelType: 'bus_articulated', interCarGapMeters: 0.65 },
  'bus:400': { lengthMeters: 18.5, carCount: 2, articulation: 'articulated', modelType: 'bus_articulated', interCarGapMeters: 0.65 },
  'bus:500': { lengthMeters: 18.5, carCount: 2, articulation: 'articulated', modelType: 'bus_articulated', interCarGapMeters: 0.65 },
  'bus:510': { lengthMeters: 18.5, carCount: 2, articulation: 'articulated', modelType: 'bus_articulated', interCarGapMeters: 0.65 },
  'bus:520': { lengthMeters: 18.5, carCount: 2, articulation: 'articulated', modelType: 'bus_articulated', interCarGapMeters: 0.65 },
  'bus:530': { lengthMeters: 18.5, carCount: 2, articulation: 'articulated', modelType: 'bus_articulated', interCarGapMeters: 0.65 },
  'bus:550': { lengthMeters: 18.5, carCount: 2, articulation: 'articulated', modelType: 'bus_articulated', interCarGapMeters: 0.65 },
  'bus:560': { lengthMeters: 18.5, carCount: 2, articulation: 'articulated', modelType: 'bus_articulated', interCarGapMeters: 0.65 },
  'bus:570': { lengthMeters: 18.5, carCount: 2, articulation: 'articulated', modelType: 'bus_articulated', interCarGapMeters: 0.65 },
  'bus:600': { lengthMeters: 18.5, carCount: 2, articulation: 'articulated', modelType: 'bus_articulated', interCarGapMeters: 0.65 },

  // Oslo Ruter / Tallinn / Tampere high-capacity articulated trunk bus lines
  'no-osl:bus:20': { lengthMeters: 18.7, carCount: 2, articulation: 'articulated', modelType: 'bus_articulated', interCarGapMeters: 0.65 },
  'no-osl:bus:31': { lengthMeters: 18.7, carCount: 2, articulation: 'articulated', modelType: 'bus_articulated', interCarGapMeters: 0.65 },
  'no-osl:bus:37': { lengthMeters: 18.7, carCount: 2, articulation: 'articulated', modelType: 'bus_articulated', interCarGapMeters: 0.65 },
  'ee-tallinn:bus:1': { lengthMeters: 18.4, carCount: 2, articulation: 'articulated', modelType: 'bus_articulated', interCarGapMeters: 0.65 },
  'ee-tallinn:bus:42': { lengthMeters: 18.4, carCount: 2, articulation: 'articulated', modelType: 'bus_articulated', interCarGapMeters: 0.65 },

  // Light-rail & city trams
  'tram:15': { lengthMeters: 34.5, carCount: 3, articulation: 'bi_articulated', interCarGapMeters: 0.6 },
  'tram:13': { lengthMeters: 34.5, carCount: 3, articulation: 'bi_articulated', interCarGapMeters: 0.6 },
  'tram:4': { lengthMeters: 30.8, carCount: 3, articulation: 'articulated', interCarGapMeters: 0.55 },
  'tram:6': { lengthMeters: 30.8, carCount: 3, articulation: 'articulated', interCarGapMeters: 0.55 },
  'tram:7': { lengthMeters: 30.8, carCount: 3, articulation: 'articulated', interCarGapMeters: 0.55 },
  'tram:9': { lengthMeters: 30.8, carCount: 3, articulation: 'articulated', interCarGapMeters: 0.55 },
  'tram:9B': { lengthMeters: 30.8, carCount: 3, articulation: 'articulated', interCarGapMeters: 0.55 },
  'tram:1T': { lengthMeters: 30.8, carCount: 3, articulation: 'articulated', interCarGapMeters: 0.55 },
  'tram:2': { lengthMeters: 25.4, carCount: 3, articulation: 'articulated', interCarGapMeters: 0.55 },
  'tram:3': { lengthMeters: 25.4, carCount: 3, articulation: 'articulated', interCarGapMeters: 0.55 },
  'tram:8': { lengthMeters: 25.4, carCount: 3, articulation: 'articulated', interCarGapMeters: 0.55 },
  'tram:10': { lengthMeters: 25.4, carCount: 3, articulation: 'articulated', interCarGapMeters: 0.55 },

  // Metro 4-car trainsets (M1, M2)
  'metro:M1': { lengthMeters: 88.4, carCount: 4, articulation: 'multi_car', interCarGapMeters: 0.8 },
  'metro:M2': { lengthMeters: 88.4, carCount: 4, articulation: 'multi_car', interCarGapMeters: 0.8 },

  // Coupled 2-unit commuter trains (4 coupled railcars = 83.6 m)
  'train:I': { lengthMeters: 83.6, carCount: 4, articulation: 'multi_car', interCarGapMeters: 1.2 },
  'train:P': { lengthMeters: 83.6, carCount: 4, articulation: 'multi_car', interCarGapMeters: 1.2 },
  'train:K': { lengthMeters: 83.6, carCount: 4, articulation: 'multi_car', interCarGapMeters: 1.2 },
  'train:R': { lengthMeters: 83.6, carCount: 4, articulation: 'multi_car', interCarGapMeters: 1.2 },
  'train:Z': { lengthMeters: 83.6, carCount: 4, articulation: 'multi_car', interCarGapMeters: 1.2 },

  // Single-unit commuter trains (2 coupled railcars = 45.2 m)
  'train:A': { lengthMeters: 45.2, carCount: 2, articulation: 'multi_car', interCarGapMeters: 1.2 },
  'train:E': { lengthMeters: 45.2, carCount: 2, articulation: 'multi_car', interCarGapMeters: 1.2 },
  'train:L': { lengthMeters: 45.2, carCount: 2, articulation: 'multi_car', interCarGapMeters: 1.2 },
  'train:U': { lengthMeters: 45.2, carCount: 2, articulation: 'multi_car', interCarGapMeters: 1.2 },
  'train:Y': { lengthMeters: 45.2, carCount: 2, articulation: 'multi_car', interCarGapMeters: 1.2 },
  'train:D': { lengthMeters: 45.2, carCount: 2, articulation: 'multi_car', interCarGapMeters: 1.2 },
  'train:G': { lengthMeters: 45.2, carCount: 2, articulation: 'multi_car', interCarGapMeters: 1.2 },
  'train:T': { lengthMeters: 45.2, carCount: 2, articulation: 'multi_car', interCarGapMeters: 1.2 },
};

export const MODE_DEFAULT_PROFILES: Record<
  TransportMode,
  {
    modelType: VehicleModelType;
    lengthMeters: number;
    widthMeters: number;
    heightMeters: number;
    carCount: number;
    articulation: ArticulationType;
    interCarGapMeters: number;
  }
> = {
  bus: {
    modelType: 'bus_standard',
    lengthMeters: 12.2,
    widthMeters: 2.55,
    heightMeters: 3.15,
    carCount: 1,
    articulation: 'rigid',
    interCarGapMeters: 0,
  },
  tram: {
    modelType: 'tram_module',
    lengthMeters: 26.4,
    widthMeters: 2.42,
    heightMeters: 3.4,
    carCount: 3,
    articulation: 'articulated',
    interCarGapMeters: 0.55,
  },
  metro: {
    modelType: 'metro_car',
    lengthMeters: 66.1,
    widthMeters: 3.2,
    heightMeters: 3.7,
    carCount: 3,
    articulation: 'multi_car',
    interCarGapMeters: 0.8,
  },
  train: {
    modelType: 'train_car',
    lengthMeters: 49.2,
    widthMeters: 3.12,
    heightMeters: 4.15,
    carCount: 2,
    articulation: 'multi_car',
    interCarGapMeters: 1.2,
  },
  ferry: {
    modelType: 'ferry',
    lengthMeters: 33.0,
    widthMeters: 9.0,
    heightMeters: 6.5,
    carCount: 1,
    articulation: 'rigid',
    interCarGapMeters: 0,
  },
};

function buildSegmentsForProfile(
  mode: TransportMode,
  modelType: VehicleModelType,
  totalLength: number,
  width: number,
  height: number,
  carCount: number,
  gap: number,
): ConsistSegmentSpec[] {
  if (mode === 'ferry' || modelType === 'ferry') {
    return [
      {
        role: 'ferry_hull',
        lengthMeters: totalLength,
        widthMeters: width,
        heightMeters: height,
        centerOffsetMeters: 0,
        hasCouplerBehind: false,
      },
    ];
  }

  if (mode === 'bus') {
    if (modelType === 'bus_double_decker') {
      return [
        {
          role: 'bus_double_decker',
          lengthMeters: totalLength,
          widthMeters: width,
          heightMeters: Math.max(height, 4.25),
          centerOffsetMeters: 0,
          hasCouplerBehind: false,
        },
      ];
    }
    if (carCount <= 1 && modelType !== 'bus_articulated') {
      return [
        {
          role: 'bus_rigid',
          lengthMeters: totalLength,
          widthMeters: width,
          heightMeters: height,
          centerOffsetMeters: 0,
          hasCouplerBehind: false,
        },
      ];
    }
    // 2-section articulated bus (55% front module + gap + 45% rear trailer)
    const effectiveGap = gap > 0 ? gap : 0.65;
    const bodySum = Math.max(10, totalLength - effectiveGap);
    const frontLen = bodySum * 0.55;
    const rearLen = bodySum - frontLen;
    const frontCenter = totalLength * 0.5 - frontLen * 0.5;
    const rearCenter = -totalLength * 0.5 + rearLen * 0.5;
    return [
      {
        role: 'bus_art_front',
        lengthMeters: frontLen,
        widthMeters: width,
        heightMeters: height,
        centerOffsetMeters: frontCenter,
        hasCouplerBehind: true,
      },
      {
        role: 'bus_art_rear',
        lengthMeters: rearLen,
        widthMeters: width,
        heightMeters: height,
        centerOffsetMeters: rearCenter,
        hasCouplerBehind: false,
      },
    ];
  }

  const count = Math.max(1, Math.min(12, Math.round(carCount)));
  const effectiveGap = count > 1 ? (gap > 0 ? gap : mode === 'tram' ? 0.55 : 1.0) : 0;
  const unitLen = Math.max(5.5, (totalLength - effectiveGap * (count - 1)) / count);
  const segments: ConsistSegmentSpec[] = [];

  for (let i = 0; i < count; i++) {
    const isFirst = i === 0;
    const isLast = i === count - 1;
    let role: ConsistSegmentRole;
    if (mode === 'tram') {
      role = count === 1 ? 'tram_front' : isFirst ? 'tram_front' : isLast ? 'tram_rear' : 'tram_mid';
    } else if (mode === 'metro') {
      role =
        count === 1
          ? 'metro_cab_front'
          : isFirst
            ? 'metro_cab_front'
            : isLast
              ? 'metro_cab_rear'
              : 'metro_mid';
    } else {
      role =
        count === 1
          ? 'train_cab_front'
          : isFirst
            ? 'train_cab_front'
            : isLast
              ? 'train_cab_rear'
              : 'train_mid';
    }

    const frontEdge = totalLength * 0.5 - i * (unitLen + effectiveGap);
    const centerOffset = frontEdge - unitLen * 0.5;
    segments.push({
      role,
      lengthMeters: unitLen,
      widthMeters: width,
      heightMeters: height,
      centerOffsetMeters: centerOffset,
      hasCouplerBehind: !isLast,
    });
  }

  return segments;
}

/**
 * Resolve a vehicle's physical consist profile using strict priority:
 * 1. Explicit feed/fleet metadata on `vehicle.asset` (`lengthMeters`, `carCount`, `articulation`)
 * 2. Region/route overrides (`customOverrides` then `DEFAULT_ROUTE_CONSIST_OVERRIDES`, plus VR IC/Pendolino pattern)
 * 3. Mode / `modelType` defaults (deterministic fallback — never fails on unknown routes)
 */
export function resolveVehiclePhysicalProfile(
  vehicle: Pick<UnifiedVehicle, 'mode' | 'route' | 'region' | 'operator' | 'asset'>,
  customOverrides?: RouteConsistOverrideMap,
): VehiclePhysicalProfile {
  const mode = vehicle.mode;
  const base = MODE_DEFAULT_PROFILES[mode] ?? MODE_DEFAULT_PROFILES.bus;
  const cleanRoute = (vehicle.route ?? '').trim().toUpperCase();

  let modelType: VehicleModelType = vehicle.asset.modelType ?? base.modelType;
  let lengthMeters = base.lengthMeters;
  let widthMeters = base.widthMeters;
  let heightMeters = modelType === 'bus_double_decker' ? 4.3 : base.heightMeters;
  let carCount = base.carCount;
  let articulation: ArticulationType = base.articulation;
  let gap = base.interCarGapMeters;

  // Apply asset.modelType hint before route overrides
  if (mode === 'bus' && (modelType === 'bus_articulated' || vehicle.asset.liveryId === 'helsinki_hsl_trunk')) {
    modelType = 'bus_articulated';
    lengthMeters = 18.5;
    carCount = 2;
    articulation = 'articulated';
    gap = 0.65;
  } else if (mode === 'bus' && modelType === 'bus_double_decker') {
    lengthMeters = 11.4;
    heightMeters = 4.3;
    carCount = 1;
    articulation = 'rigid';
    gap = 0;
  }

  // 2. Route / line override lookup (region-specific key wins over global mode:route key)
  if (cleanRoute) {
    const regKey = `${vehicle.region}:${mode}:${cleanRoute}`;
    const modeKey = `${mode}:${cleanRoute}`;
    const ov =
      customOverrides?.[regKey] ??
      customOverrides?.[modeKey] ??
      DEFAULT_ROUTE_CONSIST_OVERRIDES[regKey] ??
      DEFAULT_ROUTE_CONSIST_OVERRIDES[modeKey];

    if (ov) {
      lengthMeters = ov.lengthMeters;
      carCount = ov.carCount;
      articulation = ov.articulation;
      if (ov.modelType) modelType = ov.modelType;
      if (ov.interCarGapMeters !== undefined) gap = ov.interCarGapMeters;
      if (ov.widthMeters !== undefined) widthMeters = ov.widthMeters;
      if (ov.heightMeters !== undefined) heightMeters = ov.heightMeters;
    } else if (
      mode === 'train' &&
      (/^(IC|S|PYO|HDM|PEND)/i.test(cleanRoute) ||
        (vehicle.asset.liveryId === 'finland_vr_train' && /\d/.test(cleanRoute)))
    ) {
      // Long-distance VR InterCity / Pendolino multi-coach consist (4 coupled 24.5m coaches = 101.6m)
      lengthMeters = 101.6;
      carCount = 4;
      articulation = 'multi_car';
      gap = 1.2;
    }
  }

  // 1. Explicit feed/fleet metadata takes highest precedence
  if (vehicle.asset.carCount !== undefined && Number.isFinite(vehicle.asset.carCount)) {
    carCount = Math.max(1, Math.min(16, Math.round(vehicle.asset.carCount)));
    if (vehicle.asset.lengthMeters === undefined) {
      // Scale total length proportionally by per-unit length rather than stretching a single box
      const defaultUnit =
        mode === 'train' ? 23.5 : mode === 'metro' ? 21.5 : mode === 'tram' ? 9.5 : 9.0;
      const defaultGap = carCount > 1 ? (gap > 0 ? gap : 1.0) : 0;
      lengthMeters = carCount * defaultUnit + (carCount - 1) * defaultGap;
    }
  }
  if (vehicle.asset.lengthMeters !== undefined && Number.isFinite(vehicle.asset.lengthMeters)) {
    lengthMeters = Math.max(6, Math.min(400, vehicle.asset.lengthMeters));
  }
  if (vehicle.asset.articulation) {
    articulation = vehicle.asset.articulation;
  } else if (carCount > 1 && articulation === 'rigid') {
    articulation = mode === 'bus' || mode === 'tram' ? 'articulated' : 'multi_car';
  }

  const segments = buildSegmentsForProfile(
    mode,
    modelType,
    lengthMeters,
    widthMeters,
    heightMeters,
    carCount,
    gap,
  );
  const cabOffsetMeters = Math.max(2.5, lengthMeters * 0.5 + 0.25);

  return {
    profileId: `${mode}:${modelType}:${carCount}:${Math.round(lengthMeters * 10)}`,
    modelType,
    lengthMeters,
    widthMeters,
    heightMeters,
    carCount: segments.length,
    articulation,
    interCarGapMeters: segments.length > 1 ? gap : 0,
    cabOffsetMeters,
    segments,
  };
}

/**
 * In `'battery_saver'` quality mode, collapse multi-car rail/tram consists into a single
 * clean lead car representation (capped to realistic single-car length, never stretched wildly)
 * to minimize per-frame matrix updates and GPU instance load on low-power mobile devices.
 */
export function resolveBatterySaverProfile(
  profile: VehiclePhysicalProfile,
): VehiclePhysicalProfile {
  if (profile.segments.length <= 1) return profile;
  const lead = profile.segments[0]!;
  // Keep realistic unit proportions (at most 1.25x single-unit length) instead of huge Z stretching
  const simplifiedLen = Math.min(profile.lengthMeters, lead.lengthMeters * 1.25);
  return {
    ...profile,
    profileId: `${profile.profileId}:bs`,
    lengthMeters: simplifiedLen,
    carCount: 1,
    interCarGapMeters: 0,
    cabOffsetMeters: simplifiedLen * 0.5 + 0.25,
    segments: [
      {
        ...lead,
        lengthMeters: simplifiedLen,
        centerOffsetMeters: 0,
        hasCouplerBehind: false,
      },
    ],
  };
}

export interface SampledSegmentPose {
  x: number;
  z: number;
  bearingDeg: number;
}

function compassBearingFromVec(dx: number, dz: number, fallbackDeg: number): number {
  if (Math.hypot(dx, dz) < 1e-4) return fallbackDeg;
  return ((Math.atan2(dx, -dz) * 180) / Math.PI + 360) % 360;
}

/**
 * Project `(anchorX, anchorZ)` onto `polyline` (matching segments within 68 deg of `bearingDeg`
 * and <= 20 m lateral distance) and walk signed arc-length `signedMeters` (+ forward, - backward)
 * to return both position and local tangent bearing.
 */
function sampleAlongAlignedPolyline(
  polyline: LocalPoint[],
  anchorX: number,
  anchorZ: number,
  anchorBearingDeg: number,
  offsetsMeters: number[],
): Array<SampledSegmentPose | null> | null {
  if (polyline.length < 2) return null;

  let bestSeg = -1;
  let bestT = 0;
  let bestDistSq = 20 * 20;

  for (let i = 0; i < polyline.length - 1; i++) {
    const a = polyline[i]!;
    const b = polyline[i + 1]!;
    const abx = b.x - a.x;
    const abz = b.z - a.z;
    const lenSq = abx * abx + abz * abz;
    if (lenSq < 1e-4) continue;

    const segBearing = compassBearingFromVec(abx, abz, anchorBearingDeg);
    if (Math.abs(shortestAngleDelta(anchorBearingDeg, segBearing)) > 68) {
      continue;
    }

    const t = Math.max(0, Math.min(1, ((anchorX - a.x) * abx + (anchorZ - a.z) * abz) / lenSq));
    const px = a.x + abx * t;
    const pz = a.z + abz * t;
    const dSq = (anchorX - px) * (anchorX - px) + (anchorZ - pz) * (anchorZ - pz);
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestSeg = i;
      bestT = t;
    }
  }

  if (bestSeg < 0) return null;

  // Build cumulative arc-length table only when a vehicle actually matches the polyline
  const cumLen = new Float64Array(polyline.length);
  for (let i = 1; i < polyline.length; i++) {
    const prev = polyline[i - 1]!;
    const curr = polyline[i]!;
    cumLen[i] = cumLen[i - 1]! + Math.hypot(curr.x - prev.x, curr.z - prev.z);
  }
  const totalPolyLen = cumLen[polyline.length - 1]!;
  if (totalPolyLen < 1) return null;

  const segStartLen = cumLen[bestSeg]!;
  const segLen = cumLen[bestSeg + 1]! - segStartLen;
  const anchorS = segStartLen + segLen * bestT;

  // Lateral offset from polyline centerline so parallel dual tracks / lanes stay preserved
  const a0 = polyline[bestSeg]!;
  const b0 = polyline[bestSeg + 1]!;
  const projX = a0.x + (b0.x - a0.x) * bestT;
  const projZ = a0.z + (b0.z - a0.z) * bestT;
  const latOffX = anchorX - projX;
  const latOffZ = anchorZ - projZ;

  return offsetsMeters.map((off) => {
    const targetS = anchorS + off;
    if (targetS < -2 || targetS > totalPolyLen + 2) return null;
    const clampedS = Math.max(0, Math.min(totalPolyLen, targetS));

    // Binary search segment containing clampedS
    let lo = 0;
    let hi = polyline.length - 2;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (cumLen[mid]! <= clampedS) lo = mid;
      else hi = mid - 1;
    }
    const sa = cumLen[lo]!;
    const sb = cumLen[lo + 1]!;
    const span = Math.max(1e-5, sb - sa);
    const localT = Math.max(0, Math.min(1, (clampedS - sa) / span));
    const pa = polyline[lo]!;
    const pb = polyline[lo + 1]!;
    const dx = pb.x - pa.x;
    const dz = pb.z - pa.z;
    return {
      x: pa.x + dx * localT + latOffX,
      z: pa.z + dz * localT + latOffZ,
      bearingDeg: compassBearingFromVec(dx, dz, anchorBearingDeg),
    };
  });
}

/**
 * Compute world-space `(x, z, bearingDeg)` for every car/module in a consist.
 *
 * - Uses curve tangents along `trackPolyline` (route geometry or live breadcrumb trail) when aligned.
 * - Clamps inter-car joint deflection (`maxJointDeg`) and enforces exact coupled spacing so cars
 *   never separate, overlap, or jackknife on sharp corners.
 * - Falls back cleanly to collinear spacing along `anchorBearingDeg` when straight or stationary.
 */
export function sampleConsistSegmentPoses(
  anchorX: number,
  anchorZ: number,
  anchorBearingDeg: number,
  profile: VehiclePhysicalProfile,
  worldScale: number,
  trackPolyline?: LocalPoint[] | null,
): SampledSegmentPose[] {
  const segs = profile.segments;
  if (segs.length <= 1) {
    return [{ x: anchorX, z: anchorZ, bearingDeg: anchorBearingDeg }];
  }

  const rad = (anchorBearingDeg * Math.PI) / 180;
  // Forward unit vector in Three.js local meter space (+X East, -Z North)
  const fwdX = Math.sin(rad);
  const fwdZ = -Math.cos(rad);

  const scaledOffsets = segs.map((s) => s.centerOffsetMeters * worldScale);
  const curveSamples =
    trackPolyline && trackPolyline.length >= 2
      ? sampleAlongAlignedPolyline(
          trackPolyline,
          anchorX,
          anchorZ,
          anchorBearingDeg,
          scaledOffsets,
        )
      : null;

  if (!curveSamples) {
    return scaledOffsets.map((off) => ({
      x: anchorX + fwdX * off,
      z: anchorZ + fwdZ * off,
      bearingDeg: anchorBearingDeg,
    }));
  }

  // Reconcile curve samples with strict coupling-distance & max-deflection clamps
  const maxJointDeg = profile.articulation === 'multi_car' ? 18 : 26;
  const out: SampledSegmentPose[] = new Array(segs.length);

  // Seed lead/nearest-to-center car first, then chain outward so coupling gaps stay exact
  let prevBearing = anchorBearingDeg;
  for (let i = 0; i < segs.length; i++) {
    const sample = curveSamples[i];
    const off = scaledOffsets[i]!;
    if (!sample) {
      if (i === 0) {
        out[i] = {
          x: anchorX + fwdX * off,
          z: anchorZ + fwdZ * off,
          bearingDeg: anchorBearingDeg,
        };
      } else {
        const prev = out[i - 1]!;
        const stepDist = scaledOffsets[i - 1]! - off;
        const pRad = (prev.bearingDeg * Math.PI) / 180;
        out[i] = {
          x: prev.x - Math.sin(pRad) * stepDist,
          z: prev.z + Math.cos(pRad) * stepDist,
          bearingDeg: prev.bearingDeg,
        };
      }
      prevBearing = out[i]!.bearingDeg;
      continue;
    }

    const rawDelta = shortestAngleDelta(prevBearing, sample.bearingDeg);
    const clampedDelta = Math.max(-maxJointDeg, Math.min(maxJointDeg, rawDelta));
    const clampedBearing = ((prevBearing + clampedDelta) % 360 + 360) % 360;

    if (i === 0) {
      out[i] = {
        x: sample.x,
        z: sample.z,
        bearingDeg: clampedBearing,
      };
    } else {
      const prev = out[i - 1]!;
      const desiredDist = Math.max(0.5, scaledOffsets[i - 1]! - off);
      const dx = sample.x - prev.x;
      const dz = sample.z - prev.z;
      const actualDist = Math.hypot(dx, dz);
      // If curve sample drifted > 18% from physical coupler spacing, pull back along clamped joint axis
      if (actualDist < desiredDist * 0.82 || actualDist > desiredDist * 1.18) {
        const avgRad = (((prev.bearingDeg + shortestAngleDelta(prev.bearingDeg, clampedBearing) * 0.5) * Math.PI) / 180);
        out[i] = {
          x: prev.x - Math.sin(avgRad) * desiredDist,
          z: prev.z + Math.cos(avgRad) * desiredDist,
          bearingDeg: clampedBearing,
        };
      } else {
        out[i] = {
          x: sample.x,
          z: sample.z,
          bearingDeg: clampedBearing,
        };
      }
    }
    prevBearing = clampedBearing;
  }

  return out;
}
