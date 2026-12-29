import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { LiveryConfig, TransportMode } from '@interscope/shared-types';

export type HeroModelUrlMap = Partial<Record<string, string>>;

interface CachedTemplate {
  scene: THREE.Group;
  headsignMeshes: THREE.Mesh[];
  emissiveMaterials: THREE.MeshStandardMaterial[];
}

/**
 * Resolve optional hero `.glb` URL for a followed vehicle using exact priority:
 * 1) `liveryId` (e.g. `helsinki_hsl_tram`)
 * 2) `mode` (e.g. `tram`, `bus`, `train`)
 * Returns `null` when no hero asset is configured (caller falls back to low-poly mesh).
 */
export function resolveHeroModelUrl(
  urlMap: HeroModelUrlMap | undefined,
  liveryId: string,
  mode: TransportMode,
): string | null {
  if (!urlMap) return null;
  const byLivery = urlMap[liveryId]?.trim();
  if (byLivery) return byLivery;
  const byMode = urlMap[mode]?.trim();
  if (byMode) return byMode;
  return null;
}

function buildHeadsignCanvasTexture(
  route: string | null,
  headsign: string | null,
  accentHex: string,
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#111318';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Colored line pill on left
  const badgeText = (route ?? '').trim().slice(0, 6);
  let textStartX = 24;
  if (badgeText) {
    ctx.fillStyle = accentHex;
    ctx.beginPath();
    ctx.roundRect(18, 22, 118, 84, 16);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 50px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(badgeText, 77, 65);
    textStartX = 156;
  }

  ctx.fillStyle = '#FFF5CC';
  ctx.font = '600 44px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const label = (headsign ?? route ?? 'TRANSIT').slice(0, 22);
  ctx.fillText(label, textStartX, 65);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function disposeObjectTree(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry?.dispose();
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      if (!mat) continue;
      const std = mat as THREE.MeshStandardMaterial;
      std.map?.dispose();
      std.normalMap?.dispose();
      std.roughnessMap?.dispose();
      std.metalnessMap?.dispose();
      std.emissiveMap?.dispose();
      mat.dispose();
    }
  });
}

/**
 * Lazy-loading manager that swaps ONLY the single currently followed vehicle to a
 * higher-detail hero `.glb` mesh (with automatic low-poly fallback on missing URL,
 * load error, or `battery_saver` mode).
 */
export class HeroModelManager {
  private readonly scene: THREE.Scene;
  private readonly urlMap: HeroModelUrlMap;
  private readonly loader = new GLTFLoader();
  private readonly templateCache = new Map<string, CachedTemplate>();
  private readonly failedUrls = new Set<string>();
  private readonly inflight = new Map<string, Promise<CachedTemplate | null>>();

  private activeVehicleId: string | null = null;
  private activeUrl: string | null = null;
  private activeGroup: THREE.Group | null = null;
  private activeReady = false;
  private activeHeadsignTexture: THREE.CanvasTexture | null = null;
  private activeHeadsignKey = '';
  private activeEmissiveMats: THREE.MeshStandardMaterial[] = [];
  private requestSeq = 0;

  constructor(scene: THREE.Scene, urlMap?: HeroModelUrlMap) {
    this.scene = scene;
    this.urlMap = urlMap ?? {};
  }

  /** True only when a hero `.glb` is fully loaded, mounted, and ready for transform. */
  isHeroActiveFor(vehicleId: string): boolean {
    return this.activeVehicleId === vehicleId && this.activeReady && Boolean(this.activeGroup);
  }

  getActiveGroup(): THREE.Group | null {
    return this.activeGroup;
  }

  private clearActiveInstance(): void {
    if (this.activeGroup) {
      this.scene.remove(this.activeGroup);
      this.activeGroup = null;
    }
    if (this.activeHeadsignTexture) {
      this.activeHeadsignTexture.dispose();
      this.activeHeadsignTexture = null;
    }
    this.activeHeadsignKey = '';
    this.activeEmissiveMats = [];
    this.activeReady = false;
    this.activeVehicleId = null;
    this.activeUrl = null;
  }

  /**
   * Release any active hero mesh immediately (e.g. exiting Follow or entering `battery_saver`).
   * Cached templates remain warm for instant re-entry unless `dispose()` is called.
   */
  release(): void {
    this.requestSeq++;
    this.clearActiveInstance();
  }

  /**
   * Request a hero `.glb` swap for the single followed vehicle.
   * Returns synchronously while lazy-loading in the background; caller checks `isHeroActiveFor(id)`.
   */
  ensureForVehicle(
    vehicleId: string,
    mode: TransportMode,
    livery: LiveryConfig,
    route: string | null,
    headsign: string | null,
    emissiveBoost: number,
  ): void {
    const resolvedUrl = resolveHeroModelUrl(this.urlMap, livery.id, mode);
    if (!resolvedUrl || this.failedUrls.has(resolvedUrl)) {
      if (this.activeVehicleId) this.release();
      return;
    }

    if (this.activeVehicleId === vehicleId && this.activeUrl === resolvedUrl && this.activeGroup) {
      this.applyDynamicVisuals(route, headsign, livery.primary, emissiveBoost);
      return;
    }

    const seq = ++this.requestSeq;
    this.clearActiveInstance();
    this.activeVehicleId = vehicleId;
    this.activeUrl = resolvedUrl;

    const cached = this.templateCache.get(resolvedUrl);
    if (cached) {
      this.mountTemplate(cached, vehicleId, resolvedUrl, route, headsign, livery.primary, emissiveBoost);
      return;
    }

    void this.loadTemplate(resolvedUrl).then((tpl) => {
      if (!tpl || seq !== this.requestSeq) return;
      this.mountTemplate(tpl, vehicleId, resolvedUrl, route, headsign, livery.primary, emissiveBoost);
    });
  }

  private loadTemplate(url: string): Promise<CachedTemplate | null> {
    const existing = this.inflight.get(url);
    if (existing) return existing;

    const promise = new Promise<CachedTemplate | null>((resolve) => {
      this.loader.load(
        url,
        (gltf) => {
          const headsignMeshes: THREE.Mesh[] = [];
          const emissiveMaterials: THREE.MeshStandardMaterial[] = [];

          gltf.scene.traverse((obj) => {
            obj.frustumCulled = false;
            const mesh = obj as THREE.Mesh;
            if (!mesh.isMesh) return;
            const nameLower = mesh.name.toLowerCase();
            if (
              nameLower.includes('headsign') ||
              nameLower.includes('destination') ||
              nameLower.includes('display')
            ) {
              headsignMeshes.push(mesh);
            }
            const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            for (const m of mats) {
              const std = m as THREE.MeshStandardMaterial;
              const mName = (std?.name ?? '').toLowerCase();
              if (
                std?.isMeshStandardMaterial &&
                (mName.includes('headlight') ||
                  mName.includes('taillight') ||
                  mName.includes('lamp') ||
                  mName.includes('brake'))
              ) {
                emissiveMaterials.push(std);
              }
            }
          });

          const tpl: CachedTemplate = {
            scene: gltf.scene,
            headsignMeshes,
            emissiveMaterials,
          };
          this.templateCache.set(url, tpl);
          this.inflight.delete(url);
          resolve(tpl);
        },
        undefined,
        () => {
          this.failedUrls.add(url);
          this.inflight.delete(url);
          resolve(null);
        },
      );
    });

    this.inflight.set(url, promise);
    return promise;
  }

  private mountTemplate(
    template: CachedTemplate,
    vehicleId: string,
    url: string,
    route: string | null,
    headsign: string | null,
    accentHex: string,
    emissiveBoost: number,
  ): void {
    const clone = template.scene.clone(true);
    clone.frustumCulled = false;
    // Stay hidden until updateTransform positions the hero mesh on the first frame
    clone.visible = false;
    clone.renderOrder = 5;
    const headsignMeshes: THREE.Mesh[] = [];
    const emissiveMats: THREE.MeshStandardMaterial[] = [];

    clone.traverse((obj) => {
      obj.frustumCulled = false;
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.renderOrder = 5;
      const nameLower = mesh.name.toLowerCase();
      if (
        nameLower.includes('headsign') ||
        nameLower.includes('destination') ||
        nameLower.includes('display')
      ) {
        headsignMeshes.push(mesh);
      }
      const std = mesh.material as THREE.MeshStandardMaterial;
      const mName = (std?.name ?? '').toLowerCase();
      if (
        std?.isMeshStandardMaterial &&
        (mName.includes('headlight') ||
          mName.includes('taillight') ||
          mName.includes('lamp') ||
          mName.includes('brake'))
      ) {
        emissiveMats.push(std);
      }
    });

    this.activeVehicleId = vehicleId;
    this.activeUrl = url;
    this.activeGroup = clone;
    this.activeReady = true;
    this.activeEmissiveMats = emissiveMats;
    this.activeGroup.userData.headsignMeshes = headsignMeshes;
    this.scene.add(clone);
    this.applyDynamicVisuals(route, headsign, accentHex, emissiveBoost);
  }

  private applyDynamicVisuals(
    route: string | null,
    headsign: string | null,
    accentHex: string,
    emissiveBoost: number,
  ): void {
    for (const mat of this.activeEmissiveMats) {
      mat.emissiveIntensity = emissiveBoost;
    }
    const meshes = this.activeGroup?.userData.headsignMeshes as THREE.Mesh[] | undefined;
    if (!meshes || meshes.length === 0) return;
    const nextKey = `${route ?? ''}|${headsign ?? ''}|${accentHex}`;
    if (nextKey === this.activeHeadsignKey) return;
    const nextTex = buildHeadsignCanvasTexture(route, headsign, accentHex);
    if (!nextTex) return;
    if (this.activeHeadsignTexture) this.activeHeadsignTexture.dispose();
    this.activeHeadsignTexture = nextTex;
    this.activeHeadsignKey = nextKey;
    for (const m of meshes) {
      const mat = new THREE.MeshBasicMaterial({ map: nextTex });
      m.material = mat;
    }
  }

  updateTransform(
    localX: number,
    localY: number,
    localZ: number,
    bearingDeg: number,
    scale: number,
  ): void {
    if (!this.activeGroup) return;
    this.activeGroup.visible = true;
    this.activeGroup.position.set(localX, localY, localZ);
    this.activeGroup.rotation.set(0, -(bearingDeg * Math.PI) / 180, 0);
    this.activeGroup.scale.set(scale, scale, scale);
  }

  dispose(): void {
    this.release();
    for (const tpl of this.templateCache.values()) {
      disposeObjectTree(tpl.scene);
    }
    this.templateCache.clear();
    this.failedUrls.clear();
    this.inflight.clear();
  }
}
