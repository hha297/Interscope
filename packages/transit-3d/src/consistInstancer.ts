import * as THREE from 'three';
import type { ConsistSegmentRole } from './consist.js';

interface PartBox {
  geo: THREE.BufferGeometry;
  colorHex?: number; // undefined = primary livery mesh; number = vertex-colored trim mesh
}

interface RoleTemplate {
  refW: number;
  refH: number;
  refL: number;
  primaryGeo: THREE.BufferGeometry;
  trimGeo: THREE.BufferGeometry;
}

interface RolePool {
  primaryOpaque: THREE.InstancedMesh;
  trimOpaque: THREE.InstancedMesh;
  primaryGhost: THREE.InstancedMesh;
  trimGhost: THREE.InstancedMesh;
  capOpaque: number;
  capGhost: number;
  countOpaque: number;
  countGhost: number;
}

export const ROLE_REF_DIMENSIONS: Record<
  ConsistSegmentRole,
  { w: number; h: number; l: number }
> = {
  bus_rigid: { w: 2.55, h: 3.15, l: 12.2 },
  bus_double_decker: { w: 2.55, h: 4.3, l: 11.4 },
  bus_art_front: { w: 2.55, h: 3.15, l: 10.1 },
  bus_art_rear: { w: 2.55, h: 3.15, l: 7.8 },
  tram_front: { w: 2.42, h: 3.4, l: 9.6 },
  tram_mid: { w: 2.42, h: 3.4, l: 9.0 },
  tram_rear: { w: 2.42, h: 3.4, l: 9.6 },
  metro_cab_front: { w: 3.2, h: 3.7, l: 21.5 },
  metro_mid: { w: 3.2, h: 3.7, l: 21.5 },
  metro_cab_rear: { w: 3.2, h: 3.7, l: 21.5 },
  train_cab_front: { w: 3.12, h: 4.15, l: 22.0 },
  train_mid: { w: 3.12, h: 4.15, l: 22.0 },
  train_cab_rear: { w: 3.12, h: 4.15, l: 22.0 },
  ferry_hull: { w: 9.0, h: 6.5, l: 33.0 },
};

const COL_WHITE = 0xf8fafc;
const COL_GLASS = 0x1b2836;
const COL_DARK = 0x1e2329;
const COL_HEADLIGHT = 0xfff6cc;
const COL_TAILLIGHT = 0xe53935;

/**
 * Self-contained non-indexed BufferGeometry merger with optional per-part vertex colors.
 * Zero external JSM subpath imports so it works identically in Next.js, Vite, Vitest, and Metro.
 */
function mergeParts(parts: Array<{ geo: THREE.BufferGeometry; colorHex?: number }>, withColor: boolean): THREE.BufferGeometry {
  const nonIndexed = parts.map((p) => ({
    geo: p.geo.index ? p.geo.toNonIndexed() : p.geo,
    colorHex: p.colorHex ?? 0xffffff,
  }));

  let totalVerts = 0;
  for (const p of nonIndexed) {
    const pos = p.geo.getAttribute('position');
    if (pos) totalVerts += pos.count;
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const colors = withColor ? new Float32Array(totalVerts * 3) : null;
  const tmpColor = new THREE.Color();

  let offset = 0;
  for (const p of nonIndexed) {
    const pos = p.geo.getAttribute('position');
    const norm = p.geo.getAttribute('normal');
    if (!pos) continue;
    positions.set(pos.array as Float32Array, offset * 3);
    if (norm) {
      normals.set(norm.array as Float32Array, offset * 3);
    }
    if (colors) {
      tmpColor.setHex(p.colorHex);
      for (let i = 0; i < pos.count; i++) {
        colors[(offset + i) * 3] = tmpColor.r;
        colors[(offset + i) * 3 + 1] = tmpColor.g;
        colors[(offset + i) * 3 + 2] = tmpColor.b;
      }
    }
    offset += pos.count;
    // Dispose temporary non-indexed clone
    p.geo.dispose();
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  if (colors) {
    out.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }
  return out;
}

function makeTranslatedBox(
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  rotX = 0,
): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rotX !== 0) g.rotateX(rotX);
  g.translate(x, y, z);
  return g;
}

function makeWheel(x: number, y: number, z: number): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(0.46, 0.46, 0.34, 10);
  g.rotateZ(Math.PI / 2);
  g.translate(x, y, z);
  return g;
}

function addHeadlights(parts: PartBox[], halfW: number, frontZ: number, y: number): void {
  const lx = halfW * 0.68;
  parts.push({ geo: makeTranslatedBox(0.42, 0.22, 0.12, -lx, y, frontZ - 0.03), colorHex: COL_HEADLIGHT });
  parts.push({ geo: makeTranslatedBox(0.42, 0.22, 0.12, lx, y, frontZ - 0.03), colorHex: COL_HEADLIGHT });
}

function addTaillights(parts: PartBox[], halfW: number, rearZ: number, y: number): void {
  const lx = halfW * 0.68;
  parts.push({ geo: makeTranslatedBox(0.42, 0.22, 0.12, -lx, y, rearZ + 0.03), colorHex: COL_TAILLIGHT });
  parts.push({ geo: makeTranslatedBox(0.42, 0.22, 0.12, lx, y, rearZ + 0.03), colorHex: COL_TAILLIGHT });
}

function addPantograph(parts: PartBox[], roofY: number, z = 0): void {
  parts.push({ geo: makeTranslatedBox(0.9, 0.14, 1.3, 0, roofY + 0.07, z), colorHex: COL_DARK });
  parts.push({ geo: makeTranslatedBox(0.1, 0.1, 1.4, 0, roofY + 0.42, z + 0.2, -0.45), colorHex: COL_DARK });
  parts.push({ geo: makeTranslatedBox(0.1, 0.1, 1.4, 0, roofY + 0.9, z + 0.2, 0.45), colorHex: COL_DARK });
  parts.push({ geo: makeTranslatedBox(1.45, 0.09, 0.16, 0, roofY + 1.2, z - 0.28), colorHex: COL_DARK });
}

function buildRoleTemplate(role: ConsistSegmentRole): RoleTemplate {
  const { w, h, l } = ROLE_REF_DIMENSIONS[role];
  const prim: PartBox[] = [];
  const trim: PartBox[] = [];

  if (role === 'bus_rigid' || role === 'bus_art_front' || role === 'bus_art_rear') {
    const c = 0.42;
    prim.push({ geo: makeTranslatedBox(w, h * 0.44, l, 0, c + h * 0.22, 0) });
    trim.push({
      geo: makeTranslatedBox(w * 0.97, h * 0.34, l * 0.96, 0, c + h * 0.6, role === 'bus_art_rear' ? 0 : -0.08),
      colorHex: COL_GLASS,
    });
    trim.push({ geo: makeTranslatedBox(w * 0.96, h * 0.14, l * 0.97, 0, c + h * 0.84, 0), colorHex: COL_WHITE });
    trim.push({ geo: makeTranslatedBox(w * 0.56, 0.26, Math.min(2.8, l * 0.3), 0, c + h * 0.93, 0.2), colorHex: COL_WHITE });

    const wheelZs =
      role === 'bus_rigid'
        ? [-l * 0.31, l * 0.29]
        : role === 'bus_art_front'
          ? [-l * 0.28, l * 0.28]
          : [l * 0.18];
    for (const wz of wheelZs) {
      trim.push({ geo: makeWheel(-w * 0.44, 0.46, wz), colorHex: COL_DARK });
      trim.push({ geo: makeWheel(w * 0.44, 0.46, wz), colorHex: COL_DARK });
    }
    if (role === 'bus_art_front') {
      // Accordion bellows joint extending neatly toward rear trailer
      trim.push({ geo: makeTranslatedBox(w * 0.9, h * 0.8, 0.82, 0, c + h * 0.43, l * 0.5 + 0.34), colorHex: COL_DARK });
    }
    if (role !== 'bus_art_rear') addHeadlights(trim, w * 0.5, -l * 0.5, c + 0.42);
    if (role !== 'bus_art_front') addTaillights(trim, w * 0.5, l * 0.5, c + 0.42);
  } else if (role === 'bus_double_decker') {
    const c = 0.42;
    prim.push({ geo: makeTranslatedBox(w, h * 0.25, l, 0, c + h * 0.125, 0) });
    trim.push({ geo: makeTranslatedBox(w * 0.97, h * 0.19, l * 0.96, 0, c + h * 0.34, -0.06), colorHex: COL_GLASS });
    trim.push({ geo: makeTranslatedBox(w, h * 0.13, l * 0.98, 0, c + h * 0.5, 0), colorHex: COL_WHITE });
    trim.push({ geo: makeTranslatedBox(w * 0.97, h * 0.21, l * 0.95, 0, c + h * 0.68, -0.04), colorHex: COL_GLASS });
    prim.push({ geo: makeTranslatedBox(w * 0.96, h * 0.12, l * 0.96, 0, c + h * 0.85, 0) });
    for (const wz of [-l * 0.31, l * 0.3]) {
      trim.push({ geo: makeWheel(-w * 0.44, 0.46, wz), colorHex: COL_DARK });
      trim.push({ geo: makeWheel(w * 0.44, 0.46, wz), colorHex: COL_DARK });
    }
    addHeadlights(trim, w * 0.5, -l * 0.5, c + 0.4);
    addTaillights(trim, w * 0.5, l * 0.5, c + 0.4);
  } else if (role === 'tram_front' || role === 'tram_mid' || role === 'tram_rear') {
    const c = 0.28;
    trim.push({ geo: makeTranslatedBox(w * 0.84, 0.34, l * 0.9, 0, c, 0), colorHex: COL_DARK });
    prim.push({ geo: makeTranslatedBox(w, h * 0.39, l, 0, c + h * 0.22, 0) });
    trim.push({ geo: makeTranslatedBox(w * 0.97, h * 0.36, l * 0.96, 0, c + h * 0.59, 0), colorHex: COL_GLASS });
    trim.push({ geo: makeTranslatedBox(w * 0.94, h * 0.14, l * 0.96, 0, c + h * 0.84, 0), colorHex: COL_WHITE });

    if (role !== 'tram_rear') {
      // Articulation accordion joint behind front & mid tram modules
      trim.push({ geo: makeTranslatedBox(w * 0.88, h * 0.78, 0.72, 0, c + h * 0.44, l * 0.5 + 0.28), colorHex: COL_DARK });
    }
    if (role === 'tram_mid') {
      addPantograph(trim, c + h * 0.91, 0);
    }
    if (role === 'tram_front') addHeadlights(trim, w * 0.48, -l * 0.5, c + 0.48);
    if (role === 'tram_rear') addTaillights(trim, w * 0.48, l * 0.5, c + 0.48);
  } else if (role === 'metro_cab_front' || role === 'metro_mid' || role === 'metro_cab_rear') {
    const c = 0.36;
    trim.push({ geo: makeTranslatedBox(w * 0.88, 0.42, l * 0.92, 0, c * 0.8, 0), colorHex: COL_DARK });
    prim.push({ geo: makeTranslatedBox(w, h * 0.42, l, 0, c + h * 0.21, 0) });
    trim.push({ geo: makeTranslatedBox(w * 0.99, 0.16, l * 0.98, 0, c + h * 0.39, 0), colorHex: COL_WHITE });
    trim.push({ geo: makeTranslatedBox(w * 0.98, h * 0.32, l * 0.96, 0, c + h * 0.58, 0), colorHex: COL_GLASS });
    prim.push({ geo: makeTranslatedBox(w * 0.95, h * 0.16, l * 0.96, 0, c + h * 0.82, 0) });

    if (role !== 'metro_cab_rear') {
      trim.push({ geo: makeTranslatedBox(w * 0.8, h * 0.7, 0.95, 0, c + h * 0.42, l * 0.5 + 0.4), colorHex: COL_DARK });
    }
    if (role === 'metro_cab_front') addHeadlights(trim, w * 0.48, -l * 0.5, c + 0.55);
    if (role === 'metro_cab_rear') addTaillights(trim, w * 0.48, l * 0.5, c + 0.55);
  } else if (role === 'train_cab_front' || role === 'train_mid' || role === 'train_cab_rear') {
    const c = 0.45;
    const hasFrontNose = role === 'train_cab_front';
    const hasRearNose = role === 'train_cab_rear';
    const noseLen = 2.1;
    const bodyLen = l - (hasFrontNose ? noseLen : 0) - (hasRearNose ? noseLen : 0);
    const bodyZ = ((hasFrontNose ? noseLen : 0) - (hasRearNose ? noseLen : 0)) * 0.5;

    // Bogies
    trim.push({ geo: makeTranslatedBox(w * 0.86, 0.48, l * 0.86, 0, c * 0.75, 0), colorHex: COL_DARK });
    // Lower primary livery band + white upper passenger body + primary roof crown
    prim.push({ geo: makeTranslatedBox(w, h * 0.28, bodyLen, 0, c + h * 0.14, bodyZ) });
    trim.push({ geo: makeTranslatedBox(w * 0.99, h * 0.46, bodyLen, 0, c + h * 0.51, bodyZ), colorHex: COL_WHITE });
    trim.push({ geo: makeTranslatedBox(w * 1.01, h * 0.22, bodyLen * 0.92, 0, c + h * 0.54, bodyZ), colorHex: COL_GLASS });
    prim.push({ geo: makeTranslatedBox(w * 0.88, h * 0.16, bodyLen * 0.96, 0, c + h * 0.82, bodyZ) });

    if (hasFrontNose) {
      const nz = -l * 0.5 + noseLen * 0.5;
      prim.push({ geo: makeTranslatedBox(w * 0.92, h * 0.42, noseLen, 0, c + h * 0.21, nz) });
      trim.push({ geo: makeTranslatedBox(w * 0.86, h * 0.34, noseLen * 0.86, 0, c + h * 0.56, nz + 0.12, -0.22), colorHex: COL_GLASS });
      addPantograph(trim, c + h * 0.9, l * 0.18);
      addHeadlights(trim, w * 0.44, -l * 0.5, c + 0.55);
    }
    if (hasRearNose) {
      const nz = l * 0.5 - noseLen * 0.5;
      prim.push({ geo: makeTranslatedBox(w * 0.92, h * 0.42, noseLen, 0, c + h * 0.21, nz) });
      trim.push({ geo: makeTranslatedBox(w * 0.86, h * 0.34, noseLen * 0.86, 0, c + h * 0.56, nz - 0.12, 0.22), colorHex: COL_GLASS });
      addTaillights(trim, w * 0.44, l * 0.5, c + 0.55);
    }
    if (!hasRearNose) {
      // Inter-car dark gangway diaphragm coupler
      trim.push({ geo: makeTranslatedBox(w * 0.72, h * 0.66, 1.35, 0, c + h * 0.42, l * 0.5 + 0.58), colorHex: COL_DARK });
    }
  } else {
    // ferry_hull
    const hullH = h * 0.36;
    const shape = new THREE.Shape();
    const hw = w * 0.5;
    const hl = l * 0.5;
    shape.moveTo(0, hl);
    shape.quadraticCurveTo(hw * 0.92, hl * 0.52, hw, hl * 0.12);
    shape.lineTo(hw * 0.96, -hl * 0.86);
    shape.quadraticCurveTo(hw * 0.82, -hl, hw * 0.55, -hl);
    shape.lineTo(-hw * 0.55, -hl);
    shape.quadraticCurveTo(-hw * 0.82, -hl, -hw * 0.96, -hl * 0.86);
    shape.lineTo(-hw, hl * 0.12);
    shape.quadraticCurveTo(-hw * 0.92, hl * 0.52, 0, hl);

    const hullGeo = new THREE.ExtrudeGeometry(shape, {
      depth: hullH,
      bevelEnabled: true,
      bevelThickness: 0.18,
      bevelSize: 0.15,
      bevelSegments: 2,
    });
    hullGeo.rotateX(-Math.PI / 2);
    hullGeo.translate(0, 0.08, 0);
    prim.push({ geo: hullGeo });

    const cabinH = h * 0.32;
    const bridgeH = h * 0.24;
    trim.push({ geo: makeTranslatedBox(w * 0.78, cabinH, l * 0.58, 0, hullH + cabinH * 0.5, l * 0.04), colorHex: COL_WHITE });
    trim.push({ geo: makeTranslatedBox(w * 0.8, cabinH * 0.45, l * 0.52, 0, hullH + cabinH * 0.56, l * 0.03), colorHex: COL_GLASS });
    trim.push({ geo: makeTranslatedBox(w * 0.52, bridgeH, l * 0.22, 0, hullH + cabinH + bridgeH * 0.5, -l * 0.08), colorHex: COL_WHITE });
    trim.push({ geo: makeTranslatedBox(w * 0.54, bridgeH * 0.48, l * 0.16, 0, hullH + cabinH + bridgeH * 0.56, -l * 0.11), colorHex: COL_GLASS });
    prim.push({ geo: makeTranslatedBox(w * 0.18, h * 0.22, l * 0.09, 0, hullH + cabinH + h * 0.11, l * 0.16) });
  }

  const primaryGeo = mergeParts(prim, false);
  const trimGeo = mergeParts(trim, true);
  for (const p of prim) p.geo.dispose();
  for (const p of trim) p.geo.dispose();

  return { refW: w, refH: h, refL: l, primaryGeo, trimGeo };
}

/**
 * High-performance `THREE.InstancedMesh` fleet & multi-car consist renderer.
 *
 * Batches all rigid buses, articulated 2-section trunk buses, 3-module trams,
 * multi-car commuter/InterCity/metro train consists, ferries, and ground contact
 * shadows into ~28 persistent `InstancedMesh` draw calls across the entire city.
 *
 * Never recreated on basemap switches (`mapbox-3d` <-> `google-satellite` <-> `open-*` <-> `osm-standard`),
 * guaranteeing zero-flicker vehicle continuity.
 */
export class ConsistInstancedManager {
  private readonly scene: THREE.Scene;
  private readonly templates = new Map<ConsistSegmentRole, RoleTemplate>();
  private readonly pools = new Map<ConsistSegmentRole, RolePool>();

  private readonly primaryOpaqueMat: THREE.MeshStandardMaterial;
  private readonly trimOpaqueMat: THREE.MeshStandardMaterial;
  private readonly primaryGhostMat: THREE.MeshStandardMaterial;
  private readonly trimGhostMat: THREE.MeshStandardMaterial;
  private readonly shadowMat: THREE.MeshBasicMaterial;
  private shadowTexture: THREE.CanvasTexture | null = null;
  private shadowGeo: THREE.BufferGeometry;
  private shadowMesh: THREE.InstancedMesh;
  private shadowCap = 1024;
  private shadowCount = 0;

  private readonly dummyMatrix = new THREE.Matrix4();
  private readonly dummyPos = new THREE.Vector3();
  private readonly dummyQuat = new THREE.Quaternion();
  private readonly dummyScale = new THREE.Vector3();
  private readonly yAxis = new THREE.Vector3(0, 1, 0);
  private readonly tmpColor = new THREE.Color();

  constructor(scene: THREE.Scene) {
    this.scene = scene;

    this.primaryOpaqueMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.42,
      metalness: 0.12,
      depthWrite: true,
      depthTest: true,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.trimOpaqueMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.36,
      metalness: 0.18,
      depthWrite: true,
      depthTest: true,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });

    this.primaryGhostMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.48,
      metalness: 0.08,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      depthTest: true,
    });
    this.trimGhostMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.42,
      metalness: 0.12,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      depthTest: true,
    });

    const tex = this.createShadowTexture();
    this.shadowTexture = tex;
    this.shadowMat = new THREE.MeshBasicMaterial({
      color: tex ? 0xffffff : 0x0b0f14,
      ...(tex ? { map: tex } : {}),
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      depthTest: true,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });

    // Unit 1m x 1m ground plane at y = 0.05 (scaled per car width & length)
    this.shadowGeo = new THREE.PlaneGeometry(1, 1);
    this.shadowGeo.rotateX(-Math.PI / 2);
    this.shadowMesh = this.makeInstancedMesh(this.shadowGeo, this.shadowMat, this.shadowCap, 3);
    this.scene.add(this.shadowMesh);
  }

  private createShadowTexture(): THREE.CanvasTexture | null {
    if (typeof document === 'undefined') return null;
    const w = 128;
    const h = 256;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.scale(1, h / w);
    const r = w * 0.48;
    const grad = ctx.createRadialGradient(0, 0, r * 0.22, 0, 0, r);
    grad.addColorStop(0, 'rgba(8, 12, 18, 0.96)');
    grad.addColorStop(0.55, 'rgba(8, 12, 18, 0.58)');
    grad.addColorStop(0.85, 'rgba(8, 12, 18, 0.16)');
    grad.addColorStop(1, 'rgba(8, 12, 18, 0.0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    const tex = new THREE.CanvasTexture(canvas);
    tex.needsUpdate = true;
    return tex;
  }

  setShadowOpacity(opacity: number): void {
    this.shadowMat.opacity = Math.max(0.05, Math.min(0.85, opacity));
  }

  private makeInstancedMesh(
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    capacity: number,
    renderOrder: number,
  ): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(geo, mat, capacity);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.renderOrder = renderOrder;
    mesh.count = 0;
    mesh.visible = false;
    return mesh;
  }

  private getOrCreatePool(role: ConsistSegmentRole): { tpl: RoleTemplate; pool: RolePool } {
    let tpl = this.templates.get(role);
    if (!tpl) {
      tpl = buildRoleTemplate(role);
      this.templates.set(role, tpl);
    }
    let pool = this.pools.get(role);
    if (!pool) {
      const initOpaque = role === 'bus_rigid' ? 768 : 256;
      const initGhost = 128;
      pool = {
        primaryOpaque: this.makeInstancedMesh(tpl.primaryGeo, this.primaryOpaqueMat, initOpaque, 5),
        trimOpaque: this.makeInstancedMesh(tpl.trimGeo, this.trimOpaqueMat, initOpaque, 5),
        primaryGhost: this.makeInstancedMesh(tpl.primaryGeo, this.primaryGhostMat, initGhost, 5),
        trimGhost: this.makeInstancedMesh(tpl.trimGeo, this.trimGhostMat, initGhost, 5),
        capOpaque: initOpaque,
        capGhost: initGhost,
        countOpaque: 0,
        countGhost: 0,
      };
      this.scene.add(pool.primaryOpaque, pool.trimOpaque, pool.primaryGhost, pool.trimGhost);
      this.pools.set(role, pool);
    }
    return { tpl, pool };
  }

  private growPair(
    tpl: RoleTemplate,
    oldPrim: THREE.InstancedMesh,
    oldTrim: THREE.InstancedMesh,
    primMat: THREE.Material,
    trimMat: THREE.Material,
    oldCap: number,
    newCap: number,
  ): [THREE.InstancedMesh, THREE.InstancedMesh] {
    const nextPrim = this.makeInstancedMesh(tpl.primaryGeo, primMat, newCap, 5);
    const nextTrim = this.makeInstancedMesh(tpl.trimGeo, trimMat, newCap, 5);
    nextPrim.instanceMatrix.array.set(oldPrim.instanceMatrix.array);
    nextTrim.instanceMatrix.array.set(oldTrim.instanceMatrix.array);
    if (oldPrim.instanceColor) {
      nextPrim.setColorAt(0, this.tmpColor.setHex(0xffffff));
      if (nextPrim.instanceColor) {
        nextPrim.instanceColor.array.set(oldPrim.instanceColor.array);
      }
    }
    this.scene.remove(oldPrim, oldTrim);
    oldPrim.dispose();
    oldTrim.dispose();
    this.scene.add(nextPrim, nextTrim);
    return [nextPrim, nextTrim];
  }

  beginFrame(): void {
    this.shadowCount = 0;
    for (const pool of this.pools.values()) {
      pool.countOpaque = 0;
      pool.countGhost = 0;
    }
  }

  pushSegment(
    role: ConsistSegmentRole,
    x: number,
    y: number,
    z: number,
    bearingDeg: number,
    segWidthMeters: number,
    segHeightMeters: number,
    segLengthMeters: number,
    worldScale: number,
    primaryColorHexStr: string,
    isGhost: boolean,
    includeShadow: boolean,
  ): void {
    const { tpl, pool } = this.getOrCreatePool(role);

    const sx = (segWidthMeters / tpl.refW) * worldScale;
    const sy = (segHeightMeters / tpl.refH) * worldScale;
    const sz = (segLengthMeters / tpl.refL) * worldScale;

    this.dummyPos.set(x, y, z);
    this.dummyQuat.setFromAxisAngle(this.yAxis, -(bearingDeg * Math.PI) / 180);
    this.dummyScale.set(sx, sy, sz);
    this.dummyMatrix.compose(this.dummyPos, this.dummyQuat, this.dummyScale);
    this.tmpColor.set(primaryColorHexStr);

    if (!isGhost) {
      if (pool.countOpaque >= pool.capOpaque) {
        const nextCap = pool.capOpaque * 2;
        const [np, nt] = this.growPair(
          tpl,
          pool.primaryOpaque,
          pool.trimOpaque,
          this.primaryOpaqueMat,
          this.trimOpaqueMat,
          pool.capOpaque,
          nextCap,
        );
        pool.primaryOpaque = np;
        pool.trimOpaque = nt;
        pool.capOpaque = nextCap;
      }
      const idx = pool.countOpaque++;
      pool.primaryOpaque.setMatrixAt(idx, this.dummyMatrix);
      pool.primaryOpaque.setColorAt(idx, this.tmpColor);
      pool.trimOpaque.setMatrixAt(idx, this.dummyMatrix);
    } else {
      if (pool.countGhost >= pool.capGhost) {
        const nextCap = pool.capGhost * 2;
        const [np, nt] = this.growPair(
          tpl,
          pool.primaryGhost,
          pool.trimGhost,
          this.primaryGhostMat,
          this.trimGhostMat,
          pool.capGhost,
          nextCap,
        );
        pool.primaryGhost = np;
        pool.trimGhost = nt;
        pool.capGhost = nextCap;
      }
      const idx = pool.countGhost++;
      pool.primaryGhost.setMatrixAt(idx, this.dummyMatrix);
      pool.primaryGhost.setColorAt(idx, this.tmpColor);
      pool.trimGhost.setMatrixAt(idx, this.dummyMatrix);
    }

    if (includeShadow && !isGhost) {
      if (this.shadowCount >= this.shadowCap) {
        const nextCap = this.shadowCap * 2;
        const nextShadow = this.makeInstancedMesh(this.shadowGeo, this.shadowMat, nextCap, 3);
        nextShadow.instanceMatrix.array.set(this.shadowMesh.instanceMatrix.array);
        this.scene.remove(this.shadowMesh);
        this.shadowMesh.dispose();
        this.shadowMesh = nextShadow;
        this.shadowCap = nextCap;
        this.scene.add(this.shadowMesh);
      }
      this.dummyPos.set(x, y + 0.05 * worldScale, z);
      this.dummyScale.set(segWidthMeters * 1.38 * worldScale, 1, segLengthMeters * 1.15 * worldScale);
      this.dummyMatrix.compose(this.dummyPos, this.dummyQuat, this.dummyScale);
      this.shadowMesh.setMatrixAt(this.shadowCount++, this.dummyMatrix);
    }
  }

  endFrame(): void {
    this.shadowMesh.count = this.shadowCount;
    this.shadowMesh.visible = this.shadowCount > 0;
    if (this.shadowCount > 0) {
      this.shadowMesh.instanceMatrix.needsUpdate = true;
    }

    for (const pool of this.pools.values()) {
      pool.primaryOpaque.count = pool.countOpaque;
      pool.trimOpaque.count = pool.countOpaque;
      pool.primaryOpaque.visible = pool.countOpaque > 0;
      pool.trimOpaque.visible = pool.countOpaque > 0;
      if (pool.countOpaque > 0) {
        pool.primaryOpaque.instanceMatrix.needsUpdate = true;
        pool.trimOpaque.instanceMatrix.needsUpdate = true;
        if (pool.primaryOpaque.instanceColor) {
          pool.primaryOpaque.instanceColor.needsUpdate = true;
        }
      }

      pool.primaryGhost.count = pool.countGhost;
      pool.trimGhost.count = pool.countGhost;
      pool.primaryGhost.visible = pool.countGhost > 0;
      pool.trimGhost.visible = pool.countGhost > 0;
      if (pool.countGhost > 0) {
        pool.primaryGhost.instanceMatrix.needsUpdate = true;
        pool.trimGhost.instanceMatrix.needsUpdate = true;
        if (pool.primaryGhost.instanceColor) {
          pool.primaryGhost.instanceColor.needsUpdate = true;
        }
      }
    }
  }

  hideAll(): void {
    this.beginFrame();
    this.endFrame();
  }

  dispose(): void {
    this.scene.remove(this.shadowMesh);
    this.shadowMesh.dispose();
    this.shadowGeo.dispose();
    this.shadowTexture?.dispose();
    this.shadowTexture = null;
    this.shadowMat.dispose();

    for (const pool of this.pools.values()) {
      this.scene.remove(
        pool.primaryOpaque,
        pool.trimOpaque,
        pool.primaryGhost,
        pool.trimGhost,
      );
      pool.primaryOpaque.dispose();
      pool.trimOpaque.dispose();
      pool.primaryGhost.dispose();
      pool.trimGhost.dispose();
    }
    this.pools.clear();

    for (const tpl of this.templates.values()) {
      tpl.primaryGeo.dispose();
      tpl.trimGeo.dispose();
    }
    this.templates.clear();

    this.primaryOpaqueMat.dispose();
    this.trimOpaqueMat.dispose();
    this.primaryGhostMat.dispose();
    this.trimGhostMat.dispose();
  }
}
