import * as THREE from 'three';
import type { LiveryConfig, VehicleModelType } from '@interscope/shared-types';
import { MODEL_DIMENSIONS } from './livery.js';

export type VehicleVisualState = 'surface' | 'underground' | 'stale';

export interface VehicleModelMaterials {
  primary: THREE.MeshStandardMaterial;
  accent: THREE.MeshStandardMaterial;
  glass: THREE.MeshStandardMaterial;
  dark: THREE.MeshStandardMaterial;
  headlight: THREE.MeshBasicMaterial;
  taillight: THREE.MeshBasicMaterial;
  shadow: THREE.MeshBasicMaterial;
}

/**
 * Shared geometry/material cache for low-poly 3D transit vehicles.
 *
 * Coordinate convention (right-handed, local meters):
 * - +X: right (East when bearing = 0)
 * - +Y: up (ground plane at y = 0, tires/hull touch y = 0)
 * - -Z: forward / nose (North when bearing = 0)
 * - +Z: rear (South when bearing = 0)
 */
export class VehicleModelFactory {
  private readonly geometries = new Map<string, THREE.BufferGeometry>();
  private readonly materials = new Map<string, THREE.Material>();
  private shadowTexture: THREE.CanvasTexture | null = null;
  private shadowOpacity = 0.28;

  private getShadowTexture(): THREE.CanvasTexture | null {
    if (this.shadowTexture) return this.shadowTexture;
    if (typeof document === 'undefined') return null;

    const w = 128;
    const h = 256;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    // Soft elliptical/pill contact shadow fading smoothly to transparent edges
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
    this.shadowTexture = tex;
    return tex;
  }

  /**
   * Tune contact shadow opacity dynamically without rebuilding vehicle meshes.
   * Uses stronger opacity (~0.42–0.45) on satellite/bright asphalt imagery.
   */
  setShadowOpacity(opacity: number): void {
    const clamped = Math.max(0.05, Math.min(0.85, opacity));
    this.shadowOpacity = clamped;
    for (const [key, mat] of this.materials.entries()) {
      if (!key.startsWith('ground_shadow:')) continue;
      const stateScale = key.endsWith(':underground')
        ? 0.34
        : key.endsWith(':stale')
          ? 0.5
          : 1.0;
      (mat as THREE.MeshBasicMaterial).opacity = clamped * stateScale;
    }
  }

  private getBox(key: string, w: number, h: number, d: number): THREE.BufferGeometry {
    let geo = this.geometries.get(key);
    if (!geo) {
      geo = new THREE.BoxGeometry(w, h, d);
      this.geometries.set(key, geo);
    }
    return geo;
  }

  private getWheelGeo(): THREE.BufferGeometry {
    const key = 'wheel_std';
    let geo = this.geometries.get(key);
    if (!geo) {
      geo = new THREE.CylinderGeometry(0.46, 0.46, 0.34, 12);
      geo.rotateZ(Math.PI / 2);
      this.geometries.set(key, geo);
    }
    return geo;
  }

  private getShadowGeo(key: string, w: number, l: number): THREE.BufferGeometry {
    let geo = this.geometries.get(key);
    if (!geo) {
      const shape = new THREE.Shape();
      const hw = w / 2;
      const hl = l / 2;
      const r = Math.min(hw, hl) * 0.45;
      shape.moveTo(-hw + r, -hl);
      shape.lineTo(hw - r, -hl);
      shape.quadraticCurveTo(hw, -hl, hw, -hl + r);
      shape.lineTo(hw, hl - r);
      shape.quadraticCurveTo(hw, hl, hw - r, hl);
      shape.lineTo(-hw + r, hl);
      shape.quadraticCurveTo(-hw, hl, -hw, hl - r);
      shape.lineTo(-hw, -hl + r);
      shape.quadraticCurveTo(-hw, -hl, -hw + r, -hl);
      geo = new THREE.ShapeGeometry(shape, 8);
      geo.rotateX(-Math.PI / 2);
      this.geometries.set(key, geo);
    }
    return geo;
  }

  private getFerryHullGeo(w: number, h: number, l: number): THREE.BufferGeometry {
    const key = `ferry_hull:${w}:${h}:${l}`;
    let geo = this.geometries.get(key);
    if (!geo) {
      // 2D plan silhouette extruded upward along Y, with pointed bow at -Z
      const shape = new THREE.Shape();
      const hw = w * 0.5;
      const hl = l * 0.5;
      shape.moveTo(0, hl); // Bow (becomes -Z after rotateX(-PI/2))
      shape.quadraticCurveTo(hw * 0.92, hl * 0.52, hw, hl * 0.12);
      shape.lineTo(hw * 0.96, -hl * 0.86);
      shape.quadraticCurveTo(hw * 0.82, -hl, hw * 0.55, -hl);
      shape.lineTo(-hw * 0.55, -hl);
      shape.quadraticCurveTo(-hw * 0.82, -hl, -hw * 0.96, -hl * 0.86);
      shape.lineTo(-hw, hl * 0.12);
      shape.quadraticCurveTo(-hw * 0.92, hl * 0.52, 0, hl);

      geo = new THREE.ExtrudeGeometry(shape, {
        depth: h,
        bevelEnabled: true,
        bevelThickness: 0.18,
        bevelSize: 0.15,
        bevelSegments: 2,
      });
      geo.rotateX(-Math.PI / 2);
      this.geometries.set(key, geo);
    }
    return geo;
  }

  private getMaterials(livery: LiveryConfig, visualState: VehicleVisualState): VehicleModelMaterials {
    const isGhost = visualState === 'underground' || visualState === 'stale';
    const suffix = `:${visualState}`;
    const opacity =
      visualState === 'underground' ? 0.34 : visualState === 'stale' ? 0.5 : 1.0;

    const getStd = (
      key: string,
      color: string | number,
      roughness: number,
      metalness = 0.08,
    ): THREE.MeshStandardMaterial => {
      const fullKey = `${key}${suffix}`;
      let mat = this.materials.get(fullKey) as THREE.MeshStandardMaterial | undefined;
      if (!mat) {
        mat = new THREE.MeshStandardMaterial({
          color,
          roughness,
          metalness,
          transparent: isGhost,
          opacity,
          depthWrite: !isGhost,
          depthTest: true,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        });
        this.materials.set(fullKey, mat);
      }
      return mat;
    };

    const getBasic = (
      key: string,
      color: number,
      customOpacity: number,
      depthWrite = true,
    ): THREE.MeshBasicMaterial => {
      const fullKey = `${key}${suffix}`;
      let mat = this.materials.get(fullKey) as THREE.MeshBasicMaterial | undefined;
      if (!mat) {
        mat = new THREE.MeshBasicMaterial({
          color,
          transparent: customOpacity < 1 || isGhost,
          opacity: customOpacity * opacity,
          depthWrite: isGhost ? false : depthWrite,
        });
        this.materials.set(fullKey, mat);
      }
      return mat;
    };

    const getShadowMat = (): THREE.MeshBasicMaterial => {
      const fullKey = `ground_shadow${suffix}`;
      let mat = this.materials.get(fullKey) as THREE.MeshBasicMaterial | undefined;
      if (!mat) {
        const tex = this.getShadowTexture();
        mat = new THREE.MeshBasicMaterial({
          color: tex ? 0xffffff : 0x0b0f14,
          ...(tex ? { map: tex } : {}),
          transparent: true,
          opacity: this.shadowOpacity * opacity,
          depthWrite: false,
          depthTest: true,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        });
        this.materials.set(fullKey, mat);
      }
      return mat;
    };

    return {
      primary: getStd(`prim:${livery.id}`, livery.primary, 0.42, 0.12),
      accent: getStd(`acc:${livery.id}`, livery.accent, 0.48, 0.05),
      glass: getStd(`glass:${livery.id}`, livery.glass, 0.18, 0.35),
      dark: getStd('dark_chassis', '#1E2329', 0.78, 0.1),
      headlight: getBasic('headlight', 0xfff7d6, 1.0),
      taillight: getBasic('taillight', 0xe53935, 1.0),
      shadow: getShadowMat(),
    };
  }

  private makeMesh(
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x = 0,
    y = 0,
    z = 0,
    renderOrder = 5,
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.renderOrder = renderOrder;
    // Crucial: MapLibre passes a custom projectionMatrix; prevent false Three.js frustum culling
    mesh.frustumCulled = false;
    return mesh;
  }

  private addWheels(
    group: THREE.Group,
    mats: VehicleModelMaterials,
    halfTrack: number,
    zPositions: number[],
  ): void {
    const wheelGeo = this.getWheelGeo();
    for (const z of zPositions) {
      group.add(this.makeMesh(wheelGeo, mats.dark, -halfTrack, 0.46, z));
      group.add(this.makeMesh(wheelGeo, mats.dark, halfTrack, 0.46, z));
    }
  }

  private addLights(
    group: THREE.Group,
    mats: VehicleModelMaterials,
    halfWidth: number,
    halfLength: number,
    yHeight: number,
  ): void {
    const lightGeo = this.getBox('light_unit', 0.42, 0.22, 0.12);
    const lx = halfWidth * 0.68;
    // Front headlights (-Z)
    group.add(this.makeMesh(lightGeo, mats.headlight, -lx, yHeight, -halfLength - 0.02));
    group.add(this.makeMesh(lightGeo, mats.headlight, lx, yHeight, -halfLength - 0.02));
    // Rear taillights (+Z)
    group.add(this.makeMesh(lightGeo, mats.taillight, -lx, yHeight, halfLength + 0.02));
    group.add(this.makeMesh(lightGeo, mats.taillight, lx, yHeight, halfLength + 0.02));
  }

  private addPantograph(group: THREE.Group, mats: VehicleModelMaterials, roofY: number, z = 0): void {
    const baseGeo = this.getBox('panto_base', 0.9, 0.14, 1.3);
    const armGeo = this.getBox('panto_arm', 0.1, 0.1, 1.5);
    const bowGeo = this.getBox('panto_bow', 1.45, 0.09, 0.16);

    group.add(this.makeMesh(baseGeo, mats.dark, 0, roofY + 0.07, z));

    const lowerArm = this.makeMesh(armGeo, mats.dark, 0, roofY + 0.42, z + 0.2);
    lowerArm.rotation.x = -0.45;
    group.add(lowerArm);

    const upperArm = this.makeMesh(armGeo, mats.dark, 0, roofY + 0.92, z + 0.2);
    upperArm.rotation.x = 0.45;
    group.add(upperArm);

    group.add(this.makeMesh(bowGeo, mats.dark, 0, roofY + 1.24, z - 0.3));
  }

  /**
   * Build a recognizable, properly proportioned low-poly 3D transit vehicle.
   * Underground vehicles render translucent so they visibly read as below street level.
   */
  buildVehicleGroup(
    modelType: VehicleModelType,
    livery: LiveryConfig,
    visualState: VehicleVisualState = 'surface',
  ): THREE.Group {
    const group = new THREE.Group();
    group.frustumCulled = false;
    const dim = MODEL_DIMENSIONS[modelType] ?? MODEL_DIMENSIONS.bus_standard;
    const mats = this.getMaterials(livery, visualState);

    // Soft ground contact shadow underneath every vehicle (y = 0.05, depthWrite: false)
    const shadowGeo = this.getShadowGeo(
      `shadow:${modelType}`,
      dim.width * 1.38,
      dim.length * 1.18,
    );
    const shadow = this.makeMesh(shadowGeo, mats.shadow, 0, 0.05, 0, 3);
    group.add(shadow);

    switch (modelType) {
      case 'bus_standard':
        this.buildBus(group, dim, mats, false);
        break;
      case 'bus_articulated':
        this.buildBus(group, dim, mats, true);
        break;
      case 'bus_double_decker':
        this.buildDoubleDeckerBus(group, dim, mats);
        break;
      case 'tram_module':
        this.buildTram(group, dim, mats);
        break;
      case 'metro_car':
        this.buildMetro(group, dim, mats);
        break;
      case 'train_car':
        this.buildTrain(group, dim, mats);
        break;
      case 'ferry':
        this.buildFerry(group, dim, mats);
        break;
      default:
        this.buildBus(group, dim, mats, false);
        break;
    }

    return group;
  }

  private buildBus(
    group: THREE.Group,
    dim: { length: number; width: number; height: number },
    mats: VehicleModelMaterials,
    articulated: boolean,
  ): void {
    const { width: w, height: h, length: l } = dim;
    const clearance = 0.42;

    if (!articulated) {
      // Lower primary body
      group.add(
        this.makeMesh(
          this.getBox('bus_std_lower', w, h * 0.42, l),
          mats.primary,
          0,
          clearance + h * 0.21,
          0,
        ),
      );
      // Window band (slightly inset width, slightly longer for front windshield)
      group.add(
        this.makeMesh(
          this.getBox('bus_std_glass', w * 0.97, h * 0.34, l * 0.96),
          mats.glass,
          0,
          clearance + h * 0.59,
          -l * 0.015,
        ),
      );
      // Accent roof cap
      group.add(
        this.makeMesh(
          this.getBox('bus_std_roof', w * 0.96, h * 0.14, l * 0.97),
          mats.accent,
          0,
          clearance + h * 0.83,
          0,
        ),
      );
      // Roof HVAC unit
      group.add(
        this.makeMesh(
          this.getBox('bus_std_hvac', w * 0.58, 0.28, l * 0.28),
          mats.accent,
          0,
          clearance + h * 0.92,
          0.6,
        ),
      );
      this.addWheels(group, mats, w * 0.44, [-l * 0.31, l * 0.29]);
    } else {
      // Articulated 2-section bus (front section + bellows joint + rear section)
      const frontLen = l * 0.54;
      const bellowsLen = 1.35;
      const rearLen = l - frontLen - bellowsLen;
      const frontZ = -l * 0.5 + frontLen * 0.5;
      const bellowsZ = frontZ + frontLen * 0.5 + bellowsLen * 0.5;
      const rearZ = l * 0.5 - rearLen * 0.5;

      // Front module
      group.add(
        this.makeMesh(
          this.getBox('bus_art_f_low', w, h * 0.42, frontLen),
          mats.primary,
          0,
          clearance + h * 0.21,
          frontZ,
        ),
      );
      group.add(
        this.makeMesh(
          this.getBox('bus_art_f_gls', w * 0.97, h * 0.34, frontLen * 0.96),
          mats.glass,
          0,
          clearance + h * 0.59,
          frontZ - 0.08,
        ),
      );
      group.add(
        this.makeMesh(
          this.getBox('bus_art_f_rf', w * 0.96, h * 0.14, frontLen * 0.97),
          mats.accent,
          0,
          clearance + h * 0.83,
          frontZ,
        ),
      );

      // Accordion bellows joint
      group.add(
        this.makeMesh(
          this.getBox('bus_art_bellows', w * 0.9, h * 0.82, bellowsLen + 0.15),
          mats.dark,
          0,
          clearance + h * 0.44,
          bellowsZ,
        ),
      );

      // Rear module
      group.add(
        this.makeMesh(
          this.getBox('bus_art_r_low', w, h * 0.42, rearLen),
          mats.primary,
          0,
          clearance + h * 0.21,
          rearZ,
        ),
      );
      group.add(
        this.makeMesh(
          this.getBox('bus_art_r_gls', w * 0.97, h * 0.34, rearLen * 0.95),
          mats.glass,
          0,
          clearance + h * 0.59,
          rearZ,
        ),
      );
      group.add(
        this.makeMesh(
          this.getBox('bus_art_r_rf', w * 0.96, h * 0.14, rearLen * 0.97),
          mats.accent,
          0,
          clearance + h * 0.83,
          rearZ,
        ),
      );

      // Roof HVAC pods
      group.add(
        this.makeMesh(
          this.getBox('bus_art_hvac', w * 0.56, 0.26, 2.4),
          mats.accent,
          0,
          clearance + h * 0.92,
          frontZ,
        ),
      );
      group.add(
        this.makeMesh(
          this.getBox('bus_art_hvac', w * 0.56, 0.26, 2.4),
          mats.accent,
          0,
          clearance + h * 0.92,
          rearZ,
        ),
      );

      this.addWheels(group, mats, w * 0.44, [-l * 0.36, bellowsZ - 1.5, l * 0.33]);
    }

    this.addLights(group, mats, w * 0.5, l * 0.5, clearance + 0.42);
  }

  private buildDoubleDeckerBus(
    group: THREE.Group,
    dim: { length: number; width: number; height: number },
    mats: VehicleModelMaterials,
  ): void {
    const { width: w, height: h, length: l } = dim;
    const clearance = 0.42;

    group.add(
      this.makeMesh(this.getBox('dd_l1', w, h * 0.24, l), mats.primary, 0, clearance + h * 0.12, 0),
    );
    group.add(
      this.makeMesh(
        this.getBox('dd_g1', w * 0.97, h * 0.19, l * 0.96),
        mats.glass,
        0,
        clearance + h * 0.34,
        -0.06,
      ),
    );
    group.add(
      this.makeMesh(
        this.getBox('dd_mid', w, h * 0.14, l * 0.98),
        mats.accent,
        0,
        clearance + h * 0.5,
        0,
      ),
    );
    group.add(
      this.makeMesh(
        this.getBox('dd_g2', w * 0.97, h * 0.21, l * 0.95),
        mats.glass,
        0,
        clearance + h * 0.68,
        -0.04,
      ),
    );
    group.add(
      this.makeMesh(
        this.getBox('dd_rf', w * 0.96, h * 0.12, l * 0.96),
        mats.primary,
        0,
        clearance + h * 0.85,
        0,
      ),
    );

    this.addWheels(group, mats, w * 0.44, [-l * 0.31, l * 0.3]);
    this.addLights(group, mats, w * 0.5, l * 0.5, clearance + 0.4);
  }

  private buildTram(
    group: THREE.Group,
    dim: { length: number; width: number; height: number },
    mats: VehicleModelMaterials,
  ): void {
    const { width: w, height: h, length: l } = dim;
    const clearance = 0.28;
    const carLen = l * 0.305;
    const gap = (l - carLen * 3) / 2;
    const centers = [-(carLen + gap), 0, carLen + gap];

    // Undercarriage dark skirt
    group.add(
      this.makeMesh(
        this.getBox('tram_bogie', w * 0.84, 0.35, l * 0.92),
        mats.dark,
        0,
        clearance,
        0,
      ),
    );

    for (let i = 0; i < centers.length; i++) {
      const z = centers[i]!;
      group.add(
        this.makeMesh(
          this.getBox('tram_lower', w, h * 0.38, carLen),
          mats.primary,
          0,
          clearance + h * 0.22,
          z,
        ),
      );
      group.add(
        this.makeMesh(
          this.getBox('tram_glass', w * 0.97, h * 0.36, carLen * 0.96),
          mats.glass,
          0,
          clearance + h * 0.59,
          z,
        ),
      );
      group.add(
        this.makeMesh(
          this.getBox('tram_roof', w * 0.94, h * 0.14, carLen * 0.96),
          mats.accent,
          0,
          clearance + h * 0.84,
          z,
        ),
      );
    }

    // Two flexible bellows joints between the 3 tram modules
    const jointOffsets = [-(carLen * 0.5 + gap * 0.5), carLen * 0.5 + gap * 0.5];
    for (const jz of jointOffsets) {
      group.add(
        this.makeMesh(
          this.getBox('tram_joint', w * 0.88, h * 0.8, gap + 0.25),
          mats.dark,
          0,
          clearance + h * 0.44,
          jz,
        ),
      );
    }

    // Iconic roof pantograph on center car
    this.addPantograph(group, mats, clearance + h * 0.91, 0);
    this.addLights(group, mats, w * 0.48, l * 0.5, clearance + 0.5);
  }

  private buildMetro(
    group: THREE.Group,
    dim: { length: number; width: number; height: number },
    mats: VehicleModelMaterials,
  ): void {
    const { width: w, height: h, length: l } = dim;
    const clearance = 0.36;
    const carLen = l * 0.475;
    const gap = l - carLen * 2;
    const centers = [-(carLen * 0.5 + gap * 0.5), carLen * 0.5 + gap * 0.5];

    group.add(
      this.makeMesh(
        this.getBox('metro_under', w * 0.88, 0.42, l * 0.94),
        mats.dark,
        0,
        clearance * 0.8,
        0,
      ),
    );

    for (const z of centers) {
      group.add(
        this.makeMesh(
          this.getBox('metro_body', w, h * 0.42, carLen),
          mats.primary,
          0,
          clearance + h * 0.21,
          z,
        ),
      );
      group.add(
        this.makeMesh(
          this.getBox('metro_glass', w * 0.98, h * 0.32, carLen * 0.96),
          mats.glass,
          0,
          clearance + h * 0.58,
          z,
        ),
      );
      group.add(
        this.makeMesh(
          this.getBox('metro_top', w * 0.95, h * 0.16, carLen * 0.96),
          mats.primary,
          0,
          clearance + h * 0.82,
          z,
        ),
      );
      group.add(
        this.makeMesh(
          this.getBox('metro_stripe', w * 0.99, 0.16, carLen * 0.98),
          mats.accent,
          0,
          clearance + h * 0.39,
          z,
        ),
      );
    }

    group.add(
      this.makeMesh(
        this.getBox('metro_coupler', w * 0.82, h * 0.72, gap + 0.2),
        mats.dark,
        0,
        clearance + h * 0.42,
        0,
      ),
    );

    this.addLights(group, mats, w * 0.48, l * 0.5, clearance + 0.55);
  }

  private buildTrain(
    group: THREE.Group,
    dim: { length: number; width: number; height: number },
    mats: VehicleModelMaterials,
  ): void {
    const { width: w, height: h, length: l } = dim;
    const clearance = 0.45;
    const mainLen = l * 0.84;

    // Dark rail bogie frame
    group.add(
      this.makeMesh(
        this.getBox('train_bogie', w * 0.86, 0.48, l * 0.9),
        mats.dark,
        0,
        clearance * 0.75,
        0,
      ),
    );

    // VR signature: bright white main passenger body with VR green lower band & roof stripe
    group.add(
      this.makeMesh(
        this.getBox('train_green_base', w, h * 0.28, mainLen),
        mats.primary,
        0,
        clearance + h * 0.14,
        0,
      ),
    );
    group.add(
      this.makeMesh(
        this.getBox('train_white_mid', w * 0.99, h * 0.46, mainLen),
        mats.accent,
        0,
        clearance + h * 0.51,
        0,
      ),
    );
    // Continuous passenger windows
    group.add(
      this.makeMesh(
        this.getBox('train_windows', w * 1.01, h * 0.22, mainLen * 0.9),
        mats.glass,
        0,
        clearance + h * 0.54,
        0,
      ),
    );
    // Green roof crown
    group.add(
      this.makeMesh(
        this.getBox('train_roof', w * 0.88, h * 0.16, mainLen * 0.96),
        mats.primary,
        0,
        clearance + h * 0.82,
        0,
      ),
    );

    // Aerodynamic front (-Z) and rear (+Z) tapered nose cabs
    const noseLen = (l - mainLen) * 0.5;
    for (const sign of [-1, 1] as const) {
      const nz = sign * (mainLen * 0.5 + noseLen * 0.46);
      group.add(
        this.makeMesh(
          this.getBox('train_nose_low', w * 0.92, h * 0.42, noseLen),
          mats.primary,
          0,
          clearance + h * 0.21,
          nz,
        ),
      );
      const cabGlass = this.makeMesh(
        this.getBox('train_nose_cab', w * 0.86, h * 0.34, noseLen * 0.86),
        mats.glass,
        0,
        clearance + h * 0.56,
        nz - sign * 0.14,
      );
      cabGlass.rotation.x = sign * 0.22;
      group.add(cabGlass);
    }

    this.addPantograph(group, mats, clearance + h * 0.9, -l * 0.18);
    this.addLights(group, mats, w * 0.44, l * 0.5, clearance + 0.55);
  }

  private buildFerry(
    group: THREE.Group,
    dim: { length: number; width: number; height: number },
    mats: VehicleModelMaterials,
  ): void {
    const { width: w, height: h, length: l } = dim;

    // Tapered watercraft hull sitting cleanly at waterline y = 0.08
    const hullH = h * 0.36;
    const hullGeo = this.getFerryHullGeo(w, hullH, l);
    group.add(this.makeMesh(hullGeo, mats.primary, 0, 0.08, 0));

    // Main passenger cabin deck (white accent)
    const cabinH = h * 0.32;
    group.add(
      this.makeMesh(
        this.getBox('ferry_cabin', w * 0.78, cabinH, l * 0.58),
        mats.accent,
        0,
        hullH + cabinH * 0.5,
        l * 0.04,
      ),
    );
    // Panoramic cabin glass windows
    group.add(
      this.makeMesh(
        this.getBox('ferry_cabin_gls', w * 0.8, cabinH * 0.45, l * 0.52),
        mats.glass,
        0,
        hullH + cabinH * 0.56,
        l * 0.03,
      ),
    );

    // Upper bridge / wheelhouse toward bow (-Z)
    const bridgeH = h * 0.24;
    group.add(
      this.makeMesh(
        this.getBox('ferry_bridge', w * 0.52, bridgeH, l * 0.22),
        mats.accent,
        0,
        hullH + cabinH + bridgeH * 0.5,
        -l * 0.08,
      ),
    );
    group.add(
      this.makeMesh(
        this.getBox('ferry_bridge_gls', w * 0.54, bridgeH * 0.48, l * 0.16),
        mats.glass,
        0,
        hullH + cabinH + bridgeH * 0.56,
        -l * 0.11,
      ),
    );

    // Funnel stack behind bridge
    group.add(
      this.makeMesh(
        this.getBox('ferry_funnel', w * 0.18, h * 0.22, l * 0.09),
        mats.primary,
        0,
        hullH + cabinH + h * 0.11,
        l * 0.16,
      ),
    );
  }

  /**
   * Build the single shared selection halo ring that tracks the selected vehicle.
   * The outer ring material is tinted dynamically to match the selected vehicle's livery color.
   */
  buildSelectionRing(): { group: THREE.Group; outerMaterial: THREE.MeshBasicMaterial } {
    const ringGroup = new THREE.Group();
    ringGroup.frustumCulled = false;

    const outerGeo = new THREE.RingGeometry(1.0, 1.24, 32);
    outerGeo.rotateX(-Math.PI / 2);
    this.geometries.set('selection_ring_outer', outerGeo);

    const innerGeo = new THREE.RingGeometry(0.86, 1.0, 32);
    innerGeo.rotateX(-Math.PI / 2);
    this.geometries.set('selection_ring_inner', innerGeo);

    const outerMaterial = new THREE.MeshBasicMaterial({
      color: 0x007ac9,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.materials.set('selection_ring_outer', outerMaterial);

    const inkMat = new THREE.MeshBasicMaterial({
      color: 0x141413,
      transparent: true,
      opacity: 0.38,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.materials.set('selection_ring_ink', inkMat);

    ringGroup.add(this.makeMesh(outerGeo, outerMaterial, 0, 0.12, 0, 4));
    ringGroup.add(this.makeMesh(innerGeo, inkMat, 0, 0.1, 0, 4));
    ringGroup.visible = false;
    return { group: ringGroup, outerMaterial };
  }

  dispose(): void {
    for (const geo of this.geometries.values()) geo.dispose();
    for (const mat of this.materials.values()) mat.dispose();
    this.shadowTexture?.dispose();
    this.shadowTexture = null;
    this.geometries.clear();
    this.materials.clear();
  }
}
