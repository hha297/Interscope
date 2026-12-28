import type { BBox, TransportMode, TunnelZone, UnifiedVehicle, VehicleLevel } from './index.js';

/**
 * Normalize bearing into [0, 360) range, or return null if invalid.
 */
export function normalizeBearing(bearing: number | null | undefined): number | null {
  if (bearing === null || bearing === undefined || !Number.isFinite(bearing)) {
    return null;
  }
  const normalized = ((bearing % 360) + 360) % 360;
  return normalized;
}

/**
 * Shortest angular delta from `fromDeg` to `toDeg` in [-180, 180].
 */
export function shortestAngleDelta(fromDeg: number, toDeg: number): number {
  const diff = ((toDeg - fromDeg + 540) % 360) - 180;
  return diff;
}

/**
 * Linearly interpolate angle using the shortest arc.
 */
export function lerpBearing(fromDeg: number, toDeg: number, t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return normalizeBearing(fromDeg + shortestAngleDelta(fromDeg, toDeg) * clamped) ?? 0;
}

/**
 * Check whether a geographic coordinate is valid.
 */
export function isValidCoordinate(lat: number, lon: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= -90 &&
    lat <= 90 &&
    lon >= -180 &&
    lon <= 180
  );
}

/**
 * Check if a point lies inside a [minLon, minLat, maxLon, maxLat] bounding box.
 */
export function isPointInBBox(lat: number, lon: number, bbox: BBox): boolean {
  const [minLon, minLat, maxLon, maxLat] = bbox;
  return lon >= minLon && lon <= maxLon && lat >= minLat && lat <= maxLat;
}

/**
 * Haversine distance between two WGS84 points in meters.
 */
export function haversineDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Compute initial bearing (0..360 deg) from point 1 to point 2.
 */
export function computeBearing(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const toDeg = (rad: number) => (rad * 180) / Math.PI;
  const phi1 = toRad(lat1);
  const phi2 = toRad(lat2);
  const lambda = toRad(lon2 - lon1);
  const y = Math.sin(lambda) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(lambda);
  return ((toDeg(Math.atan2(y, x)) % 360) + 360) % 360;
}

/**
 * Move a coordinate forward along a bearing by a given distance in meters.
 */
export function destinationPoint(
  lat: number,
  lon: number,
  bearingDeg: number,
  distanceMeters: number,
): { lat: number; lon: number } {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const toDeg = (rad: number) => (rad * 180) / Math.PI;
  const delta = distanceMeters / R;
  const theta = toRad(bearingDeg);
  const phi1 = toRad(lat);
  const lambda1 = toRad(lon);

  const sinPhi2 =
    Math.sin(phi1) * Math.cos(delta) + Math.cos(phi1) * Math.sin(delta) * Math.cos(theta);
  const phi2 = Math.asin(sinPhi2);
  const y = Math.sin(theta) * Math.sin(delta) * Math.cos(phi1);
  const x = Math.cos(delta) - Math.sin(phi1) * Math.sin(phi2);
  const lambda2 = lambda1 + Math.atan2(y, x);

  return {
    lat: toDeg(phi2),
    lon: ((toDeg(lambda2) + 540) % 360) - 180,
  };
}

/**
 * Parse a comma-separated bbox query string "minLon,minLat,maxLon,maxLat".
 */
export function parseBBoxParam(raw: string | undefined): BBox | null {
  if (!raw) return null;
  const parts = raw.split(',').map((p) => Number(p.trim()));
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) {
    return null;
  }
  const [minLon, minLat, maxLon, maxLat] = parts as [number, number, number, number];
  if (
    minLon < -180 ||
    maxLon > 180 ||
    minLat < -90 ||
    maxLat > 90 ||
    minLon > maxLon ||
    minLat > maxLat
  ) {
    return null;
  }
  return [minLon, minLat, maxLon, maxLat];
}

/**
 * Ray-casting point-in-polygon test. Ring is an array of [lon, lat] pairs.
 */
export function isPointInPolygon(lat: number, lon: number, ring: ReadonlyArray<readonly [number, number]>): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]!;
    const [xj, yj] = ring[j]!;
    const intersects = yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

/**
 * Infer the vehicle level from known tunnel geometry for the vehicle's mode.
 * Vehicles outside every tunnel zone (or of modes without tunnels) are `surface`.
 */
export function classifyVehicleLevel(
  mode: TransportMode,
  lat: number,
  lon: number,
  zones: ReadonlyArray<TunnelZone>,
): VehicleLevel {
  for (const zone of zones) {
    if (!zone.modes.includes(mode)) continue;
    if (isPointInPolygon(lat, lon, zone.polygon)) return 'underground';
  }
  return 'surface';
}

/**
 * Parse an ISO-8601 duration (e.g. `P0Y0M0DT0H0M35.000S`, `-PT88S`, `PT1M5S`) into seconds.
 * Returns null when the value is missing or malformed.
 */
export function parseIsoDurationSeconds(value: string | null | undefined): number | null {
  if (!value) return null;
  const match = /^(-)?P(?:(\d+(?:\.\d+)?)Y)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?)?$/.exec(
    value.trim(),
  );
  if (!match) return null;
  const [, sign, y, mo, d, h, mi, s] = match;
  const total =
    Number(y ?? 0) * 31_536_000 +
    Number(mo ?? 0) * 2_592_000 +
    Number(d ?? 0) * 86_400 +
    Number(h ?? 0) * 3_600 +
    Number(mi ?? 0) * 60 +
    Number(s ?? 0);
  if (!Number.isFinite(total)) return null;
  return Math.round(sign ? -total : total);
}

/**
 * Compute vehicle freshness status from the age of its position.
 *
 * The age is measured from the older of `timestamp` (when the source recorded the position)
 * and `lastSeen` (when we received it). Polled feeds frequently republish old positions, so
 * using only the receive time would wrongly present an old position as live.
 */
export function evaluateVehicleFreshness(
  vehicle: Pick<UnifiedVehicle, 'lastSeen' | 'delaySeconds'> & Partial<Pick<UnifiedVehicle, 'timestamp'>>,
  nowMs: number,
  staleAfterMs: number,
  expiredAfterMs: number,
): 'live' | 'delayed' | 'stale' | 'offline' {
  const lastSeenMs = Date.parse(vehicle.lastSeen);
  if (!Number.isFinite(lastSeenMs)) return 'offline';
  const sourceMs = vehicle.timestamp ? Date.parse(vehicle.timestamp) : Number.NaN;
  const basisMs = Number.isFinite(sourceMs) ? Math.min(sourceMs, lastSeenMs) : lastSeenMs;
  const ageMs = nowMs - basisMs;
  if (ageMs >= expiredAfterMs) return 'offline';
  if (ageMs >= staleAfterMs) return 'stale';
  if (vehicle.delaySeconds !== null && vehicle.delaySeconds >= 180) return 'delayed';
  return 'live';
}
