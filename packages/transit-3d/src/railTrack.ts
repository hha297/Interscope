import * as THREE from 'three';
import { shortestAngleDelta, type TransportMode } from '@interscope/shared-types';

export interface LocalPoint {
  x: number;
  z: number;
}

const RAIL_MODES = new Set<TransportMode>(['tram', 'train', 'metro']);

/**
 * Deduplicate points closer than 0.8 m and replace sharp polyline corners (> 8 deg)
 * with quadratic Bezier fillet arcs clamped to the adjacent segment lengths so
 * curves remain C1 smooth and stay strictly inside the street corner hull.
 */
export function smoothCorridorPolyline(
  points: LocalPoint[],
  maxFilletRadiusMeters = 12,
): LocalPoint[] {
  if (points.length < 2) return points.slice();

  const deduped: LocalPoint[] = [points[0]!];
  for (let i = 1; i < points.length; i++) {
    const prev = deduped[deduped.length - 1]!;
    const curr = points[i]!;
    if (Math.hypot(curr.x - prev.x, curr.z - prev.z) >= 0.8) {
      deduped.push(curr);
    }
  }
  if (deduped.length < 3) return deduped;

  const out: LocalPoint[] = [deduped[0]!];
  const minTurnRad = (8 * Math.PI) / 180;

  for (let i = 1; i < deduped.length - 1; i++) {
    const pPrev = deduped[i - 1]!;
    const pCurr = deduped[i]!;
    const pNext = deduped[i + 1]!;

    const vx1 = pCurr.x - pPrev.x;
    const vz1 = pCurr.z - pPrev.z;
    const vx2 = pNext.x - pCurr.x;
    const vz2 = pNext.z - pCurr.z;

    const len1 = Math.hypot(vx1, vz1);
    const len2 = Math.hypot(vx2, vz2);
    if (len1 < 0.5 || len2 < 0.5) {
      out.push(pCurr);
      continue;
    }

    const ux1 = vx1 / len1;
    const uz1 = vz1 / len1;
    const ux2 = vx2 / len2;
    const uz2 = vz2 / len2;

    const dot = Math.max(-1, Math.min(1, ux1 * ux2 + uz1 * uz2));
    const turnAngle = Math.acos(dot);
    if (!Number.isFinite(turnAngle) || turnAngle < minTurnRad) {
      out.push(pCurr);
      continue;
    }

    const offset = Math.min(maxFilletRadiusMeters, 0.42 * len1, 0.42 * len2);
    if (offset < 0.6) {
      out.push(pCurr);
      continue;
    }

    const entry: LocalPoint = {
      x: pCurr.x - ux1 * offset,
      z: pCurr.z - uz1 * offset,
    };
    const exit: LocalPoint = {
      x: pCurr.x + ux2 * offset,
      z: pCurr.z + uz2 * offset,
    };

    // Avoid duplicating entry if identical to last pushed point
    const lastOut = out[out.length - 1]!;
    if (Math.hypot(entry.x - lastOut.x, entry.z - lastOut.z) >= 0.25) {
      out.push(entry);
    }

    const subdivisions = Math.max(4, Math.min(7, Math.round((turnAngle / Math.PI) * 9) + 3));
    for (let s = 1; s < subdivisions; s++) {
      const t = s / subdivisions;
      const mt = 1 - t;
      out.push({
        x: mt * mt * entry.x + 2 * mt * t * pCurr.x + t * t * exit.x,
        z: mt * mt * entry.z + 2 * mt * t * pCurr.z + t * t * exit.z,
      });
    }
    out.push(exit);
  }

  const last = deduped[deduped.length - 1]!;
  const tail = out[out.length - 1]!;
  if (Math.hypot(last.x - tail.x, last.z - tail.z) >= 0.25) {
    out.push(last);
  }

  return out;
}

/**
 * Smooth a `[lon, lat]` route polyline in local equirectangular meter space
 * so 2D route lines also curve cleanly around street corners.
 */
export function smoothGeoPolyline(
  coords: Array<[number, number]>,
  maxFilletRadiusMeters = 12,
): Array<[number, number]> {
  if (coords.length < 3) return coords.slice();

  let sumLat = 0;
  let sumLon = 0;
  for (const [lon, lat] of coords) {
    sumLon += lon;
    sumLat += lat;
  }
  const lat0 = sumLat / coords.length;
  const lon0 = sumLon / coords.length;
  const metersPerLat = 111_320;
  const metersPerLon = Math.max(10_000, 111_320 * Math.cos((lat0 * Math.PI) / 180));

  const local: LocalPoint[] = coords.map(([lon, lat]) => ({
    x: (lon - lon0) * metersPerLon,
    z: -(lat - lat0) * metersPerLat,
  }));

  const smoothed = smoothCorridorPolyline(local, maxFilletRadiusMeters);
  return smoothed.map((p) => [
    lon0 + p.x / metersPerLon,
    lat0 - p.z / metersPerLat,
  ]);
}

function segmentCompassBearingDeg(ax: number, az: number, bx: number, bz: number): number {
  // Local space: +X East, -Z North
  const dx = bx - ax;
  const dz = bz - az;
  const rad = Math.atan2(dx, -dz);
  return ((rad * 180) / Math.PI + 360) % 360;
}

/**
 * Sample the forward compass bearing (`0..360`) `lookAheadMeters` ahead of `(x, z)`
 * along `points`. Returns `null` if the vehicle is > 24 m off-route or if the matched
 * segment faces > 75 deg away from `currentBearingDeg` (prevents opposite-loop flips).
 */
export function sampleRouteAheadBearing(
  points: LocalPoint[],
  x: number,
  z: number,
  currentBearingDeg: number,
  lookAheadMeters: number,
): number | null {
  if (points.length < 2) return null;

  let bestSegIdx = -1;
  let bestT = 0;
  let bestDistSq = 24 * 24;

  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]!;
    const b = points[i + 1]!;
    const abx = b.x - a.x;
    const abz = b.z - a.z;
    const lenSq = abx * abx + abz * abz;
    if (lenSq < 1e-4) continue;

    const segBearing = segmentCompassBearingDeg(a.x, a.z, b.x, b.z);
    if (Math.abs(shortestAngleDelta(currentBearingDeg, segBearing)) > 75) {
      continue;
    }

    const t = Math.max(0, Math.min(1, ((x - a.x) * abx + (z - a.z) * abz) / lenSq));
    const px = a.x + abx * t;
    const pz = a.z + abz * t;
    const distSq = (x - px) * (x - px) + (z - pz) * (z - pz);
    if (distSq < bestDistSq) {
      bestDistSq = distSq;
      bestSegIdx = i;
      bestT = t;
    }
  }

  if (bestSegIdx < 0) return null;

  const startA = points[bestSegIdx]!;
  const startB = points[bestSegIdx + 1]!;
  let currX = startA.x + (startB.x - startA.x) * bestT;
  let currZ = startA.z + (startB.z - startA.z) * bestT;
  const originX = currX;
  const originZ = currZ;

  let remaining = Math.max(2, lookAheadMeters);
  for (let i = bestSegIdx; i < points.length - 1; i++) {
    const segEnd = points[i + 1]!;
    const dx = segEnd.x - currX;
    const dz = segEnd.z - currZ;
    const segRem = Math.hypot(dx, dz);
    if (segRem >= remaining && segRem > 1e-4) {
      const ratio = remaining / segRem;
      const targetX = currX + dx * ratio;
      const targetZ = currZ + dz * ratio;
      return segmentCompassBearingDeg(originX, originZ, targetX, targetZ);
    }
    remaining -= segRem;
    currX = segEnd.x;
    currZ = segEnd.z;
  }

  if (Math.hypot(currX - originX, currZ - originZ) >= 1) {
    return segmentCompassBearingDeg(originX, originZ, currX, currZ);
  }
  return segmentCompassBearingDeg(startA.x, startA.z, startB.x, startB.z);
}

function createTrackBedTexture(darkMode: boolean): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = darkMode ? '#181C22' : '#252A30';
  ctx.fillRect(0, 0, 64, 64);

  // Subtle grooved paver / sleeper bands along V
  ctx.fillStyle = darkMode ? '#222831' : '#313740';
  ctx.fillRect(0, 6, 64, 10);
  ctx.fillRect(0, 38, 64, 10);

  // Subtle ballast / paver edge shadow
  ctx.fillStyle = darkMode ? '#10141A' : '#1B1F24';
  ctx.fillRect(0, 0, 4, 64);
  ctx.fillRect(60, 0, 4, 64);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Compute per-vertex right-hand unit normals `(nx, nz)` along a polyline in the XZ plane.
 */
function computePolylineNormals(points: LocalPoint[]): Array<{ nx: number; nz: number; cumDist: number }> {
  const result: Array<{ nx: number; nz: number; cumDist: number }> = [];
  let cumDist = 0;

  for (let i = 0; i < points.length; i++) {
    if (i > 0) {
      cumDist += Math.hypot(points[i]!.x - points[i - 1]!.x, points[i]!.z - points[i - 1]!.z);
    }
    const pPrev = points[Math.max(0, i - 1)]!;
    const pNext = points[Math.min(points.length - 1, i + 1)]!;
    let tx = pNext.x - pPrev.x;
    let tz = pNext.z - pPrev.z;
    const tLen = Math.hypot(tx, tz);
    if (tLen < 1e-4) {
      tx = 0;
      tz = -1;
    } else {
      tx /= tLen;
      tz /= tLen;
    }
    // Right-hand perpendicular in XZ: (-tz, tx)
    result.push({ nx: -tz, nz: tx, cumDist });
  }
  return result;
}

function buildFlatRibbonGeometry(
  points: LocalPoint[],
  normals: Array<{ nx: number; nz: number; cumDist: number }>,
  offsetLeft: number,
  offsetRight: number,
  y: number,
  uvRepeatMeters = 1.6,
): THREE.BufferGeometry {
  const count = points.length;
  const positions = new Float32Array(count * 2 * 3);
  const normArr = new Float32Array(count * 2 * 3);
  const uvs = new Float32Array(count * 2 * 2);
  const indices: number[] = [];

  for (let i = 0; i < count; i++) {
    const p = points[i]!;
    const n = normals[i]!;
    const vi = i * 2;

    positions[vi * 3 + 0] = p.x + n.nx * offsetLeft;
    positions[vi * 3 + 1] = y;
    positions[vi * 3 + 2] = p.z + n.nz * offsetLeft;

    positions[(vi + 1) * 3 + 0] = p.x + n.nx * offsetRight;
    positions[(vi + 1) * 3 + 1] = y;
    positions[(vi + 1) * 3 + 2] = p.z + n.nz * offsetRight;

    normArr[vi * 3 + 1] = 1;
    normArr[(vi + 1) * 3 + 1] = 1;

    const v = n.cumDist / uvRepeatMeters;
    uvs[vi * 2 + 0] = 0;
    uvs[vi * 2 + 1] = v;
    uvs[(vi + 1) * 2 + 0] = 1;
    uvs[(vi + 1) * 2 + 1] = v;

    if (i < count - 1) {
      const a = vi;
      const b = vi + 1;
      const c = vi + 2;
      const d = vi + 3;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normArr, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/**
 * Build a raised 3-sided steel rail profile (inner web + top crown + outer web)
 * centered at lateral `centerOffset` from the centerline.
 */
function buildRaisedRailGeometry(
  points: LocalPoint[],
  normals: Array<{ nx: number; nz: number; cumDist: number }>,
  centerOffset: number,
  halfCrownWidth: number,
  yBase: number,
  yTop: number,
): THREE.BufferGeometry {
  const count = points.length;
  // 4 vertices per cross-section: outer-bottom, outer-top, inner-top, inner-bottom
  const positions = new Float32Array(count * 4 * 3);
  const indices: number[] = [];

  const leftOff = centerOffset - halfCrownWidth;
  const rightOff = centerOffset + halfCrownWidth;

  for (let i = 0; i < count; i++) {
    const p = points[i]!;
    const n = normals[i]!;
    const base = i * 4;

    const lx = p.x + n.nx * leftOff;
    const lz = p.z + n.nz * leftOff;
    const rx = p.x + n.nx * rightOff;
    const rz = p.z + n.nz * rightOff;

    // 0: left-bottom
    positions[(base + 0) * 3 + 0] = lx;
    positions[(base + 0) * 3 + 1] = yBase;
    positions[(base + 0) * 3 + 2] = lz;
    // 1: left-top
    positions[(base + 1) * 3 + 0] = lx;
    positions[(base + 1) * 3 + 1] = yTop;
    positions[(base + 1) * 3 + 2] = lz;
    // 2: right-top
    positions[(base + 2) * 3 + 0] = rx;
    positions[(base + 2) * 3 + 1] = yTop;
    positions[(base + 2) * 3 + 2] = rz;
    // 3: right-bottom
    positions[(base + 3) * 3 + 0] = rx;
    positions[(base + 3) * 3 + 1] = yBase;
    positions[(base + 3) * 3 + 2] = rz;

    if (i < count - 1) {
      const next = base + 4;
      // Left web
      indices.push(base + 0, next + 0, base + 1, base + 1, next + 0, next + 1);
      // Top crown
      indices.push(base + 1, next + 1, base + 2, base + 2, next + 1, next + 2);
      // Right web
      indices.push(base + 2, next + 2, base + 3, base + 3, next + 2, next + 3);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Manages the 3D dual-rail tram/train track (or subtle road corridor guide for buses)
 * rendered just above street level (`y = 0.028–0.062`) during Follow/POV mode.
 */
export class CorridorTrackManager {
  private readonly group = new THREE.Group();
  private readonly scene: THREE.Scene;
  private geometries: THREE.BufferGeometry[] = [];
  private materials: THREE.Material[] = [];
  private textures: THREE.Texture[] = [];
  private signature = '';
  private active = false;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.group.frustumCulled = false;
    this.group.visible = false;
    this.scene.add(this.group);
  }

  updateRoute(
    points: LocalPoint[],
    mode: TransportMode,
    routeColor: string,
    darkMode: boolean,
  ): void {
    if (points.length < 2) {
      this.clear();
      return;
    }

    const first = points[0]!;
    const last = points[points.length - 1]!;
    const sig = `${points.length}:${first.x.toFixed(1)},${first.z.toFixed(1)}:${last.x.toFixed(1)},${last.z.toFixed(1)}:${mode}:${routeColor}:${darkMode ? 1 : 0}`;
    if (sig === this.signature && this.active) {
      return;
    }

    this.clear();
    this.signature = sig;
    this.active = true;

    const normals = computePolylineNormals(points);

    if (RAIL_MODES.has(mode)) {
      const bedHalfW = mode === 'tram' ? 0.79 : 1.075;
      const halfGauge = mode === 'tram' ? 0.54 : 0.72;

      const bedGeo = buildFlatRibbonGeometry(points, normals, -bedHalfW, bedHalfW, 0.018, 1.4);
      const bedTex = createTrackBedTexture(darkMode);
      const bedMat = new THREE.MeshStandardMaterial({
        color: bedTex ? '#ffffff' : darkMode ? '#181C22' : '#252A30',
        map: bedTex ?? null,
        roughness: 0.92,
        metalness: 0.05,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      });

      const railMat = new THREE.MeshStandardMaterial({
        color: darkMode ? '#B8C4D0' : '#D0D8E0',
        metalness: 0.78,
        roughness: 0.26,
        side: THREE.DoubleSide,
      });
      const leftRailGeo = buildRaisedRailGeometry(points, normals, -halfGauge, 0.05, 0.02, 0.046);
      const rightRailGeo = buildRaisedRailGeometry(points, normals, halfGauge, 0.05, 0.02, 0.046);

      const accentGeo = buildFlatRibbonGeometry(points, normals, -0.12, 0.12, 0.026, 2.0);
      const accentMat = new THREE.MeshBasicMaterial({
        color: routeColor,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
        side: THREE.DoubleSide,
      });

      for (const [geo, mat, order] of [
        [bedGeo, bedMat, 1],
        [leftRailGeo, railMat, 2],
        [rightRailGeo, railMat, 2],
        [accentGeo, accentMat, 2],
      ] as const) {
        const mesh = new THREE.Mesh(geo, mat);
        mesh.frustumCulled = false;
        mesh.renderOrder = order;
        this.group.add(mesh);
      }

      this.geometries.push(bedGeo, leftRailGeo, rightRailGeo, accentGeo);
      this.materials.push(bedMat, railMat, accentMat);
      if (bedTex) this.textures.push(bedTex);
    } else {
      const corridorGeo = buildFlatRibbonGeometry(points, normals, -0.925, 0.925, 0.02, 2.0);
      const corridorMat = new THREE.MeshBasicMaterial({
        color: darkMode ? '#1F2937' : '#2D343D',
        transparent: true,
        opacity: 0.26,
        depthWrite: false,
        side: THREE.DoubleSide,
      });

      const centerGeo = buildFlatRibbonGeometry(points, normals, -0.18, 0.18, 0.032, 2.0);
      const centerMat = new THREE.MeshBasicMaterial({
        color: routeColor,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
        side: THREE.DoubleSide,
      });

      for (const [geo, mat, order] of [
        [corridorGeo, corridorMat, 1],
        [centerGeo, centerMat, 2],
      ] as const) {
        const mesh = new THREE.Mesh(geo, mat);
        mesh.frustumCulled = false;
        mesh.renderOrder = order;
        this.group.add(mesh);
      }

      this.geometries.push(corridorGeo, centerGeo);
      this.materials.push(corridorMat, centerMat);
    }
  }

  hasTrack(): boolean {
    return this.active;
  }

  setVisible(visible: boolean): void {
    this.group.visible = visible && this.active;
  }

  clear(): void {
    this.group.visible = false;
    this.group.clear();
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
    for (const t of this.textures) t.dispose();
    this.geometries = [];
    this.materials = [];
    this.textures = [];
    this.signature = '';
    this.active = false;
  }

  dispose(): void {
    this.clear();
    this.scene.remove(this.group);
  }
}
