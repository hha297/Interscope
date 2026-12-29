import * as THREE from 'three';
import { TilesRenderer } from '3d-tiles-renderer/three';
import { GoogleCloudAuthPlugin, ReorientationPlugin } from '3d-tiles-renderer/plugins';
import type { City3DTilesStatus } from './city3dTiles.js';

export const GOOGLE_3D_TILES_ROOT_URL = 'https://tile.googleapis.com/v1/3dtiles/root.json';
export const GOOGLE_3D_TILES_ATTRIBUTION = '© Google · Photorealistic 3D Tiles';

export interface Google3DTilesStatusEvent {
  status: City3DTilesStatus;
  attribution: string | null;
  error?: string;
}

/**
 * Manages global Google Photorealistic 3D Tiles via `3d-tiles-renderer`
 * (`GoogleCloudAuthPlugin` for dynamic session tokens + `ReorientationPlugin` for
 * WGS84 ECEF -> local meter-space ENU alignment at the active MapLibre origin).
 *
 * Strictly opt-in via `NEXT_PUBLIC_GOOGLE_3D_TILES_API_KEY` (never hardcoded).
 */
export class GooglePhotorealisticTilesManager {
  private readonly scene: THREE.Scene;
  private readonly apiKey: string;
  private readonly onStatusChange?: (event: Google3DTilesStatusEvent) => void;

  private tiles: TilesRenderer | null = null;
  private reorientation: ReorientationPlugin | null = null;
  private active = false;
  private status: City3DTilesStatus = 'idle';
  private loadedModelCount = 0;
  private originLatDeg = 0;
  private originLonDeg = 0;

  // Vertical raycaster for real-world WGS84 surface elevation alignment over Google 3D Tiles
  private readonly raycaster = new THREE.Raycaster();
  private readonly rayOrigin = new THREE.Vector3();
  private readonly rayDir = new THREE.Vector3(0, -1, 0);
  private baselineGroundY: number | null = null;
  private baselineDirty = true;
  private lastBaselineProbeMs = 0;

  constructor(
    scene: THREE.Scene,
    apiKey: string | undefined,
    onStatusChange?: (event: Google3DTilesStatusEvent) => void,
  ) {
    this.scene = scene;
    this.apiKey = (apiKey ?? '').trim();
    this.onStatusChange = onStatusChange;
  }

  hasApiKey(): boolean {
    return this.apiKey.length > 0;
  }

  isActive(): boolean {
    return this.active && this.loadedModelCount > 0;
  }

  /** Dynamically adjust screen-space error target (higher during rapid zoom to keep FPS smooth). */
  setErrorTarget(target: number): void {
    if (this.tiles) {
      this.tiles.errorTarget = target;
    }
  }

  getStatus(): City3DTilesStatus {
    return this.status;
  }

  private setStatus(status: City3DTilesStatus, error?: string): void {
    if (this.status === status && !error) return;
    this.status = status;
    this.onStatusChange?.({
      status,
      attribution: status === 'active' ? GOOGLE_3D_TILES_ATTRIBUTION : null,
      error,
    });
  }

  ensureActive(originLatDeg: number, originLonDeg: number): void {
    if (!this.hasApiKey()) return;

    this.originLatDeg = originLatDeg;
    this.originLonDeg = originLonDeg;

    if (this.tiles) {
      this.active = true;
      this.tiles.group.visible = true;
      this.updateOrigin(originLatDeg, originLonDeg);
      return;
    }

    try {
      const tiles = new TilesRenderer(GOOGLE_3D_TILES_ROOT_URL);
      tiles.errorTarget = 12;
      tiles.autoDisableRendererCulling = true;

      tiles.registerPlugin(
        new GoogleCloudAuthPlugin({
          apiToken: this.apiKey,
          autoRefreshToken: true,
          useRecommendedSettings: true,
        }) as never,
      );

      // CRITICAL: ReorientationPlugin defaults to +X=West, +Z=North (rotated 180° around Y).
      // Passing azimuth = Math.PI aligns strictly to MapLibre local space (+X=East, +Y=Up, -Z=North)
      // with determinant +1.0 (pure rigid rotation, zero mirroring / winding flip).
      const reorientation = new ReorientationPlugin({
        up: '+y',
        recenter: true,
        lat: (originLatDeg * Math.PI) / 180,
        lon: (originLonDeg * Math.PI) / 180,
        height: 0,
        azimuth: Math.PI,
      });
      tiles.registerPlugin(reorientation as never);

      tiles.group.frustumCulled = false;

      tiles.addEventListener('load-model', (e: { scene?: THREE.Object3D }) => {
        if (e?.scene) {
          e.scene.frustumCulled = false;
          e.scene.traverse((obj) => {
            obj.frustumCulled = false;
            if ((obj as THREE.Mesh).isMesh) {
              obj.renderOrder = 0;
            }
          });
        }
        this.loadedModelCount++;
        this.baselineDirty = true;
        if (this.active && this.status !== 'active') {
          this.setStatus('active');
        }
      });

      tiles.addEventListener('load-error', (e: { error?: unknown }) => {
        if (this.loadedModelCount === 0) {
          const msg = e?.error instanceof Error ? e.error.message : 'Failed to load 3D Tiles';
          this.setStatus('fallback', msg);
        }
      });

      this.tiles = tiles;
      this.reorientation = reorientation;
      this.active = true;
      this.scene.add(tiles.group);
      this.setStatus('loading');
    } catch (err) {
      const msg = err instanceof Error ? err.message : '3D Tiles init error';
      this.setStatus('fallback', msg);
    }
  }

  updateOrigin(originLatDeg: number, originLonDeg: number): void {
    const moved =
      Math.abs(originLatDeg - this.originLatDeg) > 1e-4 ||
      Math.abs(originLonDeg - this.originLonDeg) > 1e-4;
    if (!moved) return;
    this.originLatDeg = originLatDeg;
    this.originLonDeg = originLonDeg;
    this.baselineGroundY = null;
    this.baselineDirty = true;
    this.reorientation?.transformLatLonHeightToOrigin(
      (originLatDeg * Math.PI) / 180,
      (originLonDeg * Math.PI) / 180,
      0,
      Math.PI,
      0,
      0,
    );
  }

  pause(): void {
    this.active = false;
    if (this.tiles) {
      this.tiles.group.visible = false;
    }
    if (this.status === 'active' || this.status === 'loading') {
      this.setStatus('idle');
    }
  }

  update(camera: THREE.Camera, renderer: THREE.WebGLRenderer): void {
    if (!this.active || !this.tiles) return;
    try {
      this.tiles.setCamera(camera);
      this.tiles.setResolutionFromRenderer(camera, renderer);
      this.tiles.update();
    } catch {
      // Safe guard if WebGL context is resetting
    }
  }

  /**
   * Returns the probed city street-level WGS84 ellipsoidal height (in local Three.js meters)
   * relative to `height = 0` at the active origin, or `null` before tiles load.
   */
  getBaselineGroundY(): number | null {
    return this.baselineGroundY;
  }

  /**
   * Casts a single vertical ray straight down onto loaded Google Photorealistic 3D Tiles
   * at local meter coordinates `(localX, localZ)`. Collects ALL valid hits and prefers
   * street/ground-level intersections over rooftops, balconies, or tree canopies.
   */
  sampleElevationAt(
    localX: number,
    localZ: number,
    opts?: { prevY?: number | null; maxStepUpMeters?: number; maxStepDownMeters?: number },
  ): number | null {
    if (!this.active || !this.tiles || this.loadedModelCount === 0) return null;
    try {
      this.tiles.group.updateMatrixWorld(true);
      this.rayOrigin.set(localX, 600, localZ);
      this.raycaster.set(this.rayOrigin, this.rayDir);
      this.raycaster.near = 1;
      this.raycaster.far = 1200;

      const hits = this.raycaster.intersectObject(this.tiles.group, true);
      if (hits.length === 0) return null;

      // Filter to reasonable urban ellipsoidal elevation bounds [-120m .. +450m]
      const valid = hits
        .map((h) => h.point.y)
        .filter((y) => Number.isFinite(y) && y >= -120 && y <= 450);
      if (valid.length === 0) return null;

      const prevY = opts?.prevY ?? null;
      const maxStepUp = opts?.maxStepUpMeters ?? 4.5;
      const maxStepDown = opts?.maxStepDownMeters ?? 8.0;
      const baseline = this.baselineGroundY;

      // 1. If we already have a trusted road height for this vehicle, strictly clamp deltas
      //    so passing beneath an overhang or next to a building ledge never snaps onto a roof.
      if (prevY !== null && Number.isFinite(prevY)) {
        const clamped = valid.filter((y) => y >= prevY - maxStepDown && y <= prevY + maxStepUp);
        if (clamped.length > 0) {
          // Pick the hit closest to the previous road elevation (prefer lower ground on ties)
          clamped.sort((a, b) => Math.abs(a - prevY) - Math.abs(b - prevY) || a - b);
          return clamped[0]!;
        }
        return null;
      }

      // 2. First sample for this vehicle: prefer the LOWEST street/ground-level hit near baseline
      //    instead of the highest rooftop/canopy hit returned first from y = 600.
      if (baseline !== null && Number.isFinite(baseline)) {
        const streetBand = valid.filter((y) => y >= baseline - 12 && y <= baseline + 5.5);
        if (streetBand.length > 0) {
          streetBand.sort((a, b) => a - b);
          return streetBand[0]!;
        }
        // Fallback: reject wild roof outliers (> baseline + 10m)
        const reasonable = valid.filter((y) => y <= baseline + 10);
        if (reasonable.length > 0) {
          reasonable.sort((a, b) => a - b);
          return reasonable[0]!;
        }
        return null;
      }

      // 3. Before baseline is known (used by baseline probe itself): return the lowest hit
      valid.sort((a, b) => a - b);
      return valid[0] ?? null;
    } catch {
      return null;
    }
  }

  /**
   * Samples a 9-point cross near the active city origin to determine street-level
   * WGS84 ellipsoidal elevation (15th percentile so streets/water win over buildings).
   */
  ensureBaselineProbe(nowMs: number): void {
    if (!this.active || !this.tiles || this.loadedModelCount === 0) return;
    if (!this.baselineDirty && this.baselineGroundY !== null) return;
    if (nowMs - this.lastBaselineProbeMs < 800) return;

    this.lastBaselineProbeMs = nowMs;
    const offsets: Array<[number, number]> = [
      [0, 0],
      [25, 0],
      [-25, 0],
      [0, 25],
      [0, -25],
      [45, 0],
      [-45, 0],
      [0, 45],
      [0, -45],
    ];
    const samples: number[] = [];
    for (const [ox, oz] of offsets) {
      const y = this.sampleElevationAt(ox, oz);
      if (y !== null) samples.push(y);
    }

    if (samples.length > 0) {
      samples.sort((a, b) => a - b);
      // 15th percentile guarantees true road/platform floor over adjacent rooftops
      const idx = Math.floor((samples.length - 1) * 0.15);
      this.baselineGroundY = samples[idx] ?? samples[0]!;
      this.baselineDirty = false;
    }
  }

  dispose(): void {
    this.active = false;
    this.loadedModelCount = 0;
    this.baselineGroundY = null;
    this.baselineDirty = true;
    if (this.tiles) {
      this.scene.remove(this.tiles.group);
      try {
        this.tiles.dispose();
      } catch {
        // Ignore teardown errors
      }
      this.tiles = null;
      this.reorientation = null;
    }
    this.setStatus('idle');
  }
}
