import maplibregl from 'maplibre-gl';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { BBox } from '@interscope/shared-types';

export type City3DTilesStatus = 'idle' | 'loading' | 'active' | 'fallback';

export interface City3DTilesetEntry {
  id: string;
  name: string;
  country: string;
  bbox: BBox;
  minZoom: number;
  tilesetUrl: string;
  format?: '3dtiles';
  envVar?: string;
  license: string;
  attribution: string;
}

export interface City3DTilesStatusEvent {
  status: City3DTilesStatus;
  tileset: City3DTilesetEntry | null;
  error?: string;
}

export const DEFAULT_CITY_3D_TILESETS: City3DTilesetEntry[] = [
  {
    id: 'fi-helsinki-3d',
    name: 'Helsinki City 3D Mesh',
    country: 'FI',
    bbox: [24.83, 60.13, 25.19, 60.27],
    minZoom: 15.0,
    tilesetUrl: '',
    envVar: 'NEXT_PUBLIC_TILES3D_FI_HELSINKI_URL',
    license: 'CC BY 4.0',
    attribution: 'City of Helsinki 3D City Models',
  },
  {
    id: 'ee-tallinn-3d',
    name: 'Tallinn 3D City Model',
    country: 'EE',
    bbox: [24.64, 59.38, 24.88, 59.49],
    minZoom: 15.0,
    tilesetUrl: '',
    envVar: 'NEXT_PUBLIC_TILES3D_EE_TALLINN_URL',
    license: 'Open Data',
    attribution: 'Tallinn Urban Planning Department',
  },
  {
    id: 'no-oslo-3d',
    name: 'Oslo 3D City Model',
    country: 'NO',
    bbox: [10.65, 59.87, 10.85, 59.96],
    minZoom: 15.0,
    tilesetUrl: '',
    envVar: 'NEXT_PUBLIC_TILES3D_NO_OSLO_URL',
    license: 'NLOD 2.0',
    attribution: 'Oslo Kommune / Kartverket',
  },
  {
    id: 'de-berlin-3d',
    name: 'Berlin LoD2 3D Buildings',
    country: 'DE',
    bbox: [13.28, 52.45, 13.52, 52.57],
    minZoom: 15.0,
    tilesetUrl: '',
    envVar: 'NEXT_PUBLIC_TILES3D_DE_BERLIN_URL',
    license: 'dl-de/by-2-0',
    attribution: 'Berlin Partner / FIS-Broker',
  },
  {
    id: 'us-nyc-3d',
    name: 'New York City 3D Buildings',
    country: 'US',
    bbox: [-74.05, 40.68, -73.9, 40.82],
    minZoom: 15.0,
    tilesetUrl: '',
    envVar: 'NEXT_PUBLIC_TILES3D_US_NYC_URL',
    license: 'NYC Open Data',
    attribution: 'NYC DoITT',
  },
  {
    id: 'jp-tokyo-3d',
    name: 'Tokyo Plateau 3D City Model',
    country: 'JP',
    bbox: [139.67, 35.62, 139.82, 35.74],
    minZoom: 15.0,
    tilesetUrl: '',
    envVar: 'NEXT_PUBLIC_TILES3D_JP_TOKYO_URL',
    license: 'CC BY 4.0',
    attribution: 'Project PLATEAU / MLIT Japan',
  },
];

/**
 * Merge base 3D Tileset entries, optional JSON override, and per-entry env var URLs
 * without ever hardcoding commercial API keys.
 */
export function resolveCity3DTilesets(
  entries?: City3DTilesetEntry[],
  envOverrides?: Record<string, string | undefined>,
  jsonOverride?: string,
): City3DTilesetEntry[] {
  let base: City3DTilesetEntry[] = entries ? [...entries] : [...DEFAULT_CITY_3D_TILESETS];
  if (jsonOverride?.trim()) {
    try {
      const parsed = JSON.parse(jsonOverride) as { tilesets?: City3DTilesetEntry[] } | City3DTilesetEntry[];
      const list = Array.isArray(parsed) ? parsed : parsed.tilesets;
      if (Array.isArray(list) && list.length > 0) {
        base = list;
      }
    } catch {
      // Ignore malformed JSON override; keep base registry
    }
  }

  return base.map((entry) => {
    const envUrl = entry.envVar && envOverrides ? envOverrides[entry.envVar]?.trim() : '';
    return {
      ...entry,
      tilesetUrl: envUrl || entry.tilesetUrl.trim(),
    };
  });
}

export function findMatchingCity3DTileset(
  entries: City3DTilesetEntry[],
  lat: number,
  lon: number,
  zoom: number,
): City3DTilesetEntry | null {
  for (const entry of entries) {
    if (!entry.tilesetUrl || zoom < entry.minZoom) continue;
    const [minLon, minLat, maxLon, maxLat] = entry.bbox;
    if (lon >= minLon && lon <= maxLon && lat >= minLat && lat <= maxLat) {
      return entry;
    }
  }
  return null;
}

/**
 * Extract embedded GLB binary from a 3D Tiles `.b3dm` (Batched 3D Model) buffer.
 * Returns `null` if the buffer is not a valid b3dm payload.
 */
export function extractGlbFromB3dm(buffer: ArrayBuffer): ArrayBuffer | null {
  if (buffer.byteLength < 28) return null;
  const view = new DataView(buffer);
  const magic =
    String.fromCharCode(view.getUint8(0)) +
    String.fromCharCode(view.getUint8(1)) +
    String.fromCharCode(view.getUint8(2)) +
    String.fromCharCode(view.getUint8(3));
  if (magic !== 'b3dm') return null;

  const featureJsonLen = view.getUint32(12, true);
  const featureBinLen = view.getUint32(16, true);
  const batchJsonLen = view.getUint32(20, true);
  const batchBinLen = view.getUint32(24, true);
  const glbOffset = 28 + featureJsonLen + featureBinLen + batchJsonLen + batchBinLen;
  if (glbOffset >= buffer.byteLength) return null;
  return buffer.slice(glbOffset);
}

function collectTileUris(node: unknown, baseUrl: string, out: string[], limit: number): void {
  if (!node || typeof node !== 'object' || out.length >= limit) return;
  const rec = node as {
    content?: { uri?: string; url?: string };
    children?: unknown[];
  };
  const rel = rec.content?.uri ?? rec.content?.url;
  if (typeof rel === 'string' && rel.trim().length > 0 && /\.(glb|gltf|b3dm)(\?|$)/i.test(rel)) {
    try {
      out.push(new URL(rel, baseUrl).toString());
    } catch {
      // Ignore malformed relative URI
    }
  }
  if (Array.isArray(rec.children)) {
    for (const child of rec.children) {
      if (out.length >= limit) break;
      collectTileUris(child, baseUrl, out, limit);
    }
  }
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

const MAX_MOUNTED_TILES = 24;

/**
 * Lazy-loading regional 3D Tiles manager (active ONLY in `'high'` quality when inside
 * a configured city bbox). Falls back seamlessly to global textured `fill-extrusion`
 * whenever unconfigured, loading, or failed.
 */
export class City3DTilesManager {
  private readonly scene: THREE.Scene;
  private readonly group = new THREE.Group();
  private readonly loader = new GLTFLoader();
  private readonly entries: City3DTilesetEntry[];
  private readonly failedIds = new Set<string>();
  private readonly onActiveChange?: (tileset: City3DTilesetEntry | null) => void;
  private readonly onStatusChange?: (event: City3DTilesStatusEvent) => void;

  private activeEntry: City3DTilesetEntry | null = null;
  private status: City3DTilesStatus = 'idle';
  private mountedCount = 0;
  private loadSeq = 0;

  constructor(
    scene: THREE.Scene,
    entries: City3DTilesetEntry[],
    onActiveChange?: (tileset: City3DTilesetEntry | null) => void,
    onStatusChange?: (event: City3DTilesStatusEvent) => void,
  ) {
    this.scene = scene;
    this.entries = entries;
    this.onActiveChange = onActiveChange;
    this.onStatusChange = onStatusChange;
    this.group.frustumCulled = false;
    this.group.visible = false;
    this.scene.add(this.group);
  }

  getStatus(): City3DTilesStatus {
    return this.status;
  }

  private setStatus(status: City3DTilesStatus, tileset: City3DTilesetEntry | null, error?: string): void {
    if (this.status === status && this.activeEntry?.id === tileset?.id && !error) return;
    this.status = status;
    this.onStatusChange?.({ status, tileset, error });
  }

  /** Non-null ONLY once at least 1 3D tile mesh is mounted and ready for z-fighting cutout. */
  getActiveTileset(): City3DTilesetEntry | null {
    return this.mountedCount > 0 ? this.activeEntry : null;
  }

  getActiveCutoutBbox(): BBox | null {
    return this.mountedCount > 0 && this.activeEntry ? this.activeEntry.bbox : null;
  }

  evaluateCamera(
    lat: number,
    lon: number,
    zoom: number,
    quality: 'high' | 'balanced' | 'battery_saver',
    originMerc: maplibregl.MercatorCoordinate,
    originScale: number,
  ): void {
    if (quality !== 'high') {
      this.clearActive();
      return;
    }

    const matched = findMatchingCity3DTileset(this.entries, lat, lon, zoom);
    if (!matched || this.failedIds.has(matched.id)) {
      this.clearActive();
      return;
    }

    if (this.activeEntry?.id === matched.id) return;

    this.clearActive();
    this.activeEntry = matched;
    this.setStatus('loading', matched);
    const seq = ++this.loadSeq;
    void this.loadTileset(matched, seq, lat, lon, originMerc, originScale);
  }

  private async loadTileset(
    entry: City3DTilesetEntry,
    seq: number,
    anchorLat: number,
    anchorLon: number,
    originMerc: maplibregl.MercatorCoordinate,
    originScale: number,
  ): Promise<void> {
    try {
      const res = await fetch(entry.tilesetUrl);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as { root?: unknown };
      if (seq !== this.loadSeq) return;

      const tileUrls: string[] = [];
      collectTileUris(json.root, entry.tilesetUrl, tileUrls, MAX_MOUNTED_TILES);
      if (tileUrls.length === 0) throw new Error('No renderable tile URIs');

      const merc = maplibregl.MercatorCoordinate.fromLngLat([anchorLon, anchorLat], 0);
      const lx = (merc.x - originMerc.x) / originScale;
      const lz = (merc.y - originMerc.y) / originScale;
      const latScale = merc.meterInMercatorCoordinateUnits() / originScale;

      let loadedAny = false;
      for (const tileUrl of tileUrls) {
        if (seq !== this.loadSeq) return;
        const tileRes = await fetch(tileUrl);
        if (!tileRes.ok) continue;
        const rawBuf = await tileRes.arrayBuffer();
        const glbBuf = tileUrl.toLowerCase().includes('.b3dm')
          ? extractGlbFromB3dm(rawBuf)
          : rawBuf;
        if (!glbBuf) continue;

        await new Promise<void>((resolve) => {
          this.loader.parse(
            glbBuf,
            tileUrl,
            (gltf) => {
              if (seq !== this.loadSeq) {
                disposeObjectTree(gltf.scene);
                resolve();
                return;
              }
              gltf.scene.frustumCulled = false;
              gltf.scene.traverse((obj) => {
                obj.frustumCulled = false;
                if ((obj as THREE.Mesh).isMesh) {
                  obj.renderOrder = 0;
                }
              });
              gltf.scene.position.set(lx, 0, lz);
              gltf.scene.scale.set(latScale, latScale, latScale);
              this.group.add(gltf.scene);
              this.mountedCount++;
              loadedAny = true;
              resolve();
            },
            () => resolve(),
          );
        });
      }

      if (seq !== this.loadSeq) return;
      if (loadedAny) {
        this.group.visible = true;
        this.setStatus('active', entry);
        this.onActiveChange?.(entry);
      } else {
        this.failedIds.add(entry.id);
        this.clearActive('fallback', 'No tiles loaded');
      }
    } catch (err) {
      this.failedIds.add(entry.id);
      if (seq === this.loadSeq) {
        this.clearActive('fallback', err instanceof Error ? err.message : 'Load failed');
      }
    }
  }

  private clearActive(nextStatus: City3DTilesStatus = 'idle', error?: string): void {
    this.loadSeq++;
    const hadMounted = this.mountedCount > 0;
    this.group.visible = false;
    for (const child of [...this.group.children]) {
      this.group.remove(child);
      disposeObjectTree(child);
    }
    this.mountedCount = 0;
    this.activeEntry = null;
    this.setStatus(nextStatus, null, error);
    if (hadMounted) {
      this.onActiveChange?.(null);
    }
  }

  dispose(): void {
    this.clearActive();
    this.scene.remove(this.group);
    this.failedIds.clear();
  }
}
