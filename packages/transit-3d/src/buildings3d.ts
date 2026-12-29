import type { Map as MapLibreMap } from 'maplibre-gl';
import type { BBox } from '@interscope/shared-types';
import { normalizeMapStyleId, type MapStyleInput } from './mapStyles.js';

export type BuildingTheme = 'light' | 'dark' | 'satellite';
export type BuildingTier = 'low' | 'mid' | 'high';

export const CUSTOM_BUILDING_3D_LAYER_ID = 'interscope-buildings-3d';
export const BUILDING_FACADE_MIN_ZOOM = 17.5;

export const FACADE_PATTERN_IDS: Record<BuildingTheme, Record<BuildingTier, string>> = {
  light: {
    low: 'interscope-facade-light-low',
    mid: 'interscope-facade-light-mid',
    high: 'interscope-facade-light-high',
  },
  dark: {
    low: 'interscope-facade-dark-low',
    mid: 'interscope-facade-dark-mid',
    high: 'interscope-facade-dark-high',
  },
  satellite: {
    low: 'interscope-facade-satellite-low',
    mid: 'interscope-facade-satellite-mid',
    high: 'interscope-facade-satellite-high',
  },
};

export interface FacadeImageData {
  width: number;
  height: number;
  data: Uint8Array;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = Number.parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function hash2d(x: number, y: number): number {
  const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return v - Math.floor(v);
}

/**
 * Pure CPU 64x64 seamless architectural facade/window pattern generator.
 * Works identically in browser WebGL and Node/Vitest without DOM canvas dependencies.
 */
export function renderFacadePatternImage(
  theme: BuildingTheme,
  tier: BuildingTier,
): FacadeImageData {
  const size = 64;
  const data = new Uint8Array(size * size * 4);

  const palettes: Record<
    BuildingTheme,
    Record<
      BuildingTier,
      { wall: string; mortar: string; glass: string; litGlass?: string; frame: string }
    >
  > = {
    light: {
      low: { wall: '#DED7CC', mortar: '#D2C9BC', glass: '#C3BCB0', frame: '#E5DFD5' },
      mid: { wall: '#D4CCC0', mortar: '#C7BEB1', glass: '#B8B1A5', frame: '#DCD5CA' },
      high: { wall: '#C3CBD3', mortar: '#B4BDC6', glass: '#A9B4BF', frame: '#CCD3DA' },
    },
    dark: {
      low: { wall: '#2B323D', mortar: '#242A34', glass: '#212731', litGlass: '#6B5E48', frame: '#323A47' },
      mid: { wall: '#2F3643', mortar: '#272E39', glass: '#242B36', litGlass: '#6B5E48', frame: '#363E4D' },
      high: { wall: '#343C4B', mortar: '#2B3240', glass: '#28313F', litGlass: '#6B5E48', frame: '#3C4556' },
    },
    satellite: {
      low: { wall: '#CCC6BC', mortar: '#C0B9AE', glass: '#B3ADA3', frame: '#D4CEC5' },
      mid: { wall: '#C3BEB5', mortar: '#B6B1A7', glass: '#A8A49B', frame: '#CBC6BD' },
      high: { wall: '#B6BDC5', mortar: '#A9B1BA', glass: '#9CA6B0', frame: '#BFC6CE' },
    },
  };

  const pal = palettes[theme][tier];
  const wallRgb = hexToRgb(pal.wall);
  const mortarRgb = hexToRgb(pal.mortar);
  const glassRgb = hexToRgb(pal.glass);
  const litRgb = pal.litGlass ? hexToRgb(pal.litGlass) : glassRgb;
  const frameRgb = hexToRgb(pal.frame);

  const cellW = tier === 'high' ? 8 : 16;
  const cellH = 16;
  const winPadX = tier === 'high' ? 1 : 3;
  const winPadTop = tier === 'high' ? 2 : 3;
  const winPadBottom = tier === 'high' ? 2 : 4;

  for (let y = 0; y < size; y++) {
    const row = Math.floor(y / cellH);
    const ly = y % cellH;

    for (let x = 0; x < size; x++) {
      const col = Math.floor(x / cellW);
      const lx = x % cellW;

      let r = wallRgb[0];
      let g = wallRgb[1];
      let b = wallRgb[2];

      // Horizontal floor slab band / cornice line
      if (ly === 0 || ly === cellH - 1) {
        r = mortarRgb[0];
        g = mortarRgb[1];
        b = mortarRgb[2];
      } else if (
        lx >= winPadX &&
        lx < cellW - winPadX &&
        ly >= winPadTop &&
        ly < cellH - winPadBottom
      ) {
        // Window glass pane (subtle low-contrast tint; sparse warm lit windows in dark mode)
        const isLit = theme === 'dark' && hash2d(col + row * 7, row * 13 + (tier === 'high' ? 3 : 1)) > 0.82;
        const pane = isLit ? litRgb : glassRgb;
        const shade = ly === winPadTop ? 0.94 : 1.0;
        r = Math.round(pane[0] * shade);
        g = Math.round(pane[1] * shade);
        b = Math.round(pane[2] * shade);
      } else if (
        lx >= winPadX - 1 &&
        lx <= cellW - winPadX &&
        ly >= winPadTop - 1 &&
        ly <= cellH - winPadBottom
      ) {
        // Subtle sill / window frame highlight
        r = frameRgb[0];
        g = frameRgb[1];
        b = frameRgb[2];
      } else if (tier !== 'high' && lx === 0) {
        // Subtle vertical facade bay seam
        r = mortarRgb[0];
        g = mortarRgb[1];
        b = mortarRgb[2];
      }

      const idx = (y * size + x) * 4;
      data[idx + 0] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = 255;
    }
  }

  return { width: size, height: size, data };
}

export function bboxToGeoJsonPolygon(bbox: BBox): {
  type: 'Polygon';
  coordinates: [Array<[number, number]>];
} {
  const [minLon, minLat, maxLon, maxLat] = bbox;
  return {
    type: 'Polygon',
    coordinates: [
      [
        [minLon, minLat],
        [maxLon, minLat],
        [maxLon, maxLat],
        [minLon, maxLat],
        [minLon, minLat],
      ],
    ],
  };
}

export interface BuildingRealismApplyOptions {
  styleReady: boolean;
  styleId: MapStyleInput;
  quality: 'high' | 'balanced' | 'battery_saver';
  zoom: number;
  facadeDetail: boolean;
  activeCutoutBbox: BBox | null;
  /** When true (e.g. Satellite / Google 3D Tiles mode), hides fill-extrusion completely to avoid z-fighting. */
  hideAll?: boolean;
  beforeLayerId?: string;
}

const SAFE_HEIGHT_EXPR = [
  'coalesce',
  ['to-number', ['get', 'render_height']],
  ['to-number', ['get', 'height']],
  10.5,
];

const SAFE_BASE_EXPR = [
  'coalesce',
  ['to-number', ['get', 'render_min_height']],
  ['to-number', ['get', 'min_height']],
  0,
];

/**
 * Deterministic data-driven building color expression combining safe height
 * and per-feature `id` hash so adjacent city blocks separate calmly without noisy grid tiling.
 */
export function buildBuildingColorExpression(theme: BuildingTheme): unknown[] {
  const variant = ['%', ['abs', ['to-number', ['id'], 0]], 7];
  const tone = ['+', SAFE_HEIGHT_EXPR, ['*', variant, 2.5]];

  const palettes: Record<BuildingTheme, [string, string, string, string]> = {
    light: ['#E4DED5', '#D8D2C8', '#CBC8C2', '#BFC3C8'],
    dark: ['#2A303A', '#2F3643', '#343C4B', '#3A4456'],
    satellite: ['#D2CCC2', '#C6C1B8', '#BAB8B3', '#ADB2B8'],
  };
  const [c0, c1, c2, c3] = palettes[theme];
  return ['interpolate', ['linear'], tone, 0, c0, 12, c1, 28, c2, 60, c3];
}

/**
 * Manages global tiered 3D building realism across OpenFreeMap `street`, `dark`, and `satellite`:
 * - Overview (`zoom < 17.5`) / `battery_saver`: calm data-driven `fill-extrusion-color` + vertical gradient
 * - Close-up (`zoom >= 17.5` in `balanced`/`high` with `facadeDetail`): low-contrast facade pattern
 * - Automatic z-fighting cutout when a regional 3D Tileset is actively mounted
 */
export class BuildingRealismManager {
  private readonly patternLookup = new Map<string, { theme: BuildingTheme; tier: BuildingTier }>();
  private lastSignature = '';
  private lastFacadeActive = false;

  constructor() {
    for (const theme of ['light', 'dark', 'satellite'] as const) {
      for (const tier of ['low', 'mid', 'high'] as const) {
        this.patternLookup.set(FACADE_PATTERN_IDS[theme][tier], { theme, tier });
      }
    }
  }

  isFacadeActive(): boolean {
    return this.lastFacadeActive;
  }

  reset(): void {
    this.lastSignature = '';
    this.lastFacadeActive = false;
  }

  registerPatterns(map: MapLibreMap | null): void {
    if (!map) return;
    for (const [id, spec] of this.patternLookup.entries()) {
      try {
        if (!map.hasImage(id)) {
          const img = renderFacadePatternImage(spec.theme, spec.tier);
          map.addImage(id, img, { pixelRatio: 1 });
        }
      } catch {
        // Style might still be transitioning; styleimagemissing will retry
      }
    }
  }

  handleMissingImage(map: MapLibreMap | null, imageId: string): boolean {
    if (!map) return false;
    const spec = this.patternLookup.get(imageId);
    if (!spec) return false;
    try {
      if (!map.hasImage(imageId)) {
        const img = renderFacadePatternImage(spec.theme, spec.tier);
        map.addImage(imageId, img, { pixelRatio: 1 });
      }
      return true;
    } catch {
      return false;
    }
  }

  apply(map: MapLibreMap | null, options: BuildingRealismApplyOptions): void {
    if (!map || !options.styleReady) return;

    const layers = map.getStyle()?.layers ?? [];
    let targetLayerId: string | null = null;
    for (const l of layers) {
      if (l.type === 'fill-extrusion' && (l.id === 'building-3d' || l.id === CUSTOM_BUILDING_3D_LAYER_ID)) {
        targetLayerId = l.id;
        break;
      }
    }

    if (!targetLayerId) {
      const buildingFill = layers.find(
        (l) => (l as { 'source-layer'?: string })['source-layer'] === 'building' && 'source' in l,
      ) as { source?: string } | undefined;
      if (!buildingFill?.source) return;

      try {
        map.addLayer(
          {
            id: CUSTOM_BUILDING_3D_LAYER_ID,
            type: 'fill-extrusion',
            source: buildingFill.source,
            'source-layer': 'building',
            minzoom: 14,
            filter: ['!', ['has', 'hide_3d']],
            paint: {
              'fill-extrusion-base': SAFE_BASE_EXPR as never,
              'fill-extrusion-height': SAFE_HEIGHT_EXPR as never,
              'fill-extrusion-vertical-gradient': true,
              'fill-extrusion-opacity': 0.92,
              'fill-extrusion-color': '#D8D2C8',
            },
          },
          options.beforeLayerId,
        );
        targetLayerId = CUSTOM_BUILDING_3D_LAYER_ID;
        this.lastSignature = '';
      } catch {
        return;
      }
    }

    const normStyle = normalizeMapStyleId(options.styleId);
    const theme: BuildingTheme =
      normStyle === 'open-dark'
        ? 'dark'
        : normStyle === 'google-satellite'
          ? 'satellite'
          : 'light';
    // Never apply tiled `fill-extrusion-pattern` (MapLibre tiles it onto roofs too, creating grid noise).
    // Keep buildings clean with smooth `fill-extrusion-color` + vertical gradient across all map styles.
    const useFacade = false;
    const cutoutKey = options.activeCutoutBbox ? options.activeCutoutBbox.join(',') : '';
    const sig = `${targetLayerId}|${theme}|${options.quality}|${useFacade ? 1 : 0}|${options.hideAll ? 1 : 0}|${cutoutKey}`;
    if (sig === this.lastSignature) return;

    this.lastSignature = sig;
    this.lastFacadeActive = useFacade;

    if (options.hideAll) {
      map.setLayoutProperty(targetLayerId, 'visibility', 'none');
      return;
    }

    // Always enforce safe non-null numeric height expressions & calm per-building color variation
    map.setPaintProperty(targetLayerId, 'fill-extrusion-height', SAFE_HEIGHT_EXPR as never);
    map.setPaintProperty(targetLayerId, 'fill-extrusion-base', SAFE_BASE_EXPR as never);
    map.setPaintProperty(targetLayerId, 'fill-extrusion-vertical-gradient', true);
    map.setPaintProperty(
      targetLayerId,
      'fill-extrusion-color',
      buildBuildingColorExpression(theme) as never,
    );

    if (options.quality === 'battery_saver') {
      map.setLayoutProperty(
        targetLayerId,
        'visibility',
        normStyle === 'google-satellite' ? 'none' : 'visible',
      );
      map.setPaintProperty(targetLayerId, 'fill-extrusion-pattern', undefined as never);
      map.setPaintProperty(targetLayerId, 'fill-extrusion-opacity', 0.88);
    } else {
      map.setLayoutProperty(targetLayerId, 'visibility', 'visible');
      map.setPaintProperty(targetLayerId, 'fill-extrusion-pattern', undefined as never);
      map.setPaintProperty(
        targetLayerId,
        'fill-extrusion-opacity',
        normStyle === 'google-satellite' ? 0.8 : 0.92,
      );
    }

    // Apply balanced directional shading across walls & roofs
    const setLightFn = (map as unknown as { setLight?: (light: Record<string, unknown>) => void }).setLight;
    if (typeof setLightFn === 'function') {
      try {
        map.setLight({
          anchor: 'viewport',
          position: [1.35, 215, 38],
          color: theme === 'dark' ? '#9BB8FF' : '#FFF8ED',
          intensity: theme === 'dark' ? 0.35 : 0.42,
        });
      } catch {
        // Ignore on custom styles lacking light support
      }
    }

    // Z-fighting cutout when regional 3D Tiles are mounted
    const baseFilter: unknown[] = ['!', ['has', 'hide_3d']];
    if (options.activeCutoutBbox) {
      map.setFilter(targetLayerId, [
        'all',
        baseFilter,
        ['!', ['within', bboxToGeoJsonPolygon(options.activeCutoutBbox)]],
      ] as never);
    } else {
      map.setFilter(targetLayerId, baseFilter as never);
    }
  }
}
