import { activateClassRegistryForEngine } from './classRegistryShim.js';
import maplibregl, {
  type CustomLayerInterface,
  type GeoJSONSource,
  type Map as MapLibreMap,
} from 'maplibre-gl';
import mapboxgl from 'mapbox-gl';
import * as THREE from 'three';
import {
  classifyVehicleOperationalState,
  destinationPoint,
  haversineDistanceMeters,
  shortestAngleDelta,
  type BBox,
  type RegionRuntimeStatus,
  type ServerWsMessage,
  type TransportMode,
  type UnifiedVehicle,
  type VehicleRouteDetail,
} from '@interscope/shared-types';
import {
  applyFollowAtmosphere,
  computeChaseCameraParams,
  computeHorizonScreenRatio,
  getAtmospherePreset,
} from './atmosphere.js';
import {
  BUILDING_FACADE_MIN_ZOOM,
  BuildingRealismManager,
  CUSTOM_BUILDING_3D_LAYER_ID,
} from './buildings3d.js';
import {
  City3DTilesManager,
  resolveCity3DTilesets,
  type City3DTilesStatus,
  type City3DTilesetEntry,
} from './city3dTiles.js';
import {
  resolveBatterySaverProfile,
  resolveVehiclePhysicalProfile,
  sampleConsistSegmentPoses,
  type RouteConsistOverrideMap,
} from './consist.js';
import { ConsistInstancedManager } from './consistInstancer.js';
import {
  GOOGLE_3D_TILES_ATTRIBUTION,
  GooglePhotorealisticTilesManager,
} from './google3dTiles.js';
import { StarfieldBackdrop } from './starfield.js';
import { HeroModelManager, type HeroModelUrlMap } from './heroModels.js';
import {
  CorridorTrackManager,
  sampleRouteAheadBearing,
  smoothCorridorPolyline,
  smoothGeoPolyline,
  type LocalPoint,
} from './railTrack.js';
import { StreetCorridorStyler } from './streetCorridor.js';
import {
  applyVehicleUpdate,
  sampleInterpolatedPose,
  type InterpolatedVehicleState,
} from './interpolation.js';
import { MODEL_DIMENSIONS, resolveLivery } from './livery.js';
import {
  buildHeadingIconId,
  buildIllustrationImageId,
  buildMarkerBadgeSpec,
  renderHeadingIconImage,
  renderMarkerBadgeImage,
  renderVehicleIllustrationImage,
  type MarkerBadgeSpec,
  type ModeLabelMap,
} from './markers.js';
import {
  DEFAULT_MAP_STYLE_ID,
  DEFAULT_ORTHOPHOTO_OVERLAYS,
  MAPBOX_STANDARD_STYLE_URL,
  MODE_ELEVATION_OFFSET_METERS,
  SATELLITE_LAYER_ID,
  SATELLITE_PAINT_DEFAULTS,
  SATELLITE_SOURCE_ID,
  buildEmptyBackdropStyleSpec,
  buildOsmStandardStyleSpec,
  getMapStyleOption,
  isDarkChromeStyle,
  normalizeMapStyleId,
  orthophotoLayerId,
  resolveBasemapProvider,
  resolveLightPresetFromTime,
  resolveMapStyle,
  resolveSatelliteSourceConfig,
  transformMapboxUrl,
  usesNativeMapboxEngine,
  type BasemapProvider,
  type MapStyleId,
  type MapStyleInput,
  type MapboxLightPreset,
  type MapboxStandardTheme,
  type OrthophotoOverlayConfig,
} from './mapStyles.js';
import { VehicleModelFactory, type VehicleVisualState } from './models.js';

export type EngineQuality = 'high' | 'balanced' | 'battery_saver';
export type CameraMode = 'free' | 'follow' | 'follow3d' | 'pov';
export type VehicleRenderMode = 'auto' | '3d' | 'icon2d' | 'illustration2d';

export interface VehicleCountsByMode {
  total: number;
  bus: number;
  tram: number;
  metro: number;
  train: number;
  ferry: number;
}

export interface Transit3DEngineOptions {
  container: HTMLElement;
  wsUrl: string;
  region?: string;
  styleUrl?: string;
  darkStyleUrl?: string;
  /** Optional custom satellite raster tile URL template (`{z}/{y}/{x}`). */
  satelliteTileUrl?: string;
  /**
   * Optional Mapbox public access token (`pk.*`). When provided without `satelliteTileUrl`,
   * MapLibre uses high-resolution global Mapbox Satellite raster tiles automatically.
   */
  mapboxAccessToken?: string;
  /**
   * Regional open-data ultra-HD orthophoto overlays layered strictly above the global
   * satellite basemap and strictly below road/place labels, routes, and 3D vehicles.
   * Defaults to `DEFAULT_ORTHOPHOTO_OVERLAYS`. Pass `[]` to use only the global basemap.
   */
  orthophotoOverlays?: OrthophotoOverlayConfig[];
  mapStyleId?: MapStyleInput;
  vehicleRenderMode?: VehicleRenderMode;
  modeLabels?: ModeLabelMap;
  theme?: MapStyleInput;
  center?: [number, number]; // [lon, lat]
  /** Optional municipal bounding box `[minLon, minLat, maxLon, maxLat]` to restrict displayed vehicles & counts to a single city sharing a regional feed. */
  cityBounds?: BBox | null;
  zoom?: number;
  pitch?: number;
  bearing?: number;
  quality?: EngineQuality;
  modes?: TransportMode[];
  show3DModels?: boolean;
  showMarkers?: boolean;
  showUnderground?: boolean;
  /** Optional hero `.glb` asset URLs keyed by `liveryId` or `mode` (loaded ONLY for the single followed vehicle, disabled in `battery_saver`). */
  heroModelUrls?: HeroModelUrlMap;
  /** Optional custom per-route / per-region vehicle length & multi-car consist overrides (e.g. `{"bus:30": {lengthMeters: 18.5, carCount: 2, articulation: "articulated"}}`). */
  routeConsistOverrides?: RouteConsistOverrideMap;
  /** Optional custom 3D Tileset registry entries (defaults to built-in global registry). */
  city3DTilesets?: City3DTilesetEntry[];
  /** Optional env map of `NEXT_PUBLIC_TILES3D_*` overrides for regional 3D Tiles. */
  city3DTilesEnv?: Record<string, string | undefined>;
  /** Optional JSON string override for `city3DTilesets`. */
  city3DTilesJson?: string;
  /** Optional Google Maps Map Tiles API key for global Photorealistic 3D Tiles via `3d-tiles-renderer`. */
  google3DTilesApiKey?: string;
  /** Enable subtle low-contrast facade patterns on close-up zoom (`>= 17.5`). Defaults to `true`. */
  buildingFacadeDetail?: boolean;
  /** Set false when the host UI already renders a single consolidated attribution button/modal. */
  showAttributionControl?: boolean;
  onActive3DTilesChange?: (tileset: City3DTilesetEntry | null) => void;
  onActive3DTilesStatusChange?: (state: {
    status: City3DTilesStatus;
    tileset: City3DTilesetEntry | null;
    error?: string;
  }) => void;
  onBasemapStatusChange?: (state: {
    mode: MapStyleId;
    provider: BasemapProvider;
    attribution: string;
    error?: string | null;
  }) => void;
  onReady?: () => void;
  onVehicleSelected?: (vehicle: UnifiedVehicle) => void;
  onSelectedVehicleUpdated?: (vehicle: UnifiedVehicle) => void;
  onVehicleDeselected?: () => void;
  onCameraIdle?: (payload: { bbox: BBox; zoom: number; pitch: number; bearing: number }) => void;
  onCameraChange?: (payload: { zoom: number; pitch: number; bearing: number }) => void;
  onFpsUpdate?: (fps: number) => void;
  onSelectedVehicleScreenPos?: (pos: { x: number; y: number; visible: boolean } | null) => void;
  onSelectedStopScreenPos?: (pos: { x: number; y: number; visible: boolean } | null) => void;
  onStopClick?: (stop: {
    stopId?: string;
    name?: string;
    code?: string;
    lat: number;
    lon: number;
  }) => void;
  onRegionStatus?: (status: {
    region: string;
    status: RegionRuntimeStatus;
    vehicleCount: number;
  }) => void;
  onCameraModeChange?: (
    mode: CameraMode,
    reason?: 'manual' | 'user_pan' | 'vehicle_removed' | 'vehicle_expired',
  ) => void;
  onStreamStatus?: (status: {
    connected: boolean;
    region: string;
    vehicleCount: number;
    counts: VehicleCountsByMode;
  }) => void;
  onFollowReleased?: (
    vehicleId: string,
    reason: 'user_pan' | 'vehicle_removed' | 'vehicle_expired' | 'manual',
  ) => void;
}

const LOD_3D_MIN_ZOOM = 12.4;
/** Below this zoom in Satellite mode, flat Mercator symbol labels float outside the Google Earth 3D sphere. */
const SATELLITE_SYMBOL_MIN_ZOOM = 8.0;
/** Below this zoom in Satellite mode, render Google 3D Tiles with the full-sphere perspective camera (never MapLibre's flat-plane mainMatrix) so the curved Earth is never clipped into a circle. */
const GLOBE_CAMERA_MAX_ZOOM = 10.5;
/** Below this zoom in Satellite mode, lock free globe panning so markers stay pinned without drifting off Earth. */
const GLOBE_DRAG_LOCK_ZOOM = 6.0;
/** Standard free-navigation tilt ceiling (prevents diving underneath Google 3D Tiles photogrammetry ground). */
const FREE_NAV_MAX_PITCH = 60;
/** Standard free-navigation zoom ceiling (prevents diving inside photogrammetry meshes while keeping buses crisp). */
const FREE_NAV_MAX_ZOOM = 18.6;
/** WGS84 mean equatorial Earth radius in meters (used to center the 3D globe in the viewport at planetary zoom). */
const EARTH_RADIUS_METERS = 6_378_137;
/** Throttle vertical raycasts onto Google Photorealistic 3D Tiles per frame to protect FPS. */
const MAX_ELEVATION_RAYCASTS_PER_FRAME = 10;
const ELEVATION_CACHE_TTL_MS = 500;
const ELEVATION_MOVE_THRESHOLD_M = 4;

const QUALITY_PROFILES: Record<
  EngineQuality,
  {
    dprCap: number;
    lod3dMinZoom: number;
    prefetchPad: number;
    minMarkerIntervalMs: number;
    shadowVector: number;
    shadowSatellite: number;
  }
> = {
  high: {
    dprCap: 2.0,
    lod3dMinZoom: 12.2,
    prefetchPad: 0.35,
    minMarkerIntervalMs: 65,
    shadowVector: 0.28,
    shadowSatellite: 0.44,
  },
  balanced: {
    dprCap: 1.5,
    lod3dMinZoom: 12.8,
    prefetchPad: 0.3,
    minMarkerIntervalMs: 110,
    shadowVector: 0.24,
    shadowSatellite: 0.4,
  },
  battery_saver: {
    dprCap: 1.0,
    lod3dMinZoom: 13.6,
    prefetchPad: 0.22,
    minMarkerIntervalMs: 260,
    shadowVector: 0.18,
    shadowSatellite: 0.28,
  },
};

export interface JourneyOverlayLeg {
  mode: 'walk' | TransportMode;
  routeLabel?: string;
  durationMin?: number;
  distanceMeters?: number;
  waitMin?: number;
  color: string;
  geometry: Array<[number, number]>; // [lon, lat]
  fromName?: string;
  toName?: string;
}

const VEHICLE_SOURCE_ID = 'interscope-vehicles-source';
const JOURNEY_SOURCE_ID = 'interscope-journey-source';
const JOURNEY_STOPS_SOURCE_ID = 'interscope-journey-stops-source';
const JOURNEY_LABELS_SOURCE_ID = 'interscope-journey-labels-source';
const LAYER_JOURNEY_CASING_ID = 'interscope-journey-casing';
const LAYER_JOURNEY_LINE_ID = 'interscope-journey-line';
const LAYER_JOURNEY_STOPS_ID = 'interscope-journey-stops';
const LAYER_JOURNEY_LABELS_ID = 'interscope-journey-labels';
const ROUTE_LINE_SOURCE_ID = 'interscope-route-line-source';
const ROUTE_STOPS_SOURCE_ID = 'interscope-route-stops-source';
const LAYER_ROUTE_CASING_ID = 'interscope-route-line-casing';
const LAYER_ROUTE_LINE_ID = 'interscope-route-line';
const LAYER_ROUTE_STOPS_ID = 'interscope-route-stops';
const LAYER_ROUTE_STOP_LABELS_ID = 'interscope-route-stop-labels';
const LAYER_3D_ID = 'interscope-3d-vehicles';
const LAYER_TRANSIT_HEATMAP_ID = 'interscope-transit-heatmap';
const LAYER_ROTATED_VEHICLES_ID = 'interscope-vehicles-rotated';
const LAYER_DOTS_ID = 'interscope-markers-dots';
const LAYER_COMPACT_ID = 'interscope-markers-compact';
const LAYER_FULL_ID = 'interscope-markers-full';
const LAYER_SELECTED_ID = 'interscope-markers-selected';
const USER_LOCATION_SOURCE_ID = 'interscope-user-location-source';
const LAYER_USER_LOC_HALO_ID = 'interscope-user-location-halo';
const LAYER_USER_LOC_DOT_ID = 'interscope-user-location-dot';
const INTERACTIVE_MARKER_LAYERS = [
  LAYER_SELECTED_ID,
  LAYER_FULL_ID,
  LAYER_COMPACT_ID,
  LAYER_ROTATED_VEHICLES_ID,
  LAYER_DOTS_ID,
] as const;

interface TrackedVehicleMesh {
  group: THREE.Group;
  modelKey: string;
}

export class Transit3DEngine {
  private map: MapLibreMap | null = null;
  private ws: WebSocket | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private reconnectTimer: number | null = null;
  private reconnectAttempt = 0;
  private disposed = false;
  private styleReady = false;
  private paused = false;

  private readonly options: Transit3DEngineOptions;
  private readonly vehicles = new Map<string, InterpolatedVehicleState>();
  private activeModes: Set<TransportMode>;
  private region: string;
  private cityBounds: BBox | null;
  private mapStyleId: MapStyleId;
  private baseVectorStyle: Exclude<MapStyleId, 'google-satellite'>;
  private activeMapEngine: 'maplibre' | 'mapbox' = 'maplibre';
  private currentMapboxLightPreset: MapboxLightPreset | null = null;
  private mapboxStandardTheme: MapboxStandardTheme = 'default';
  private styleSwitchSeq = 0;
  private lightPresetTimer: number | null = null;
  private globeSpinRafId: number | null = null;
  private lastGlobeSpinMs = 0;
  private visibilityHandler: (() => void) | null = null;
  private wsStarted = false;
  private readonly orthophotoOverlays: OrthophotoOverlayConfig[];
  private readonly orthophotoLayerIds: Set<string>;
  private vehicleRenderMode: VehicleRenderMode;
  private modeLabels: ModeLabelMap;
  private theme: 'light' | 'dark';
  private readonly streetCorridor = new StreetCorridorStyler();
  private readonly buildingRealism = new BuildingRealismManager();
  private readonly city3DTiles: City3DTilesManager;
  private readonly google3DTiles: GooglePhotorealisticTilesManager;
  private readonly starfield = new StarfieldBackdrop();
  private readonly corridorTrack: CorridorTrackManager;
  private smoothedRouteLocal: LocalPoint[] = [];
  private followSatelliteUnderlay = false;
  private city3DTilesEnabled = true;
  private horizonVeilEl: HTMLDivElement | null = null;
  private trackingRafId: number | null = null;
  private lastTrackingMs = performance.now();
  private savedVectorLayerVisibility = new Map<string, 'visible' | 'none'>();
  private savedSatelliteSymbolVisibility = new Map<string, 'visible' | 'none'>();
  private savedBackgroundColor = new Map<string, unknown>();
  private savedContainerBg: string | null = null;
  private elevationCache = new Map<
    string,
    { x: number; z: number; y: number; smoothedY: number; ts: number }
  >();
  private hemiLight: THREE.HemisphereLight;
  private keyLight: THREE.DirectionalLight;
  private fillLight: THREE.DirectionalLight;
  private quality: EngineQuality;
  private show3DModels: boolean;
  private showMarkers: boolean;
  private showUnderground: boolean;
  private showLayoverUnits = false;
  private railAlignDebug = {
    sampleCount: 0,
    alignedCount: 0,
    fallbackCount: 0,
    fallbackReason: 'none',
  };
  private selectedVehicleId: string | null = null;
  private followVehicleId: string | null = null;
  private cameraMode: CameraMode = 'free';
  private headingLock = true;
  private smoothedCamBearing = 0;
  private smoothedCamLat = 0;
  private smoothedCamLon = 0;
  private smoothedCamZoom = 17.0;
  private cameraInitialized = false;
  private previousCamera: {
    center: [number, number];
    zoom: number;
    pitch: number;
    bearing: number;
    fov: number;
  } | null = null;
  private activeRoute: VehicleRouteDetail | null = null;
  private activeJourneyLegs: JourneyOverlayLeg[] | null = null;
  private routeModeActive = false;
  private mapPickHandler: ((coord: { lat: number; lon: number }) => void) | null = null;
  private selectedStopCoord: { lat: number; lon: number } | null = null;
  private journeyPickPins: {
    origin?: { lat: number; lon: number } | null;
    destination?: { lat: number; lon: number } | null;
  } = {};
  private userLocation: { lat: number; lon: number; accuracyMeters: number | null } | null = null;

  // Local meter-scale Mercator anchor (re-anchored cleanly whenever region changes)
  private originLngLat: [number, number];
  private originMerc: maplibregl.MercatorCoordinate;
  private originScale: number;
  private sceneToMercator: THREE.Matrix4;

  private renderer: THREE.WebGLRenderer | null = null;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.Camera();
  private readonly tilesCamera = new THREE.PerspectiveCamera(40, 1, 1, 25000);
  private readonly modelFactory = new VehicleModelFactory();
  private readonly consistInstancer: ConsistInstancedManager;
  private readonly heroModels: HeroModelManager;
  private readonly selectionRing: THREE.Group;
  private readonly selectionRingOuterMat: THREE.MeshBasicMaterial;
  private readonly vehicleMeshes = new Map<string, TrackedVehicleMesh>();
  private readonly vehicleTrails = new Map<string, LocalPoint[]>();
  private readonly badgeSpecCache = new Map<string, MarkerBadgeSpec>();
  private readonly registeredImages = new Set<string>();

  private lastFrameMs = performance.now();
  private fpsFrameCount = 0;
  private fpsWindowStartMs = performance.now();
  private lastProjectedX = -9999;
  private lastProjectedY = -9999;
  private lastProjectedVisible = false;
  private lastMarkerSyncMs = 0;
  private markersDirty = true;
  private isActivelyZooming = false;
  private zoomSettleTimer: number | null = null;
  private markerSyncScheduled = false;
  private lastCameraNotifyMs = 0;

  constructor(options: Transit3DEngineOptions) {
    this.options = options;
    this.region = options.region ?? 'fi-hsl';
    this.cityBounds = options.cityBounds ?? null;
    this.mapStyleId = normalizeMapStyleId(
      options.mapStyleId ?? options.theme ?? DEFAULT_MAP_STYLE_ID,
    );
    this.baseVectorStyle =
      this.mapStyleId === 'google-satellite' ? 'open-bright' : this.mapStyleId;
    this.orthophotoOverlays = options.orthophotoOverlays ?? DEFAULT_ORTHOPHOTO_OVERLAYS;
    this.orthophotoLayerIds = new Set(this.orthophotoOverlays.map((o) => orthophotoLayerId(o.id)));
    this.vehicleRenderMode = options.vehicleRenderMode ?? 'auto';
    this.modeLabels = options.modeLabels ?? {};
    this.theme = isDarkChromeStyle(this.mapStyleId) ? 'dark' : 'light';
    this.quality = options.quality ?? 'balanced';
    this.show3DModels = options.show3DModels ?? true;
    this.showMarkers = options.showMarkers ?? true;
    this.showUnderground = options.showUnderground ?? true;
    this.activeModes = new Set(
      options.modes ?? ['bus', 'tram', 'metro', 'train', 'ferry'],
    );

    // Anchor Three.js local meter-space at initial city center
    this.originLngLat = options.center ?? [24.9414, 60.1719];
    this.originMerc = maplibregl.MercatorCoordinate.fromLngLat(this.originLngLat, 0);
    this.originScale = this.originMerc.meterInMercatorCoordinateUnits();
    this.sceneToMercator = this.buildSceneToMercator(this.originMerc, this.originScale);

    this.camera.matrixAutoUpdate = false;
    this.camera.matrixWorldInverse.identity();

    // Initialize scene lighting ONCE (balanced exposure so roofs & liveries never blow out white)
    this.hemiLight = new THREE.HemisphereLight(0xf8fbff, 0x3b4252, 0.72);
    this.keyLight = new THREE.DirectionalLight(0xfffaf0, 0.98);
    this.keyLight.position.set(80, 160, 100);
    this.fillLight = new THREE.DirectionalLight(0xdbeafe, 0.34);
    this.fillLight.position.set(-100, 90, -80);
    this.scene.add(this.hemiLight, this.keyLight, this.fillLight);

    const ring = this.modelFactory.buildSelectionRing();
    this.selectionRing = ring.group;
    this.selectionRingOuterMat = ring.outerMaterial;
    this.scene.add(this.selectionRing);
    this.consistInstancer = new ConsistInstancedManager(this.scene);
    this.heroModels = new HeroModelManager(this.scene, options.heroModelUrls);
    this.corridorTrack = new CorridorTrackManager(this.scene);
    const resolved3DTiles = resolveCity3DTilesets(
      options.city3DTilesets,
      options.city3DTilesEnv,
      options.city3DTilesJson,
    );
    this.city3DTiles = new City3DTilesManager(
      this.scene,
      resolved3DTiles,
      (activeTileset) => {
        this.options.onActive3DTilesChange?.(activeTileset);
        this.applyBuildingRealism();
        this.syncFollowEnvironment();
        this.map?.triggerRepaint();
      },
      (state) => {
        this.options.onActive3DTilesStatusChange?.(state);
      },
    );
    this.google3DTiles = new GooglePhotorealisticTilesManager(
      this.scene,
      options.google3DTilesApiKey,
      (evt) => {
        if (evt.status === 'active') {
          this.options.onActive3DTilesChange?.({
            id: 'google-photorealistic-3d',
            name: 'Google Photorealistic 3D Tiles',
            country: 'GLOBAL',
            bbox: [-180, -85, 180, 85],
            minZoom: 13,
            tilesetUrl: 'https://tile.googleapis.com/v1/3dtiles/root.json',
            format: '3dtiles',
            license: 'Google Maps Platform',
            attribution: GOOGLE_3D_TILES_ATTRIBUTION,
          });
        } else if (!this.city3DTiles.getActiveTileset()) {
          this.options.onActive3DTilesChange?.(null);
        }
        this.options.onActive3DTilesStatusChange?.({
          status: evt.status,
          tileset:
            evt.status === 'active'
              ? {
                  id: 'google-photorealistic-3d',
                  name: 'Google Photorealistic 3D Tiles',
                  country: 'GLOBAL',
                  bbox: [-180, -85, 180, 85],
                  minZoom: 13,
                  tilesetUrl: 'https://tile.googleapis.com/v1/3dtiles/root.json',
                  format: '3dtiles',
                  license: 'Google Maps Platform',
                  attribution: GOOGLE_3D_TILES_ATTRIBUTION,
                }
              : null,
          error: evt.error,
        });
        this.applyBuildingRealism();
        this.map?.triggerRepaint();
      },
    );

    if (typeof document !== 'undefined') {
      const veil = document.createElement('div');
      veil.style.position = 'absolute';
      veil.style.inset = '0';
      veil.style.pointerEvents = 'none';
      veil.style.zIndex = '1';
      veil.style.opacity = '0';
      veil.style.transition = 'opacity 280ms ease';
      this.options.container.appendChild(veil);
      this.horizonVeilEl = veil;
    }

    this.init();
  }

  private init(): void {
    // Keep map and WebGL viewport synchronized on any resize or orientation change
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        if (!this.disposed) {
          this.map?.resize();
        }
      });
      this.resizeObserver.observe(this.options.container);
    }

    const wantMapbox =
      usesNativeMapboxEngine(this.mapStyleId) && Boolean(this.options.mapboxAccessToken?.trim());
    this.mountMapInstance(wantMapbox ? 'mapbox' : 'maplibre', {
      center: this.originLngLat,
      zoom: this.options.zoom ?? 14.0,
      pitch: Math.min(this.options.pitch ?? 52, FREE_NAV_MAX_PITCH),
      bearing: this.options.bearing ?? 0,
    });
  }

  private safeGetFov(): number {
    if (!this.map) return 36.87;
    const fn = (this.map as unknown as { getVerticalFieldOfView?: () => number })
      .getVerticalFieldOfView;
    return typeof fn === 'function' ? fn.call(this.map) : 36.87;
  }

  private safeSetFov(fov: number): void {
    if (!this.map) return;
    const fn = (this.map as unknown as { setVerticalFieldOfView?: (f: number) => void })
      .setVerticalFieldOfView;
    if (typeof fn === 'function') {
      fn.call(this.map, fov);
    }
  }

  private buildMapboxBasemapConfig(preset: MapboxLightPreset): Record<string, unknown> {
    const is2D = this.mapStyleId === 'mapbox-2d-overlay';
    return {
      lightPreset: preset,
      theme: this.mapboxStandardTheme,
      show3dObjects: !is2D,
      showPointOfInterestLabels: !is2D,
    };
  }

  private applyMapboxStandardConfig(force = false): void {
    if (this.activeMapEngine !== 'mapbox' || !this.map || !this.styleReady) return;
    const mbMap = this.map as unknown as {
      isStyleLoaded?: () => boolean;
      setConfigProperty?: (importId: string, configName: string, value: unknown) => void;
    };
    if (typeof mbMap.setConfigProperty !== 'function') return;
    if (typeof mbMap.isStyleLoaded === 'function' && !mbMap.isStyleLoaded()) return;

    const nextPreset = resolveLightPresetFromTime(new Date());
    if (force || nextPreset !== this.currentMapboxLightPreset) {
      try {
        mbMap.setConfigProperty('basemap', 'lightPreset', nextPreset);
        this.currentMapboxLightPreset = nextPreset;
      } catch {
        // Style may still be finishing import initialization
      }
    }
    if (force) {
      const cfg = this.buildMapboxBasemapConfig(nextPreset);
      for (const key of ['theme', 'show3dObjects', 'showPointOfInterestLabels'] as const) {
        try {
          mbMap.setConfigProperty('basemap', key, cfg[key]);
        } catch {
          // Ignore if schema property is unavailable
        }
      }
    }
  }

  private startLightPresetWatcher(): void {
    if (this.activeMapEngine !== 'mapbox') return;
    if (this.lightPresetTimer === null && typeof window !== 'undefined') {
      this.lightPresetTimer = window.setInterval(() => {
        if (!this.disposed && this.activeMapEngine === 'mapbox') {
          this.applyMapboxStandardConfig(false);
        }
      }, 60_000);
    }
    if (!this.visibilityHandler && typeof document !== 'undefined') {
      this.visibilityHandler = () => {
        if (document.visibilityState === 'visible' && !this.disposed && this.activeMapEngine === 'mapbox') {
          this.applyMapboxStandardConfig(false);
        }
      };
      document.addEventListener('visibilitychange', this.visibilityHandler);
    }
  }

  private startGlobeSpin(): void {
    if (this.globeSpinRafId !== null || typeof requestAnimationFrame === 'undefined') return;
    if (this.quality === 'battery_saver' || !this.isMapboxGlobeMode()) return;
    this.lastGlobeSpinMs = performance.now();
    const spin = () => {
      this.globeSpinRafId = null;
      if (this.disposed || this.paused || !this.map || !this.isMapboxGlobeMode() || this.quality === 'battery_saver') {
        return;
      }
      const now = performance.now();
      const dt = Math.min(0.1, Math.max(0.008, (now - this.lastGlobeSpinMs) / 1000));
      this.lastGlobeSpinMs = now;
      if (this.map.getZoom() <= 4.2) {
        const c = this.map.getCenter();
        this.map.setCenter([c.lng + dt * 2.2, c.lat]);
      }
      this.globeSpinRafId = requestAnimationFrame(spin);
    };
    this.globeSpinRafId = requestAnimationFrame(spin);
  }

  private stopGlobeSpin(): void {
    if (this.globeSpinRafId !== null && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(this.globeSpinRafId);
    }
    this.globeSpinRafId = null;
  }

  private stopLightPresetWatcher(): void {
    if (this.lightPresetTimer !== null) {
      clearInterval(this.lightPresetTimer);
      this.lightPresetTimer = null;
    }
    if (this.visibilityHandler && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.visibilityHandler);
      this.visibilityHandler = null;
    }
    this.currentMapboxLightPreset = null;
  }

  /**
   * Optional native Mapbox Standard `theme` (`'default' | 'faded' | 'monochrome'`).
   * Does not expose or alter `lightPreset`, which remains strictly automatic from local clock.
   */
  setMapboxStandardTheme(theme: MapboxStandardTheme): void {
    this.mapboxStandardTheme = theme;
    if (this.activeMapEngine === 'mapbox' && this.map && this.styleReady) {
      const setConfig = (
        this.map as unknown as {
          setConfigProperty?: (importId: string, configName: string, value: unknown) => void;
        }
      ).setConfigProperty;
      try {
        setConfig?.call(this.map, 'basemap', 'theme', theme);
      } catch {
        // Ignore if style is transitioning
      }
    }
  }

  private mountMapInstance(
    engineKind: 'maplibre' | 'mapbox',
    cam: { center: [number, number]; zoom: number; pitch: number; bearing: number },
  ): void {
    activateClassRegistryForEngine(engineKind);
    this.activeMapEngine = engineKind;
    this.styleReady = false;
    this.registeredImages.clear();
    this.savedVectorLayerVisibility.clear();
    this.savedSatelliteSymbolVisibility.clear();
    this.savedBackgroundColor.clear();
    this.currentMapboxLightPreset = null;

    if (engineKind === 'mapbox') {
      const token = this.options.mapboxAccessToken?.trim() ?? '';
      mapboxgl.accessToken = token;
      const initialPreset = resolveLightPresetFromTime(new Date());
      const is2DOverlay = this.mapStyleId === 'mapbox-2d-overlay';
      const initialMaxPitch = is2DOverlay ? 0 : FREE_NAV_MAX_PITCH;
      const mbMap = new mapboxgl.Map({
        container: this.options.container,
        style: MAPBOX_STANDARD_STYLE_URL,
        config: {
          basemap: this.buildMapboxBasemapConfig(initialPreset) as never,
        },
        center: cam.center,
        zoom: cam.zoom,
        minZoom: 2.5,
        maxZoom: FREE_NAV_MAX_ZOOM,
        pitch: Math.min(cam.pitch, initialMaxPitch),
        maxPitch: initialMaxPitch,
        bearing: cam.bearing,
        projection: 'mercator',
        fadeDuration: 0,
        attributionControl: false,
        antialias: this.quality !== 'battery_saver',
      });
      this.map = mbMap as unknown as MapLibreMap;
      if (this.options.showAttributionControl !== false) {
        mbMap.addControl(new mapboxgl.AttributionControl({ compact: true }), 'bottom-right');
      }
    } else {
      const initialStyle =
        usesNativeMapboxEngine(this.baseVectorStyle)
          ? buildEmptyBackdropStyleSpec('#f3f0ea')
          : resolveMapStyle(
              this.baseVectorStyle,
              this.options.styleUrl,
              this.options.darkStyleUrl,
              this.options.satelliteTileUrl,
              this.options.mapboxAccessToken,
            );

      this.map = new maplibregl.Map({
        container: this.options.container,
        style: initialStyle,
        transformRequest: (url) => ({
          url: transformMapboxUrl(url, this.options.mapboxAccessToken),
        }),
        center: cam.center,
        zoom: cam.zoom,
        minZoom: 2.5,
        maxZoom: FREE_NAV_MAX_ZOOM,
        pitch: Math.min(cam.pitch, FREE_NAV_MAX_PITCH),
        maxPitch: FREE_NAV_MAX_PITCH,
        fadeDuration: 0,
        bearing: cam.bearing,
        attributionControl: false,
        canvasContextAttributes: {
          antialias: this.quality !== 'battery_saver',
        },
      });

      if (this.options.showAttributionControl !== false) {
        this.map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right');
        const collapseAttribution = () => {
          const el = this.options.container.querySelector('.maplibregl-ctrl-attrib');
          if (el) {
            el.removeAttribute('open');
            el.classList.remove('maplibregl-compact-show');
          }
        };
        collapseAttribution();
        this.map.on('load', collapseAttribution);
      }
    }

    this.map.on('styleimagemissing', (e) => {
      if (this.activeMapEngine === 'maplibre' && this.buildingRealism.handleMissingImage(this.map, e.id)) {
        return;
      }
      const spec = this.badgeSpecCache.get(e.id);
      if (spec) {
        this.registerBadgeImage(spec);
      }
    });

    this.map.on('load', () => {
      if (this.disposed || !this.map) return;
      this.attachMapLayers();
      this.syncBasemapProvider();
      if (this.activeMapEngine === 'mapbox') {
        this.applyMapboxStandardConfig(true);
        this.map.once('idle', () => {
          if (!this.disposed && this.activeMapEngine === 'mapbox') {
            this.applyMapboxStandardConfig(true);
          }
        });
        this.startLightPresetWatcher();
      } else {
        this.stopLightPresetWatcher();
      }
      if (!this.wsStarted) {
        this.wsStarted = true;
        this.connectWebSocket();
        this.options.onReady?.();
      }
    });

      const releaseOnUserGesture = () => {
      if (this.globeSpinRafId !== null) {
        this.stopGlobeSpin();
      }
      if (this.cameraMode !== 'free' || this.followVehicleId) {
        const released = this.followVehicleId;
        const prevCam = this.previousCamera;
        this.followVehicleId = null;
        this.cameraMode = 'free';
        this.cameraInitialized = false;
        this.previousCamera = null;
        if (this.map && prevCam) {
          this.safeSetFov(prevCam.fov);
        }
        this.syncFollowEnvironment();
        if (released) {
          this.options.onFollowReleased?.(released, 'user_pan');
        }
        this.options.onCameraModeChange?.('free', 'user_pan');
      }
    };

    this.map.on('dragstart', releaseOnUserGesture);
    for (const evtName of ['zoomstart', 'rotatestart', 'pitchstart'] as const) {
      this.map.on(evtName, (e: { originalEvent?: unknown }) => {
        if (e?.originalEvent) releaseOnUserGesture();
        if (evtName === 'zoomstart') {
          this.isActivelyZooming = true;
          if (this.zoomSettleTimer !== null) {
            window.clearTimeout(this.zoomSettleTimer);
            this.zoomSettleTimer = null;
          }
          this.google3DTiles.setErrorTarget(22);
        }
      });
    }

    this.map.on('move', () => {
      if (!this.map) return;
      const now = performance.now();
      const minInterval = this.isActivelyZooming ? 140 : 80;
      if (now - this.lastCameraNotifyMs >= minInterval) {
        this.lastCameraNotifyMs = now;
        this.options.onCameraChange?.({
          zoom: this.map.getZoom(),
          pitch: this.map.getPitch(),
          bearing: this.map.getBearing(),
        });
      }
    });

    this.map.on('zoom', () => {
      if (!this.map || !this.styleReady) return;
      this.syncGlobeLabelsVisibility();
      this.syncGlobeDragLock();
    });

    this.map.on('zoomend', () => {
      if (this.zoomSettleTimer !== null) window.clearTimeout(this.zoomSettleTimer);
      this.zoomSettleTimer = window.setTimeout(() => {
        this.isActivelyZooming = false;
        this.zoomSettleTimer = null;
        this.google3DTiles.setErrorTarget(12);
        if (this.map && this.styleReady && this.activeMapEngine === 'maplibre') {
          const want =
            (this.options.buildingFacadeDetail ?? true) &&
            this.quality !== 'battery_saver' &&
            this.map.getZoom() >= BUILDING_FACADE_MIN_ZOOM;
          if (want !== this.buildingRealism.isFacadeActive()) {
            this.applyBuildingRealism();
          }
        }
        this.markersDirty = true;
      }, 160);
    });

    this.map.on('moveend', () => {
      if (!this.map) return;
      this.markersDirty = true;
      const b = this.map.getBounds();
      const zoom = this.map.getZoom();
      const pitch = this.map.getPitch();
      const bearing = this.map.getBearing();
      this.syncBasemapProvider();
      this.options.onCameraChange?.({ zoom, pitch, bearing });
      this.options.onCameraIdle?.({
        bbox: [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()],
        zoom,
        pitch,
        bearing,
      });
    });

    this.map.on('mousemove', (e) => {
      if (!this.map || !this.styleReady) return;
      if (this.mapPickHandler) {
        this.map.getCanvas().style.cursor = 'crosshair';
        return;
      }
      const existingLayers = INTERACTIVE_MARKER_LAYERS.filter((id) => Boolean(this.map?.getLayer(id)));
      const hits =
        existingLayers.length > 0
          ? this.map.queryRenderedFeatures(e.point, { layers: existingLayers })
          : [];
      const nearVehicle = hits.length > 0 || this.findClosestVehicleAtPoint(e.point.x, e.point.y, 24) !== null;
      this.map.getCanvas().style.cursor = nearVehicle ? 'pointer' : '';
    });

    this.map.on('click', (e) => {
      if (this.mapPickHandler) {
        this.mapPickHandler({ lat: e.lngLat.lat, lon: e.lngLat.lng });
        return;
      }
      this.handleMapClick(e.point.x, e.point.y);
    });

    // Enable native Mapbox Standard v3 basemap transit station/stop clicks (e.g. Kansaneläkelaitos)
    if (this.activeMapEngine === 'mapbox') {
      const m = this.map as unknown as {
        addInteraction?: (
          id: string,
          spec: {
            type: string;
            target: { featuresetId: string; importId: string };
            handler: (e: {
              feature?: { properties?: Record<string, unknown>; geometry?: { type?: string; coordinates?: unknown } };
              lngLat?: { lat: number; lng: number };
            }) => void;
          },
        ) => void;
      };
      if (typeof m.addInteraction === 'function') {
        const isTransitFeature = (props: Record<string, unknown>) => {
          const hay = [props.group, props.class, props.maki, props.type, props.category_en]
            .map((v) => String(v ?? '').toLowerCase())
            .join(' ');
          return (
            hay.includes('transit') ||
            hay.includes('station') ||
            hay.includes('stop') ||
            hay.includes('rail') ||
            hay.includes('tram') ||
            hay.includes('bus') ||
            hay.includes('metro') ||
            hay.includes('subway') ||
            hay.includes('ferry')
          );
        };
        try {
          m.addInteraction('interscope-poi-click', {
            type: 'click',
            target: { featuresetId: 'poi', importId: 'basemap' },
            handler: (e) => {
              if (this.mapPickHandler || !this.options.onStopClick) return;
              const props = e.feature?.properties ?? {};
              if (!isTransitFeature(props)) return;
              const coords =
                e.feature?.geometry?.type === 'Point' && Array.isArray(e.feature.geometry.coordinates)
                  ? (e.feature.geometry.coordinates as [number, number])
                  : null;
              const lat = coords ? coords[1] : e.lngLat?.lat;
              const lon = coords ? coords[0] : e.lngLat?.lng;
              if (lat === undefined || lon === undefined) return;
              const name =
                typeof props.name === 'string'
                  ? props.name
                  : typeof props.name_en === 'string'
                    ? props.name_en
                    : undefined;
              this.options.onStopClick({ name, lat, lon });
            },
          });
          m.addInteraction('interscope-poi-hover', {
            type: 'mouseenter',
            target: { featuresetId: 'poi', importId: 'basemap' },
            handler: (e) => {
              if (!this.map || this.mapPickHandler) return;
              if (isTransitFeature(e.feature?.properties ?? {})) {
                this.map.getCanvas().style.cursor = 'pointer';
              }
            },
          });
          m.addInteraction('interscope-poi-leave', {
            type: 'mouseleave',
            target: { featuresetId: 'poi', importId: 'basemap' },
            handler: () => {
              if (!this.map || this.mapPickHandler) return;
              this.map.getCanvas().style.cursor = '';
            },
          });
        } catch {
          // Ignore if current style lacks the basemap poi featureset
        }
      }
    }

    this.map.on('error', (e: { error?: { message?: string }; sourceId?: string }) => {
      if (this.mapStyleId === 'osm-standard' && e?.sourceId === 'osm-standard-tiles') {
        this.options.onBasemapStatusChange?.({
          mode: 'osm-standard',
          provider: 'osm',
          attribution: getMapStyleOption('osm-standard').attribution,
          error:
            'OpenStreetMap tiles could not be loaded (rate-limited or offline). Check network or switch basemap.',
        });
      }
    });
  }

  private attachSatelliteLayer(): void {
    if (!this.map || this.activeMapEngine === 'mapbox') return;

    const layers = this.map.getStyle()?.layers ?? [];
    const firstSymbolOrInterscope = layers.find(
      (l) => l.type === 'symbol' || l.id.startsWith('interscope-'),
    );
    const satVis = this.mapStyleId === 'google-satellite' ? 'visible' : 'none';

    if (!this.map.getSource(SATELLITE_SOURCE_ID)) {
      const satSource = resolveSatelliteSourceConfig(
        this.options.satelliteTileUrl,
        this.options.mapboxAccessToken,
      );
      this.map.addSource(SATELLITE_SOURCE_ID, {
        type: 'raster',
        tiles: [satSource.url],
        tileSize: 256,
        maxzoom: 19,
        attribution: satSource.attribution,
      });
    }

    if (!this.map.getLayer(SATELLITE_LAYER_ID)) {
      // Insert strictly below interscope 3D vehicles / routes and below map symbol labels
      this.map.addLayer(
        {
          id: SATELLITE_LAYER_ID,
          type: 'raster',
          source: SATELLITE_SOURCE_ID,
          layout: { visibility: satVis },
          paint: { ...SATELLITE_PAINT_DEFAULTS },
        },
        firstSymbolOrInterscope?.id,
      );
    }

    // Layer regional ultra-HD open-data orthophotos directly ABOVE global satellite
    // and strictly BELOW road/place labels, routes, and Three.js 3D vehicles.
    for (const overlay of this.orthophotoOverlays) {
      if (!this.map.getSource(overlay.id)) {
        this.map.addSource(overlay.id, {
          type: 'raster',
          tiles: overlay.tiles,
          tileSize: overlay.tileSize,
          bounds: overlay.bounds,
          minzoom: overlay.minzoom,
          maxzoom: overlay.maxzoom,
          attribution: `${overlay.attribution} (${overlay.license})`,
        });
      }
      const layerId = orthophotoLayerId(overlay.id);
      if (!this.map.getLayer(layerId)) {
        this.map.addLayer(
          {
            id: layerId,
            type: 'raster',
            source: overlay.id,
            minzoom: overlay.minzoom,
            layout: { visibility: satVis },
            paint: { ...SATELLITE_PAINT_DEFAULTS },
          },
          firstSymbolOrInterscope?.id,
        );
      }
    }
  }

  private applySatelliteVisibility(active: boolean): void {
    if (!this.map || !this.styleReady) return;
    if (this.activeMapEngine === 'mapbox') return;
    const layers = this.map.getStyle()?.layers ?? [];

    // Strict mutually exclusive routing: Satellite mode NEVER shows Mapbox raster satellite
    // or overlapping vector fill/extrusion layers underneath Google Photorealistic 3D Tiles.
    if (this.map.getLayer(SATELLITE_LAYER_ID)) {
      this.map.setLayoutProperty(SATELLITE_LAYER_ID, 'visibility', 'none');
    }
    for (const layerId of this.orthophotoLayerIds) {
      if (this.map.getLayer(layerId)) {
        this.map.setLayoutProperty(layerId, 'visibility', 'none');
      }
    }

    if (active) {
      if (this.savedContainerBg === null) {
        this.savedContainerBg = this.options.container.style.backgroundColor || '';
      }
      this.options.container.style.backgroundColor = '#0D1B2A';
      for (const layer of layers) {
        if (
          layer.id === SATELLITE_LAYER_ID ||
          this.orthophotoLayerIds.has(layer.id) ||
          layer.id.startsWith('interscope-')
        ) {
          continue;
        }
        // Keep a deep-ocean background tint (never pitch-black) while Google 3D Tiles streams at low zoom
        if (layer.type === 'background') {
          if (!this.savedBackgroundColor.has(layer.id)) {
            const origBg = this.map.getPaintProperty(layer.id, 'background-color');
            if (origBg !== undefined) {
              this.savedBackgroundColor.set(layer.id, origBg);
            }
          }
          try {
            this.map.setPaintProperty(layer.id, 'background-color', '#0D1B2A');
          } catch {
            // Ignore custom style background errors
          }
          continue;
        }
        // Keep road/place symbol labels readable above 3D Tiles; hide ALL flat fills/lines/extrusions
        if (layer.type === 'symbol') continue;
        if (!this.savedVectorLayerVisibility.has(layer.id)) {
          const currentVis = this.map.getLayoutProperty(layer.id, 'visibility');
          this.savedVectorLayerVisibility.set(
            layer.id,
            currentVis === 'none' ? 'none' : 'visible',
          );
        }
        this.map.setLayoutProperty(layer.id, 'visibility', 'none');
      }

      // Stronger grounding contact shadow + balanced lighting for 3D livery legibility on Google 3D Tiles
      const satProfile = QUALITY_PROFILES[this.quality];
      this.modelFactory.setShadowOpacity(satProfile.shadowSatellite);
      this.consistInstancer.setShadowOpacity(satProfile.shadowSatellite);
      this.hemiLight.intensity = 0.78;
      this.keyLight.intensity = 1.05;
      this.fillLight.intensity = 0.36;
      this.syncGlobeLabelsVisibility();
      this.syncGlobeDragLock();
    } else {
      if (this.savedContainerBg !== null) {
        this.options.container.style.backgroundColor = this.savedContainerBg;
        this.savedContainerBg = null;
      }
      this.restoreGlobeSymbolLabels();
      this.syncGlobeDragLock();
      for (const [layerId, vis] of this.savedVectorLayerVisibility.entries()) {
        if (this.map.getLayer(layerId)) {
          this.map.setLayoutProperty(layerId, 'visibility', vis);
        }
      }
      this.savedVectorLayerVisibility.clear();
      for (const [layerId, origBg] of this.savedBackgroundColor.entries()) {
        if (this.map.getLayer(layerId)) {
          try {
            this.map.setPaintProperty(layerId, 'background-color', origBg as never);
          } catch {
            // Ignore restore error
          }
        }
      }
      this.savedBackgroundColor.clear();

      const vecProfile = QUALITY_PROFILES[this.quality];
      this.modelFactory.setShadowOpacity(vecProfile.shadowVector);
      this.consistInstancer.setShadowOpacity(vecProfile.shadowVector);
      this.hemiLight.intensity = 0.72;
      this.keyLight.intensity = 0.98;
      this.fillLight.intensity = 0.34;
    }

    // Update overlay stroke/halo contrast to match light vs dark/satellite chrome
    if (this.map.getLayer(LAYER_ROUTE_CASING_ID)) {
      this.map.setPaintProperty(
        LAYER_ROUTE_CASING_ID,
        'line-color',
        this.theme === 'dark' ? '#141413' : '#FFFFFF',
      );
    }
    if (this.map.getLayer(LAYER_ROUTE_STOP_LABELS_ID)) {
      this.map.setPaintProperty(
        LAYER_ROUTE_STOP_LABELS_ID,
        'text-color',
        this.theme === 'dark' ? '#F3F0EE' : '#141413',
      );
      this.map.setPaintProperty(
        LAYER_ROUTE_STOP_LABELS_ID,
        'text-halo-color',
        this.theme === 'dark' ? '#141413' : '#FFFFFF',
      );
    }
    if (this.map.getLayer(LAYER_DOTS_ID)) {
      this.map.setPaintProperty(
        LAYER_DOTS_ID,
        'circle-stroke-color',
        this.theme === 'dark' ? '#141413' : '#FFFFFF',
      );
    }
  }

  private isGoogleSatelliteMode(): boolean {
    return (
      this.mapStyleId === 'google-satellite' ||
      (this.cameraMode !== 'free' && this.followSatelliteUnderlay)
    );
  }

  private isMapboxGlobeMode(): boolean {
    return false;
  }

  private syncGlobeProjection(): void {
    if (!this.map || !this.styleReady) return;
    const isGlobe = this.isMapboxGlobeMode();

    if (this.activeMapEngine === 'mapbox') {
      const mbMap = this.map as unknown as {
        setProjection?: (proj: 'globe' | 'mercator') => void;
        setFog?: (fog: Record<string, unknown> | null) => void;
      };
      try {
        mbMap.setProjection?.(isGlobe ? 'globe' : 'mercator');
      } catch {
        // Ignore projection transitions
      }
      try {
        if (isGlobe) {
          this.map.setMinZoom(1.5);
          this.map.setMaxZoom(5.8);
          mbMap.setFog?.({
            color: 'rgb(186, 210, 235)',
            'high-color': 'rgb(36, 92, 223)',
            'horizon-blend': 0.04,
            'space-color': 'rgb(5, 9, 20)',
            'star-intensity': this.quality === 'battery_saver' ? 0.25 : 0.85,
          });
          this.startGlobeSpin();
        } else {
          this.stopGlobeSpin();
          this.map.setMinZoom(2.5);
          this.map.setMaxZoom(FREE_NAV_MAX_ZOOM);
          mbMap.setFog?.(null);
        }
      } catch {
        // Ignore fog errors
      }
      return;
    }

    const setProjFn = (
      this.map as unknown as { setProjection?: (p: { type: 'globe' | 'mercator' }) => void }
    ).setProjection;
    if (typeof setProjFn === 'function') {
      try {
        setProjFn.call(this.map, { type: isGlobe ? 'globe' : 'mercator' });
      } catch {
        // Ignore if projection already matches or style transitioning
      }
    }
    const setSkyFn = (
      this.map as unknown as { setSky?: (sky: Record<string, unknown> | undefined) => void }
    ).setSky;
    if (isGlobe) {
      if (this.savedContainerBg === null) {
        this.savedContainerBg = this.options.container.style.backgroundColor || '';
      }
      this.options.container.style.backgroundColor = '#040814';
      if (typeof setSkyFn === 'function') {
        try {
          setSkyFn.call(this.map, {
            'sky-color': '#040814',
            'horizon-color': '#0f2447',
            'sky-horizon-blend': 0.55,
            'atmosphere-blend': 0.85,
          });
        } catch {
          // Ignore sky errors on custom styles
        }
      }
    } else if (!this.isGoogleSatelliteMode() && this.cameraMode === 'free') {
      if (this.savedContainerBg !== null) {
        this.options.container.style.backgroundColor = this.savedContainerBg;
        this.savedContainerBg = null;
      }
      if (typeof setSkyFn === 'function') {
        try {
          setSkyFn.call(this.map, undefined);
        } catch {
          // Ignore
        }
      }
    }
  }

  /**
   * Lock free globe dragging at planetary zoom (`zoom < GLOBE_DRAG_LOCK_ZOOM`) in Satellite
   * or Mapbox Globe mode so overview markers never drift off the curved Earth surface.
   * Re-enables panning automatically when zooming back into regional/city view or exiting globe mode.
   */
  private syncGlobeDragLock(): void {
    if (!this.map) return;
    const isGlobeMode = this.isGoogleSatelliteMode() || this.isMapboxGlobeMode();
    const shouldLock = isGlobeMode && this.map.getZoom() < GLOBE_DRAG_LOCK_ZOOM;

    if (shouldLock) {
      if (this.map.dragPan.isEnabled()) {
        this.map.dragPan.disable();
      }
    } else if (!this.map.dragPan.isEnabled()) {
      this.map.dragPan.enable();
    }
  }

  private restoreGlobeSymbolLabels(): void {
    if (!this.map || !this.styleReady || this.savedSatelliteSymbolVisibility.size === 0) return;
    for (const [layerId, vis] of this.savedSatelliteSymbolVisibility.entries()) {
      if (this.map.getLayer(layerId)) {
        this.map.setLayoutProperty(layerId, 'visibility', vis);
      }
    }
    this.savedSatelliteSymbolVisibility.clear();
  }

  /**
   * Hides flat Web Mercator country/ocean/place symbol layers when zoomed out in
   * Satellite mode so they never float outside the spherical Google Earth 3D globe.
   */
  private syncGlobeLabelsVisibility(): void {
    if (!this.map || !this.styleReady) return;
    const effectiveSatellite = this.isGoogleSatelliteMode();
    const hideSymbols = effectiveSatellite && this.map.getZoom() < SATELLITE_SYMBOL_MIN_ZOOM;

    if (!hideSymbols) {
      this.restoreGlobeSymbolLabels();
      return;
    }

    const layers = this.map.getStyle()?.layers ?? [];
    for (const layer of layers) {
      if (layer.type !== 'symbol' || layer.id.startsWith('interscope-')) continue;
      if (!this.savedSatelliteSymbolVisibility.has(layer.id)) {
        const currentVis = this.map.getLayoutProperty(layer.id, 'visibility');
        this.savedSatelliteSymbolVisibility.set(
          layer.id,
          currentVis === 'none' ? 'none' : 'visible',
        );
      }
      this.map.setLayoutProperty(layer.id, 'visibility', 'none');
    }
  }

  private attachMapLayers(): void {
    if (!this.map || this.disposed) return;
    this.styleReady = true;
    this.registeredImages.clear();
    this.savedVectorLayerVisibility.clear();
    this.savedSatelliteSymbolVisibility.clear();
    this.streetCorridor.resetForNewStyle();
    this.buildingRealism.reset();

    // -1. Attach Satellite raster layer strictly below routes, labels, and Three.js 3D vehicles
    this.attachSatelliteLayer();

    // 0. Route Geometry & Ordered Stop Layers (drawn underneath 3D vehicles & markers)
    if (!this.map.getSource(ROUTE_LINE_SOURCE_ID)) {
      this.map.addSource(ROUTE_LINE_SOURCE_ID, {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
    }
    if (!this.map.getSource(ROUTE_STOPS_SOURCE_ID)) {
      this.map.addSource(ROUTE_STOPS_SOURCE_ID, {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
    }
    if (!this.map.getLayer(LAYER_ROUTE_CASING_ID)) {
      this.map.addLayer({
        id: LAYER_ROUTE_CASING_ID,
        type: 'line',
        source: ROUTE_LINE_SOURCE_ID,
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': this.theme === 'dark' ? '#141413' : '#FFFFFF',
          'line-width': ['interpolate', ['linear'], ['zoom'], 10, 5, 14, 9, 17, 13],
          'line-opacity': 0.92,
          ...(this.activeMapEngine === 'mapbox' ? { 'line-emissive-strength': 1 } : {}),
        } as never,
      });
    }
    if (!this.map.getLayer(LAYER_ROUTE_LINE_ID)) {
      this.map.addLayer({
        id: LAYER_ROUTE_LINE_ID,
        type: 'line',
        source: ROUTE_LINE_SOURCE_ID,
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': ['get', 'color'],
          'line-width': ['interpolate', ['linear'], ['zoom'], 10, 3, 14, 5.5, 17, 8],
          'line-dasharray': ['case', ['get', 'dashed'], ['literal', [2.2, 1.8]], ['literal', [1, 0]]],
          'line-opacity': 1,
          ...(this.activeMapEngine === 'mapbox' ? { 'line-emissive-strength': 1 } : {}),
        } as never,
      });
    }
    if (!this.map.getLayer(LAYER_ROUTE_STOPS_ID)) {
      this.map.addLayer({
        id: LAYER_ROUTE_STOPS_ID,
        type: 'circle',
        source: ROUTE_STOPS_SOURCE_ID,
        paint: {
          'circle-radius': [
            'match',
            ['get', 'status'],
            'current',
            7.5,
            'upcoming',
            5.2,
            'passed',
            4.2,
            4.8,
          ],
          'circle-color': [
            'match',
            ['get', 'status'],
            'current',
            ['get', 'color'],
            'passed',
            '#9B9690',
            '#FFFFFF',
          ],
          'circle-stroke-width': ['match', ['get', 'status'], 'current', 3, 2.2],
          'circle-stroke-color': [
            'match',
            ['get', 'status'],
            'current',
            '#FFFFFF',
            'passed',
            '#FFFFFF',
            ['get', 'color'],
          ],
          ...(this.activeMapEngine === 'mapbox' ? { 'circle-emissive-strength': 1 } : {}),
        } as never,
      });
    }
    if (!this.map.getLayer(LAYER_ROUTE_STOP_LABELS_ID)) {
      this.map.addLayer({
        id: LAYER_ROUTE_STOP_LABELS_ID,
        type: 'symbol',
        source: ROUTE_STOPS_SOURCE_ID,
        minzoom: 12.2,
        layout: {
          'text-field': ['get', 'name'],
          'text-size': ['match', ['get', 'status'], 'current', 12.5, 11],
          'text-offset': [0, 1.15],
          'text-anchor': 'top',
          'text-optional': true,
        },
        paint: {
          'text-color': this.theme === 'dark' ? '#F3F0EE' : '#141413',
          'text-halo-color': this.theme === 'dark' ? '#141413' : '#FFFFFF',
          'text-halo-width': 1.6,
        },
      });
    }

    // 0b. Independent Journey Planner (A -> B) multi-leg overlay (never cleared by Quick Search)
    if (!this.map.getSource(JOURNEY_SOURCE_ID)) {
      this.map.addSource(JOURNEY_SOURCE_ID, {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
    }
    if (!this.map.getSource(JOURNEY_STOPS_SOURCE_ID)) {
      this.map.addSource(JOURNEY_STOPS_SOURCE_ID, {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
    }
    if (!this.map.getLayer(LAYER_JOURNEY_CASING_ID)) {
      this.map.addLayer({
        id: LAYER_JOURNEY_CASING_ID,
        type: 'line',
        source: JOURNEY_SOURCE_ID,
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': this.theme === 'dark' ? '#111827' : '#FFFFFF',
          'line-width': ['interpolate', ['linear'], ['zoom'], 10, 6, 14, 10, 17, 14],
          'line-opacity': 0.9,
          ...(this.activeMapEngine === 'mapbox' ? { 'line-emissive-strength': 1 } : {}),
        } as never,
      });
    }
    if (!this.map.getLayer(LAYER_JOURNEY_LINE_ID)) {
      this.map.addLayer({
        id: LAYER_JOURNEY_LINE_ID,
        type: 'line',
        source: JOURNEY_SOURCE_ID,
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': ['get', 'color'],
          'line-width': ['interpolate', ['linear'], ['zoom'], 10, 3.5, 14, 6, 17, 8.5],
          'line-dasharray': ['case', ['get', 'dashed'], ['literal', [1.8, 1.8]], ['literal', [1, 0]]],
          'line-opacity': 1,
          ...(this.activeMapEngine === 'mapbox' ? { 'line-emissive-strength': 1 } : {}),
        } as never,
      });
    }
    if (!this.map.getLayer(LAYER_JOURNEY_STOPS_ID)) {
      this.map.addLayer({
        id: LAYER_JOURNEY_STOPS_ID,
        type: 'circle',
        source: JOURNEY_STOPS_SOURCE_ID,
        filter: ['==', ['get', 'kind'], 'transfer'],
        paint: {
          'circle-radius': 5.5,
          'circle-color': '#FFFFFF',
          'circle-stroke-width': 2.6,
          'circle-stroke-color': '#1E293B',
          ...(this.activeMapEngine === 'mapbox' ? { 'circle-emissive-strength': 1 } : {}),
        } as never,
      });
    }

    const pinLayerId = 'interscope-journey-pins-layer';
    this.registerJourneyMapPinImage('interscope-jpin:origin', '#2563EB');
    this.registerJourneyMapPinImage('interscope-jpin:destination', '#EF4444');
    if (!this.map.getLayer(pinLayerId)) {
      this.map.addLayer({
        id: pinLayerId,
        type: 'symbol',
        source: JOURNEY_STOPS_SOURCE_ID,
        filter: ['in', ['get', 'kind'], ['literal', ['origin', 'destination']]],
        layout: {
          'icon-image': [
            'match',
            ['get', 'kind'],
            'origin',
            'interscope-jpin:origin',
            'interscope-jpin:destination',
          ],
          'icon-anchor': 'bottom',
          'icon-size': 0.92,
          'icon-pitch-alignment': 'viewport',
          'icon-rotation-alignment': 'viewport',
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
        } as never,
      });
    }

    if (!this.map.getSource(JOURNEY_LABELS_SOURCE_ID)) {
      this.map.addSource(JOURNEY_LABELS_SOURCE_ID, {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
    }
    if (!this.map.getLayer(LAYER_JOURNEY_LABELS_ID)) {
      this.map.addLayer({
        id: LAYER_JOURNEY_LABELS_ID,
        type: 'symbol',
        source: JOURNEY_LABELS_SOURCE_ID,
        layout: {
          'icon-image': ['get', 'imageId'],
          'icon-anchor': 'center',
          'icon-pitch-alignment': 'viewport',
          'icon-rotation-alignment': 'viewport',
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
        },
      });
    }

    // 1. Attach Three.js 3D Vehicle Custom Layer
    if (!this.map.getLayer(LAYER_3D_ID)) {
      const customLayer: CustomLayerInterface = {
        id: LAYER_3D_ID,
        type: 'custom',
        renderingMode: '3d',
        onAdd: (map, gl) => {
          if (!this.renderer) {
            this.renderer = new THREE.WebGLRenderer({
              canvas: map.getCanvas(),
              context: gl,
              antialias: this.quality !== 'battery_saver',
            });
            this.renderer.autoClear = false;
            this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
            this.renderer.toneMappingExposure = 0.92;
            // Never call renderer.setPixelRatio() on a shared MapLibre WebGL canvas —
            // MapLibre owns the drawingBuffer dimensions and DPR.
          }
        },
        render: (gl, args) => {
          if (!this.map || !this.renderer || this.disposed || this.paused) return;
          const now = performance.now();
          const dt = Math.min(0.1, Math.max(0, (now - this.lastFrameMs) / 1000));
          this.lastFrameMs = now;

          this.fpsFrameCount++;
          const fpsElapsed = now - this.fpsWindowStartMs;
          if (fpsElapsed >= 500) {
            const fps = Math.round((this.fpsFrameCount * 1000) / fpsElapsed);
            this.fpsFrameCount = 0;
            this.fpsWindowStartMs = now;
            this.options.onFpsUpdate?.(fps);
          }

          const profile = QUALITY_PROFILES[this.quality];
          const zoom = this.map.getZoom();
          const is2DOverlayMode = this.mapStyleId === 'mapbox-2d-overlay';
          const wants3D =
            !is2DOverlayMode &&
            this.show3DModels &&
            (this.vehicleRenderMode === '3d'
              ? zoom >= 11.4
              : this.vehicleRenderMode === 'auto'
                ? zoom >= profile.lod3dMinZoom
                : false);

          this.stepVehiclesAndScene(dt, zoom, wants3D, now);

          const hasActiveCorridorTrack =
            this.cameraMode !== 'free' &&
            this.corridorTrack.hasTrack() &&
            this.quality !== 'battery_saver';
          const effectiveSat = this.isGoogleSatelliteMode();
          const hasGoogle3D =
            resolveBasemapProvider(effectiveSat ? 'google-satellite' : this.mapStyleId) ===
              'google-3d-tiles' && this.google3DTiles.hasApiKey();

          if ((wants3D && this.vehicles.size > 0) || hasActiveCorridorTrack || hasGoogle3D) {
            this.renderer.resetState();
            gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
            gl.enable(gl.DEPTH_TEST);

            if (hasGoogle3D) {
              this.syncTilesCamera();
              this.google3DTiles.update(this.tilesCamera, this.renderer);
            }

            if (hasGoogle3D && zoom < GLOBE_CAMERA_MAX_ZOOM) {
              // Full-sphere perspective camera at planetary/continental zoom:
              // renders a rich procedural nebula + starfield + faint constellations behind Earth,
              // then draws the complete centered Google 3D Tiles sphere with zero horizon clipping.
              this.starfield.render(this.renderer, this.tilesCamera, {
                showConstellations: this.quality !== 'battery_saver',
                starCount: this.quality === 'battery_saver' ? 360 : 1400,
              });
              this.renderer.render(this.scene, this.tilesCamera);
            } else {
              // Mapbox GL JS v3 passes a Float64Array/Float32Array matrix directly (`ArrayBuffer.isView`),
              // whereas MapLibre GL JS v5 passes `{ defaultProjectionData: { mainMatrix } }`.
              const rawMatrix =
                Array.isArray(args) || ArrayBuffer.isView(args)
                  ? (args as unknown as ArrayLike<number>)
                  : args?.defaultProjectionData?.mainMatrix;
              if (!rawMatrix) return;
              const mainMatrix = new THREE.Matrix4().fromArray(rawMatrix);
              this.camera.projectionMatrix.multiplyMatrices(mainMatrix, this.sceneToMercator);
              this.renderer.render(this.scene, this.camera);
            }
          }

          // Adapt marker GeoJSON sync cadence to zoom & quality mode to keep UI hover snappy
          const baseIntervalMs =
            this.selectedVehicleId !== null
              ? 80
              : zoom < 12.2
                ? 480
                : zoom < 13.8
                  ? 220
                  : 90;
          const markerSyncIntervalMs = Math.max(
            baseIntervalMs,
            profile.minMarkerIntervalMs,
            this.isActivelyZooming ? 420 : 0,
          );
          if (
            (!this.isActivelyZooming && this.markersDirty) ||
            now - this.lastMarkerSyncMs >= markerSyncIntervalMs
          ) {
            this.lastMarkerSyncMs = now;
            this.markersDirty = false;
            this.scheduleMarkerSync();
          }

          if (this.options.onSelectedStopScreenPos) {
            if (this.selectedStopCoord && this.map) {
              const pt = this.map.project([
                this.selectedStopCoord.lon,
                this.selectedStopCoord.lat,
              ]);
              const w = this.options.container.clientWidth || 1280;
              const h = this.options.container.clientHeight || 720;
              const visible =
                Number.isFinite(pt.x) &&
                Number.isFinite(pt.y) &&
                pt.x >= -40 &&
                pt.x <= w + 40 &&
                pt.y >= -40 &&
                pt.y <= h + 40;
              this.options.onSelectedStopScreenPos({ x: pt.x, y: pt.y, visible });
            } else {
              this.options.onSelectedStopScreenPos(null);
            }
          }

          if (this.options.onSelectedVehicleScreenPos) {
            if (this.selectedVehicleId && this.cameraMode !== 'pov') {
              const sel = this.vehicles.get(this.selectedVehicleId);
              if (sel) {
                const pt = this.map.project([sel.currentLon, sel.currentLat]);
                const w = this.options.container.clientWidth || 1280;
                const h = this.options.container.clientHeight || 720;
                const visible =
                  Number.isFinite(pt.x) &&
                  Number.isFinite(pt.y) &&
                  pt.x >= -40 &&
                  pt.x <= w + 40 &&
                  pt.y >= -40 &&
                  pt.y <= h + 40;
                if (
                  Math.abs(pt.x - this.lastProjectedX) >= 0.5 ||
                  Math.abs(pt.y - this.lastProjectedY) >= 0.5 ||
                  visible !== this.lastProjectedVisible
                ) {
                  this.lastProjectedX = pt.x;
                  this.lastProjectedY = pt.y;
                  this.lastProjectedVisible = visible;
                  this.options.onSelectedVehicleScreenPos({ x: pt.x, y: pt.y, visible });
                }
              }
            } else if (this.lastProjectedVisible || this.lastProjectedX > -9000) {
              this.lastProjectedX = -9999;
              this.lastProjectedY = -9999;
              this.lastProjectedVisible = false;
              this.options.onSelectedVehicleScreenPos(null);
            }
          }

          this.map.triggerRepaint();
        },
      };

      this.map.addLayer(customLayer);
    }

    // 2. Attach GeoJSON Source + Multi-Zoom Synchronized Marker Layers (always above 3D)
    if (!this.map.getSource(VEHICLE_SOURCE_ID)) {
      this.map.addSource(VEHICLE_SOURCE_ID, {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
    }

    // Live 2D Transit Density Heatmap (strictly active ONLY in 'mapbox-2d-overlay' mode)
    if (!this.map.getLayer(LAYER_TRANSIT_HEATMAP_ID)) {
      this.map.addLayer(
        {
          id: LAYER_TRANSIT_HEATMAP_ID,
          type: 'heatmap',
          source: VEHICLE_SOURCE_ID,
          maxzoom: 22,
          layout: {
            visibility: this.mapStyleId === 'mapbox-2d-overlay' ? 'visible' : 'none',
          },
          paint: {
            'heatmap-weight': 1,
            'heatmap-intensity': ['interpolate', ['linear'], ['zoom'], 9, 0.8, 15, 1.8, 19, 2.2],
            'heatmap-radius': ['interpolate', ['linear'], ['zoom'], 9, 14, 14, 28, 17, 46, 20, 62],
            'heatmap-opacity': ['interpolate', ['linear'], ['zoom'], 10, 0.68, 16, 0.62, 20, 0.56],
            'heatmap-color': [
              'interpolate',
              ['linear'],
              ['heatmap-density'],
              0,
              'rgba(0, 122, 201, 0)',
              0.2,
              'rgba(56, 189, 248, 0.35)',
              0.45,
              'rgba(16, 185, 129, 0.55)',
              0.7,
              'rgba(245, 158, 11, 0.72)',
              1,
              'rgba(239, 68, 68, 0.86)',
            ],
          },
        },
        this.map.getLayer(LAYER_ROUTE_CASING_ID) ? LAYER_ROUTE_CASING_ID : undefined,
      );
    }

    const markerVisibility = this.showMarkers ? 'visible' : 'none';
    const rotatedVisibility =
      this.vehicleRenderMode === 'icon2d' || this.vehicleRenderMode === 'illustration2d'
        ? 'visible'
        : 'none';

    // Heading-rotated 2D icons / top-down vehicle illustrations (independent of map style)
    if (!this.map.getLayer(LAYER_ROTATED_VEHICLES_ID)) {
      this.map.addLayer({
        id: LAYER_ROTATED_VEHICLES_ID,
        type: 'symbol',
        source: VEHICLE_SOURCE_ID,
        minzoom: 9.8,
        layout: {
          visibility: rotatedVisibility,
          'icon-image':
            this.vehicleRenderMode === 'illustration2d'
              ? ['get', 'illustrationImage']
              : ['get', 'headingIconImage'],
          'icon-rotate': ['get', 'bearing'],
          'icon-rotation-alignment': 'map',
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
          'icon-size': [
            'interpolate',
            ['linear'],
            ['zoom'],
            10,
            0.58,
            13,
            0.85,
            16,
            1.15,
            18.5,
            1.4,
          ],
        },
      });
    }

    // Distant overview colored dots (crisp emissive colors, clean radii so dense hubs never mud into black)
    if (!this.map.getLayer(LAYER_DOTS_ID)) {
      this.map.addLayer({
        id: LAYER_DOTS_ID,
        type: 'circle',
        source: VEHICLE_SOURCE_ID,
        maxzoom: 12.2,
        layout: {
          visibility: markerVisibility,
        },
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 6, 3.0, 9.5, 4.0, 11.8, 5.2],
          'circle-color': ['get', 'color'],
          'circle-stroke-color': 'rgba(255, 255, 255, 0.85)',
          'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 6, 0.9, 11.8, 1.5],
          'circle-opacity': ['case', ['get', 'stale'], 0.45, 0.9],
          ...(this.activeMapEngine === 'mapbox' ? { 'circle-emissive-strength': 1 } : {}),
        } as never,
      });
    }

    // Compact badges for medium-far zoom (9.8 – 12.0) — strictly collision-free
    if (!this.map.getLayer(LAYER_COMPACT_ID)) {
      this.map.addLayer({
        id: LAYER_COMPACT_ID,
        type: 'symbol',
        source: VEHICLE_SOURCE_ID,
        minzoom: 9.8,
        maxzoom: 12.0,
        filter: ['!=', ['get', 'selected'], true],
        layout: {
          visibility: markerVisibility,
          'icon-image': ['get', 'compactImage'],
          'icon-anchor': 'bottom',
          'icon-offset': [0, -6],
          'icon-pitch-alignment': 'viewport',
          'icon-rotation-alignment': 'viewport',
          'icon-allow-overlap': false,
          'icon-ignore-placement': false,
          'icon-padding': 6,
          'symbol-sort-key': ['case', ['get', 'selected'], 0, ['get', 'stale'], 2, 1],
        },
      });
    }

    // Full mode-icon + route-label pills for medium & close zoom (12.0 – 22)
    // Only allow overlap once zoomed right into street level (>= 14.6) to keep overview clean & readable
    if (!this.map.getLayer(LAYER_FULL_ID)) {
      this.map.addLayer({
        id: LAYER_FULL_ID,
        type: 'symbol',
        source: VEHICLE_SOURCE_ID,
        minzoom: 12.0,
        filter: ['!=', ['get', 'selected'], true],
        layout: {
          visibility: markerVisibility,
          'icon-image': ['get', 'fullImage'],
          'icon-anchor': 'bottom',
          'icon-pitch-alignment': 'viewport',
          'icon-rotation-alignment': 'viewport',
          'icon-offset': [
            'interpolate',
            ['linear'],
            ['zoom'],
            12.0,
            ['literal', [0, -8]],
            13.8,
            ['literal', [0, -18]],
            16.5,
            ['literal', [0, -30]],
          ],
          'icon-allow-overlap': ['step', ['zoom'], false, 14.6, true],
          'icon-ignore-placement': false,
          'icon-padding': 6,
          'symbol-sort-key': ['case', ['get', 'selected'], 0, ['get', 'stale'], 2, 1],
        },
      });
    }

    // Dedicated top layer for Selected Vehicle — ALWAYS visible across every zoom level (0–22)
    if (!this.map.getLayer(LAYER_SELECTED_ID)) {
      this.map.addLayer({
        id: LAYER_SELECTED_ID,
        type: 'symbol',
        source: VEHICLE_SOURCE_ID,
        filter: ['==', ['get', 'selected'], true],
        layout: {
          visibility: 'visible',
          'icon-image': ['get', 'fullImage'],
          'icon-anchor': 'bottom',
          'icon-pitch-alignment': 'viewport',
          'icon-rotation-alignment': 'viewport',
          'icon-offset': [
            'interpolate',
            ['linear'],
            ['zoom'],
            10.0,
            ['literal', [0, -8]],
            13.8,
            ['literal', [0, -20]],
            16.5,
            ['literal', [0, -34]],
          ],
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
        },
      });
    }

    this.applySatelliteVisibility(this.mapStyleId === 'google-satellite');
    this.syncGlobeProjection();
    this.syncGlobeDragLock();
    this.applyBuildingRealism();
    this.attachUserLocationLayers();
    this.syncUserLocationGeoJson();
    this.markersDirty = true;
    this.syncRouteOverlayGeoJson();
    this.syncJourneyOverlayGeoJson();
    this.syncMarkerGeoJson();
  }

  private attachUserLocationLayers(): void {
    if (!this.map) return;
    if (!this.map.getSource(USER_LOCATION_SOURCE_ID)) {
      this.map.addSource(USER_LOCATION_SOURCE_ID, {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
    }
    if (!this.map.getLayer(LAYER_USER_LOC_HALO_ID)) {
      this.map.addLayer({
        id: LAYER_USER_LOC_HALO_ID,
        type: 'circle',
        source: USER_LOCATION_SOURCE_ID,
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 14, 15, 22, 18, 30],
          'circle-color': '#2563EB',
          'circle-opacity': 0.18,
          'circle-stroke-width': 1.2,
          'circle-stroke-color': '#2563EB',
          'circle-stroke-opacity': 0.35,
        },
      });
    }
    if (!this.map.getLayer(LAYER_USER_LOC_DOT_ID)) {
      this.map.addLayer({
        id: LAYER_USER_LOC_DOT_ID,
        type: 'circle',
        source: USER_LOCATION_SOURCE_ID,
        paint: {
          'circle-radius': 7.5,
          'circle-color': '#2563EB',
          'circle-stroke-width': 2.8,
          'circle-stroke-color': '#FFFFFF',
        },
      });
    }
  }

  private syncUserLocationGeoJson(): void {
    if (!this.map || !this.styleReady) return;
    const src = this.map.getSource(USER_LOCATION_SOURCE_ID) as GeoJSONSource | undefined;
    if (!src) return;
    if (!this.userLocation) {
      src.setData({ type: 'FeatureCollection', features: [] });
      return;
    }
    src.setData({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          geometry: {
            type: 'Point',
            coordinates: [this.userLocation.lon, this.userLocation.lat],
          },
          properties: {
            accuracy: this.userLocation.accuracyMeters ?? 0,
          },
        },
      ],
    });
  }

  /**
   * Display the user's current position as a crisp blue dot with halo ring.
   * Persists across map style / satellite switches automatically.
   */
  setUserLocation(
    lat: number,
    lon: number,
    accuracyMeters: number | null = null,
    flyTo = true,
    zoom = 15.2,
  ): void {
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
    this.userLocation = { lat, lon, accuracyMeters };
    this.syncUserLocationGeoJson();
    if (flyTo && this.map) {
      // Release follow/POV so camera moves cleanly to the user
      this.followVehicleId = null;
      this.cameraMode = 'free';
      this.cameraInitialized = false;
      this.options.onCameraModeChange?.('free', 'manual');
      this.map.flyTo({
        center: [lon, lat],
        zoom: Math.max(this.map.getZoom(), zoom),
        pitch: this.map.getPitch(),
        duration: 850,
        essential: true,
      });
    }
    this.map?.triggerRepaint();
  }

  clearUserLocation(): void {
    this.userLocation = null;
    this.syncUserLocationGeoJson();
    this.map?.triggerRepaint();
  }

  private registerBadgeImage(spec: MarkerBadgeSpec): void {
    if (!this.map || !this.styleReady) return;
    if (this.registeredImages.has(spec.imageId) && this.map.hasImage(spec.imageId)) {
      return;
    }
    const rendered = renderMarkerBadgeImage(spec);
    if (!rendered) return;
    try {
      if (!this.map.hasImage(spec.imageId)) {
        this.map.addImage(spec.imageId, rendered, { pixelRatio: 2 });
      }
      this.registeredImages.add(spec.imageId);
    } catch {
      // Style might be mid-transition; styleimagemissing will retry automatically
    }
  }

  private buildSceneToMercator(
    originMerc: maplibregl.MercatorCoordinate,
    originScale: number,
  ): THREE.Matrix4 {
    // Right-handed local meters (+X East, +Y Up, -Z North) -> MapLibre left-handed Mercator
    const rotX = new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(1, 0, 0), Math.PI / 2);
    return new THREE.Matrix4()
      .makeTranslation(originMerc.x, originMerc.y, originMerc.z ?? 0)
      .scale(new THREE.Vector3(originScale, -originScale, originScale))
      .multiply(rotX);
  }

  private getOrCreateVehicleMesh(state: InterpolatedVehicleState): THREE.Group {
    const stale = state.data.status === 'stale' || state.data.status === 'offline';
    const visualState: VehicleVisualState = stale
      ? 'stale'
      : state.data.position.level === 'underground'
        ? 'underground'
        : 'surface';
    const modelKey = `${state.data.asset.modelType}:${state.data.asset.liveryId}:${visualState}`;
    const existing = this.vehicleMeshes.get(state.id);

    if (existing && existing.modelKey === modelKey) {
      return existing.group;
    }

    if (existing) {
      this.scene.remove(existing.group);
    }

    const livery = resolveLivery(state.data.asset.liveryId, state.data.mode);
    const group = this.modelFactory.buildVehicleGroup(
      state.data.asset.modelType,
      livery,
      visualState,
    );
    this.scene.add(group);
    this.vehicleMeshes.set(state.id, { group, modelKey });
    return group;
  }

  private isInsideCityBounds(lat: number, lon: number): boolean {
    if (!this.cityBounds) return true;
    const [minLon, minLat, maxLon, maxLat] = this.cityBounds;
    return lon >= minLon && lon <= maxLon && lat >= minLat && lat <= maxLat;
  }

  /**
   * Decide whether a vehicle should be rendered.
   * When a specific vehicle is selected, isolate ONLY vehicles on that same mode & route
   * (e.g. selecting Bus 531 shows all Bus 531 vehicles and hides all other traffic).
   */
  private isVehicleVisibleForCurrentSelection(state: InterpolatedVehicleState): boolean {
    if (!this.showUnderground && state.data.position.level === 'underground') return false;

    const isSelected = state.id === this.selectedVehicleId;
    const isFollowed = state.id === this.followVehicleId;

    // Default-hide non-passenger / layover yard units (e.g. parked Train X with stale timetable)
    // unless the user opts in via Display & Layers or explicitly selected/followed the unit.
    if (!this.showLayoverUnits && !isSelected && !isFollowed) {
      const { operationalState } = classifyVehicleOperationalState(state.data);
      if (operationalState === 'layover') {
        return false;
      }
    }

    if (this.cityBounds && !isSelected && !isFollowed) {
      if (!this.isInsideCityBounds(state.currentLat, state.currentLon)) {
        return false;
      }
    }

    if (this.selectedVehicleId) {
      const selected = this.vehicles.get(this.selectedVehicleId);
      if (selected) {
        if (selected.data.route) {
          return (
            state.data.mode === selected.data.mode &&
            state.data.route === selected.data.route
          );
        }
        return state.id === selected.id;
      }
    }

    return this.activeModes.has(state.data.mode);
  }

  /**
   * Current visible viewport bounds padded by 35% on each side so vehicles near
   * the edge are prefetched smoothly while far-away vehicles skip 3D & GeoJSON work.
   */
  private getPrefetchBounds(): [number, number, number, number] | null {
    if (!this.map) return null;
    const b = this.map.getBounds();
    const west = b.getWest();
    const south = b.getSouth();
    const east = b.getEast();
    const north = b.getNorth();
    const pad = QUALITY_PROFILES[this.quality].prefetchPad;
    const padLon = Math.max(0.002, (east - west) * pad);
    const padLat = Math.max(0.002, (north - south) * pad);
    return [west - padLon, south - padLat, east + padLon, north + padLat];
  }

  private recordVehicleTrailPoint(id: string, x: number, z: number): LocalPoint[] {
    let trail = this.vehicleTrails.get(id);
    if (!trail) {
      trail = [{ x, z }];
      this.vehicleTrails.set(id, trail);
      return trail;
    }
    const last = trail[trail.length - 1]!;
    const dist = Math.hypot(x - last.x, z - last.z);
    if (dist > 90) {
      // Teleport / feed jump: reset curve history cleanly so cars never stretch across gaps
      trail.length = 0;
      trail.push({ x, z });
    } else if (dist >= 1.8) {
      trail.push({ x, z });
      if (trail.length > 48) {
        trail.shift();
      }
    }
    return trail;
  }

  private stepVehiclesAndScene(
    dtSeconds: number,
    zoom: number,
    render3D: boolean,
    nowMs: number,
  ): void {
    // In active Journey Planner Route Mode, hide 3D vehicles WITHOUT disposing InstancedMesh buffers
    if (this.routeModeActive) {
      this.consistInstancer.hideAll();
      this.selectionRing.visible = false;
      return;
    }

    this.consistInstancer.beginFrame();

    // True-to-life scale at close street zoom, subtle readability boost at medium zoom
    const zoomScaleBoost =
      zoom >= 15.5 ? 1.0 : zoom >= 14.0 ? 1.15 : zoom >= 13.0 ? 1.3 : 1.45;
    const pBounds = this.getPrefetchBounds();
    const isGoogleMode =
      resolveBasemapProvider(
        this.isGoogleSatelliteMode() ? 'google-satellite' : this.mapStyleId,
      ) === 'google-3d-tiles';
    const googleTilesReady = isGoogleMode && this.google3DTiles.isActive();
    if (googleTilesReady && !this.isActivelyZooming) {
      this.google3DTiles.ensureBaselineProbe(nowMs);
    }
    const googleBaselineY = googleTilesReady ? this.google3DTiles.getBaselineGroundY() : null;
    let raycastsUsed = 0;

    // Collect trusted moving trains once per frame for bucketed rail-axis alignment (8° buckets,
    // double-angle axial coherence). Zero city-specific hardcoding.
    const trustedMovingTrains: Array<{ lat: number; lon: number; axisDeg: number; cos2: number; sin2: number }> = [];
    let debugAlignedCount = 0;
    let debugFallbackCount = 0;
    let debugLastReason = 'none';
    if (render3D) {
      for (const s of this.vehicles.values()) {
        if (s.data.mode !== 'train') continue;
        const speedMs = s.data.position.speedMs;
        if (s.data.position.bearing === null || speedMs === null || speedMs < 1.2) continue;
        const axisDeg = ((s.currentBearing % 180) + 180) % 180;
        const rad2 = ((axisDeg * 2) * Math.PI) / 180;
        trustedMovingTrains.push({
          lat: s.currentLat,
          lon: s.currentLon,
          axisDeg,
          cos2: Math.cos(rad2),
          sin2: Math.sin(rad2),
        });
      }
    }

    let selectedPositioned = false;

    for (const state of this.vehicles.values()) {
      const isSelected = state.id === this.selectedVehicleId;
      const isFollowed = state.id === this.followVehicleId;
      const inBounds =
        isSelected ||
        isFollowed ||
        !pBounds ||
        (state.targetLon >= pBounds[0] &&
          state.targetLon <= pBounds[2] &&
          state.targetLat >= pBounds[1] &&
          state.targetLat <= pBounds[3]);

      if (!inBounds) {
        continue;
      }

      sampleInterpolatedPose(state, nowMs, dtSeconds);

      // Align stationary trains lacking a trusted bearing using bucketed axis mode (8° buckets)
      // with minimum sample (>= 2) and coherence (>= 0.72) thresholds. Retain last bearing on low confidence.
      const isStationaryConsist =
        state.data.position.speedMs !== null && state.data.position.speedMs < 0.5;
      if (state.data.mode === 'train') {
        const { headingTrusted } = classifyVehicleOperationalState(state.data);
        if (!headingTrusted || isStationaryConsist) {
          const BUCKET_DEG = 8;
          const buckets = new Map<number, { count: number; sumCos: number; sumSin: number }>();
          let totalCount = 0;
          let sumCosAll = 0;
          let sumSinAll = 0;
          for (const t of trustedMovingTrains) {
            if (Math.abs(t.lat - state.currentLat) > 0.0045 || Math.abs(t.lon - state.currentLon) > 0.008) {
              continue;
            }
            const bKey = Math.floor(t.axisDeg / BUCKET_DEG);
            const entry = buckets.get(bKey) ?? { count: 0, sumCos: 0, sumSin: 0 };
            entry.count += 1;
            entry.sumCos += t.cos2;
            entry.sumSin += t.sin2;
            buckets.set(bKey, entry);
            totalCount++;
            sumCosAll += t.cos2;
            sumSinAll += t.sin2;
          }

          if (totalCount < 2) {
            debugFallbackCount++;
            debugLastReason = totalCount === 0 ? 'no_samples' : 'insufficient_samples';
          } else {
            // Find dominant 8° bucket
            let bestBucket: { count: number; sumCos: number; sumSin: number } | null = null;
            for (const entry of buckets.values()) {
              if (!bestBucket || entry.count > bestBucket.count) bestBucket = entry;
            }
            const coherence = Math.hypot(sumCosAll, sumSinAll) / totalCount;
            if (bestBucket && coherence >= 0.72) {
              const axisDeg =
                ((Math.atan2(bestBucket.sumSin, bestBucket.sumCos) * 90) / Math.PI + 180) % 180;
              const oppDeg = axisDeg + 180;
              const dAxis = Math.abs(shortestAngleDelta(state.currentBearing, axisDeg));
              const dOpp = Math.abs(shortestAngleDelta(state.currentBearing, oppDeg));
              state.currentBearing = dAxis <= dOpp ? axisDeg : oppDeg;
              debugAlignedCount++;
            } else {
              debugFallbackCount++;
              debugLastReason = `low_coherence:${coherence.toFixed(2)}`;
            }
          }
        }
      }
      // Hide ALL segments of the followed consist inside windshield POV to prevent rear/front car clipping
      const hideOwnInPov = (isSelected || isFollowed) && this.cameraMode === 'pov';
      const visible = !hideOwnInPov && this.isVehicleVisibleForCurrentSelection(state);

      if (!visible || !render3D) {
        continue;
      }

      const merc = maplibregl.MercatorCoordinate.fromLngLat(
        [state.currentLon, state.currentLat],
        0,
      );

      // Local right-handed meter coordinates relative to city anchor
      const localX = (merc.x - this.originMerc.x) / this.originScale;
      const localZ = (merc.y - this.originMerc.y) / this.originScale;
      const baseLocalY = ((merc.z ?? 0) - (this.originMerc.z ?? 0)) / this.originScale;

      const trail = this.recordVehicleTrailPoint(state.id, localX, localZ);

      // Correct for Web Mercator latitude scale variation
      const latScale = merc.meterInMercatorCoordinateUnits() / this.originScale;
      const finalScale = latScale * zoomScaleBoost * (isSelected ? 1.06 : 1.0);
      let surfaceY = baseLocalY;
      if (googleTilesReady && state.data.position.level !== 'underground') {
        const cached = this.elevationCache.get(state.id);
        const movedFar =
          !cached ||
          Math.hypot(localX - cached.x, localZ - cached.z) >= ELEVATION_MOVE_THRESHOLD_M;
        const expired = !cached || nowMs - cached.ts >= ELEVATION_CACHE_TTL_MS;
        const highPriority = isSelected || isFollowed;

        if (
          !this.isActivelyZooming &&
          (movedFar || expired) &&
          (highPriority || raycastsUsed < MAX_ELEVATION_RAYCASTS_PER_FRAME)
        ) {
          raycastsUsed++;
          const sampled = this.google3DTiles.sampleElevationAt(localX, localZ, {
            prevY: cached?.y ?? null,
            maxStepUpMeters: state.data.mode === 'train' ? 6.0 : 4.5,
            maxStepDownMeters: 8.0,
          });
          if (sampled !== null) {
            if (cached) {
              cached.x = localX;
              cached.z = localZ;
              cached.y = sampled;
              cached.ts = nowMs;
            } else {
              this.elevationCache.set(state.id, {
                x: localX,
                z: localZ,
                y: sampled,
                smoothedY: sampled,
                ts: nowMs,
              });
            }
          }
        }

        const entry = this.elevationCache.get(state.id);
        if (entry) {
          const damp = 1 - Math.exp(-5.5 * Math.max(0.008, dtSeconds));
          entry.smoothedY += (entry.y - entry.smoothedY) * damp;
          surfaceY = entry.smoothedY;
        } else if (googleBaselineY !== null) {
          surfaceY = googleBaselineY;
        }
      }
      const elevationLift =
        isGoogleMode && state.data.position.level !== 'underground'
          ? (MODE_ELEVATION_OFFSET_METERS[state.data.mode] ?? 0.35) * latScale
          : 0;
      const localY = surfaceY + elevationLift;

      const fullProfile = resolveVehiclePhysicalProfile(
        state.data,
        this.options.routeConsistOverrides,
      );
      const profile =
        this.quality === 'battery_saver'
          ? resolveBatterySaverProfile(fullProfile)
          : fullProfile;

      const livery = resolveLivery(state.data.asset.liveryId, state.data.mode);
      const stale = state.data.status === 'stale' || state.data.status === 'offline';
      const isGhost = stale || state.data.position.level === 'underground';
      const shadowColor = stale ? '#696969' : livery.primary;

      // Swap ONLY the single followed vehicle to a lazy-loaded hero .glb (skipped in battery_saver).
      // Low-poly InstancedMesh consist remains visible as automatic fallback until hero .glb is ready!
      const heroAllowed =
        isFollowed &&
        (this.cameraMode === 'follow' || this.cameraMode === 'follow3d') &&
        this.quality !== 'battery_saver';
      let useHero = false;
      if (heroAllowed) {
        const preset = getAtmospherePreset(this.mapStyleId);
        this.heroModels.ensureForVehicle(
          state.id,
          state.data.mode,
          livery,
          state.data.route,
          state.data.headsign ?? null,
          preset.emissiveBoost,
        );
        if (this.heroModels.isHeroActiveFor(state.id)) {
          useHero = true;
          this.heroModels.updateTransform(localX, localY, localZ, state.currentBearing, finalScale);
        }
      }

      if (!useHero) {
        // Lock all cars of stationary consists strictly collinear along the aligned bearing
        // (do NOT bend rear cars onto noisy GPS drift trail points).
        const activeCurve = isStationaryConsist
          ? null
          : (isSelected || isFollowed) && this.smoothedRouteLocal.length >= 2
            ? this.smoothedRouteLocal
            : trail.length >= 3
              ? trail
              : null;
        const poses = sampleConsistSegmentPoses(
          localX,
          localZ,
          state.currentBearing,
          profile,
          finalScale,
          activeCurve,
        );
        const includeShadows = this.quality !== 'battery_saver' || isSelected || isFollowed;
        for (let sIdx = 0; sIdx < profile.segments.length; sIdx++) {
          const seg = profile.segments[sIdx]!;
          const pose = poses[sIdx]!;
          this.consistInstancer.pushSegment(
            seg.role,
            pose.x,
            localY,
            pose.z,
            pose.bearingDeg,
            seg.widthMeters,
            seg.heightMeters,
            seg.lengthMeters,
            finalScale,
            shadowColor,
            isGhost,
            includeShadows,
          );
        }
      }

      if (isSelected) {
        if (this.cameraMode === 'pov') {
          this.selectionRing.visible = false;
        } else {
          selectedPositioned = true;
          const isChase = this.cameraMode === 'follow' || this.cameraMode === 'follow3d';
          this.selectionRingOuterMat.color.set(livery.primary);
          this.selectionRingOuterMat.opacity = isChase ? 0.38 : 0.92;
          const unitLen = profile.segments[0]?.lengthMeters ?? 12;
          const baseRadius = isChase
            ? Math.max(profile.widthMeters * 1.15, Math.min(unitLen * 0.44, 6.2))
            : Math.max(Math.min(profile.lengthMeters * 0.34, 15.5), profile.widthMeters * 1.25);
          const ringRadius = baseRadius * finalScale;
          const pulse = isChase ? 1 : 1 + Math.sin(nowMs * 0.005) * 0.05;
          this.selectionRing.visible = true;
          this.selectionRing.position.set(localX, localY + 0.06, localZ);
          this.selectionRing.scale.set(ringRadius * pulse, 1, ringRadius * pulse);
        }
      }
    }

    this.railAlignDebug = {
      sampleCount: trustedMovingTrains.length,
      alignedCount: debugAlignedCount,
      fallbackCount: debugFallbackCount,
      fallbackReason: debugLastReason,
    };

    this.consistInstancer.endFrame();

    if (!selectedPositioned) {
      this.selectionRing.visible = false;
    }
  }

  private scheduleMarkerSync(): void {
    if (this.markerSyncScheduled || this.disposed) return;
    this.markerSyncScheduled = true;
    queueMicrotask(() => {
      this.markerSyncScheduled = false;
      if (!this.disposed) {
        this.syncMarkerGeoJson();
      }
    });
  }

  private syncMarkerGeoJson(): void {
    if (!this.map || !this.styleReady || this.paused) return;
    const source = this.map.getSource(VEHICLE_SOURCE_ID) as GeoJSONSource | undefined;
    if (!source) return;

    const pBounds = this.getPrefetchBounds();
    const needsHeadingIcon = this.vehicleRenderMode === 'icon2d';
    const needsIllustration = this.vehicleRenderMode === 'illustration2d';

    const features: Array<{
      type: 'Feature';
      geometry: { type: 'Point'; coordinates: [number, number] };
      properties: Record<string, string | number | boolean>;
    }> = [];
    // Deduplicate stacked same-route badges when coupled train/tram units sit at the exact same platform
    const seenRouteBuckets = new Set<string>();

    for (const state of this.vehicles.values()) {
      if (!this.isVehicleVisibleForCurrentSelection(state)) continue;

      const selected = state.id === this.selectedVehicleId;
      // Hide the followed vehicle's own floating route badge inside windshield POV
      if (selected && this.cameraMode === 'pov') continue;

      if (
        !selected &&
        state.id !== this.followVehicleId &&
        pBounds &&
        (state.currentLon < pBounds[0] ||
          state.currentLon > pBounds[2] ||
          state.currentLat < pBounds[1] ||
          state.currentLat > pBounds[3])
      ) {
        continue;
      }

      if (!selected && state.id !== this.followVehicleId) {
        const latBucket = Math.round(state.currentLat * 3500); // ~32m grid
        const lonBucket = Math.round(state.currentLon * 2000); // ~28m grid at 60°N
        const bucketKey = `${state.data.mode}:${state.data.route ?? ''}:${latBucket}:${lonBucket}`;
        if (seenRouteBuckets.has(bucketKey)) {
          continue;
        }
        seenRouteBuckets.add(bucketKey);
      }

      const fullSpec = buildMarkerBadgeSpec(
        state.data,
        selected,
        this.theme,
        'full',
        this.modeLabels,
      );
      const compactSpec = buildMarkerBadgeSpec(
        state.data,
        selected,
        this.theme,
        'compact',
        this.modeLabels,
      );

      this.badgeSpecCache.set(fullSpec.imageId, fullSpec);
      this.badgeSpecCache.set(compactSpec.imageId, compactSpec);
      this.registerBadgeImage(fullSpec);
      this.registerBadgeImage(compactSpec);

      let headingIconId = '';
      if (needsHeadingIcon) {
        headingIconId = buildHeadingIconId(
          fullSpec.accentColor,
          selected,
          fullSpec.underground,
          fullSpec.stale,
        );
        if (!this.registeredImages.has(headingIconId) && this.map) {
          const rendered = renderHeadingIconImage(
            fullSpec.accentColor,
            selected,
            fullSpec.underground,
            fullSpec.stale,
          );
          if (rendered) {
            try {
              if (!this.map.hasImage(headingIconId)) {
                this.map.addImage(headingIconId, rendered, { pixelRatio: 2 });
              }
              this.registeredImages.add(headingIconId);
            } catch {
              // Style transitioning
            }
          }
        }
      }

      let illImageId = '';
      if (needsIllustration) {
        const livery = resolveLivery(state.data.asset.liveryId, state.data.mode);
        illImageId = buildIllustrationImageId(
          state.data.asset.modelType,
          livery.id,
          livery.primary,
          fullSpec.underground,
          fullSpec.stale,
        );
        if (!this.registeredImages.has(illImageId) && this.map) {
          const rendered = renderVehicleIllustrationImage(
            state.data.asset.modelType,
            livery.primary,
            livery.accent,
            livery.glass,
            fullSpec.underground,
            fullSpec.stale,
          );
          if (rendered) {
            try {
              if (!this.map.hasImage(illImageId)) {
                this.map.addImage(illImageId, rendered, { pixelRatio: 2 });
              }
              this.registeredImages.add(illImageId);
            } catch {
              // Style transitioning
            }
          }
        }
      }

      features.push({
        type: 'Feature',
        geometry: {
          type: 'Point',
          coordinates: [state.currentLon, state.currentLat],
        },
        properties: {
          id: state.id,
          mode: state.data.mode,
          route: state.data.route ?? '',
          label: fullSpec.label,
          color: fullSpec.accentColor,
          bearing: state.currentBearing,
          selected,
          stale: fullSpec.stale,
          fullImage: fullSpec.imageId,
          compactImage: compactSpec.imageId,
          headingIconImage: headingIconId,
          illustrationImage: illImageId,
        },
      });
    }

    source.setData({
      type: 'FeatureCollection',
      features,
    });
  }

  private findClosestVehicleAtPoint(
    screenX: number,
    screenY: number,
    maxDistPx: number,
  ): UnifiedVehicle | null {
    if (!this.map) return null;
    let closest: UnifiedVehicle | null = null;
    let bestDist = maxDistPx;

    for (const state of this.vehicles.values()) {
      if (!this.isVehicleVisibleForCurrentSelection(state)) continue;
      const projected = this.map.project([state.currentLon, state.currentLat]);
      const dist = Math.hypot(projected.x - screenX, projected.y - screenY);
      if (dist < bestDist) {
        bestDist = dist;
        closest = state.data;
      }
    }
    return closest;
  }

  private handleMapClick(screenX: number, screenY: number): void {
    if (!this.map) return;

    // 1. Check direct hit on rendered marker pill layers first (matches exact visual pill hitbox!)
    const existingLayers = INTERACTIVE_MARKER_LAYERS.filter((id) => Boolean(this.map?.getLayer(id)));
    if (existingLayers.length > 0) {
      const features = this.map.queryRenderedFeatures([screenX, screenY], {
        layers: existingLayers,
      });
      const hitId = features[0]?.properties?.id;
      if (typeof hitId === 'string') {
        const matched = this.vehicles.get(hitId);
        if (matched && this.activeModes.has(matched.data.mode)) {
          this.selectVehicle(matched.id, false);
          return;
        }
      }
    }

    // 2. Fallback to proximity check against 3D vehicle geographic center
    const closest = this.findClosestVehicleAtPoint(screenX, screenY, 34);
    if (closest) {
      this.selectVehicle(closest.id, false);
      return;
    }

    // 3. Check click on rendered route stops or basemap transit stations/stops
    if (this.options.onStopClick && this.styleReady) {
      if (this.map.getLayer(LAYER_ROUTE_STOPS_ID)) {
        const stopHits = this.map.queryRenderedFeatures([screenX, screenY], {
          layers: [LAYER_ROUTE_STOPS_ID],
        });
        const hit = stopHits[0];
        if (hit && hit.geometry.type === 'Point') {
          const [lon, lat] = hit.geometry.coordinates as [number, number];
          const props = (hit.properties ?? {}) as Record<string, unknown>;
          this.options.onStopClick({
            stopId: typeof props.id === 'string' ? props.id : undefined,
            name: typeof props.name === 'string' ? props.name : undefined,
            lat,
            lon,
          });
          return;
        }
      }

      // Check basemap transit station/stop POI labels (Mapbox Standard / OpenFreeMap)
      const allHits = this.map.queryRenderedFeatures([
        [screenX - 10, screenY - 10],
        [screenX + 10, screenY + 10],
      ]);
      for (const f of allHits) {
        const layerId = (f.layer?.id ?? '').toLowerCase();
        const props = (f.properties ?? {}) as Record<string, unknown>;
        const cls = String(props.class ?? props.maki ?? props.type ?? '').toLowerCase();
        const isTransitPoi =
          layerId.includes('transit') ||
          layerId.includes('station') ||
          cls.includes('rail') ||
          cls.includes('bus') ||
          cls.includes('metro') ||
          cls.includes('subway') ||
          cls.includes('tram') ||
          cls.includes('ferry') ||
          cls.includes('station') ||
          cls.includes('transit');
        if (isTransitPoi && f.geometry.type === 'Point') {
          const [lon, lat] = f.geometry.coordinates as [number, number];
          const name =
            typeof props.name === 'string'
              ? props.name
              : typeof props.name_en === 'string'
                ? props.name_en
                : undefined;
          this.options.onStopClick({ name, lat, lon });
          return;
        }
      }
    }

    if (this.selectedVehicleId) {
      this.selectVehicle(null, false);
    }
  }

  private computeCounts(): VehicleCountsByMode {
    const counts: VehicleCountsByMode = {
      total: 0,
      bus: 0,
      tram: 0,
      metro: 0,
      train: 0,
      ferry: 0,
    };
    for (const state of this.vehicles.values()) {
      if (this.cityBounds && !this.isInsideCityBounds(state.currentLat, state.currentLon)) {
        continue;
      }
      counts.total++;
      counts[state.data.mode]++;
    }
    return counts;
  }

  private pruneStaleMeshes(): void {
    for (const id of Array.from(this.vehicleTrails.keys())) {
      if (!this.vehicles.has(id)) {
        this.vehicleTrails.delete(id);
        this.elevationCache.delete(id);
      }
    }
  }

  private emitStreamStatus(connected: boolean): void {
    const counts = this.computeCounts();
    this.options.onStreamStatus?.({
      connected,
      region: this.region,
      vehicleCount: counts.total,
      counts,
    });
  }

  private connectWebSocket(): void {
    if (this.disposed) return;
    try {
      this.ws = new WebSocket(this.options.wsUrl);
    } catch {
      this.scheduleReconnect();
      return;
    }

    this.ws.onopen = () => {
      this.reconnectAttempt = 0;
      this.sendSubscribe();
      this.emitStreamStatus(true);
    };

    this.ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(String(event.data)) as ServerWsMessage;
        const now = performance.now();
          if ('region' in msg && msg.region !== this.region && msg.type !== 'REGION_STATUS_CHANGED') {
            return;
          }
          if (msg.type === 'SNAPSHOT') {
          const nextIds = new Set<string>();
          for (const v of msg.vehicles) {
            nextIds.add(v.id);
            const prev = this.vehicles.get(v.id);
            this.vehicles.set(v.id, applyVehicleUpdate(prev, v, now));
          }
          for (const existingId of Array.from(this.vehicles.keys())) {
            if (!nextIds.has(existingId)) {
              this.vehicles.delete(existingId);
            }
          }
          this.pruneStaleMeshes();
          this.markersDirty = true;
          this.emitStreamStatus(true);

          if (this.selectedVehicleId) {
            const updatedSelected = this.vehicles.get(this.selectedVehicleId);
            if (updatedSelected) {
              this.options.onSelectedVehicleUpdated?.(updatedSelected.data);
            }
          }
        } else if (msg.type === 'VEHICLES_BATCH') {
          let added = false;
          for (const v of msg.upserts) {
            const prev = this.vehicles.get(v.id);
            const next = applyVehicleUpdate(prev, v, now);
            this.vehicles.set(v.id, next);
            if (!prev) added = true;
            if (v.id === this.selectedVehicleId) {
              this.options.onSelectedVehicleUpdated?.(next.data);
            }
          }
          let removedAny = false;
          for (const id of msg.removed) {
            if (this.vehicles.delete(id)) removedAny = true;
            if (this.followVehicleId === id) {
              const prevCam = this.previousCamera;
              this.followVehicleId = null;
              this.cameraMode = 'free';
              this.cameraInitialized = false;
              this.previousCamera = null;
              if (this.map && prevCam) {
                this.safeSetFov(prevCam.fov);
              }
              this.syncFollowEnvironment();
              this.options.onFollowReleased?.(id, 'vehicle_removed');
              this.options.onCameraModeChange?.('free', 'vehicle_removed');
            }
            if (this.selectedVehicleId === id) {
              this.selectedVehicleId = null;
              this.options.onVehicleDeselected?.();
            }
          }
          if (removedAny) this.pruneStaleMeshes();
          if (added || removedAny) {
            this.markersDirty = true;
            this.emitStreamStatus(true);
          }
        } else if (msg.type === 'REGION_STATUS_CHANGED') {
          this.options.onRegionStatus?.({
            region: msg.region,
            status: msg.status,
            vehicleCount: msg.vehicleCount,
          });
        } else if (msg.type === 'VEHICLE_CREATED' || msg.type === 'VEHICLE_UPDATED') {
          const prev = this.vehicles.get(msg.vehicle.id);
          const next = applyVehicleUpdate(prev, msg.vehicle, now);
          this.vehicles.set(msg.vehicle.id, next);
          if (!prev) {
            this.emitStreamStatus(true);
          }
          if (msg.vehicle.id === this.selectedVehicleId) {
            this.options.onSelectedVehicleUpdated?.(next.data);
          }
        } else if (msg.type === 'VEHICLE_REMOVED') {
          this.vehicles.delete(msg.vehicleId);
          this.pruneStaleMeshes();
          this.markersDirty = true;
          this.emitStreamStatus(true);

          if (this.followVehicleId === msg.vehicleId) {
            const prevCam = this.previousCamera;
            this.followVehicleId = null;
            this.cameraMode = 'free';
            this.cameraInitialized = false;
            this.previousCamera = null;
            if (this.map && prevCam) {
              this.safeSetFov(prevCam.fov);
            }
            this.syncFollowEnvironment();
            this.options.onFollowReleased?.(msg.vehicleId, 'vehicle_removed');
            this.options.onCameraModeChange?.('free', 'vehicle_removed');
          }
          if (this.selectedVehicleId === msg.vehicleId) {
            this.selectedVehicleId = null;
            this.options.onVehicleDeselected?.();
          }
        }
      } catch {
        // Ignore malformed server frame
      }
    };

    this.ws.onclose = () => {
      this.emitStreamStatus(false);
      this.scheduleReconnect();
    };
  }

  private scheduleReconnect(): void {
    if (this.disposed || this.reconnectTimer !== null) return;
    const delay = Math.min(15_000, 1000 * Math.pow(1.6, this.reconnectAttempt++));
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      this.connectWebSocket();
    }, delay);
  }

  private sendSubscribe(): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    // Always subscribe to all modes in the region so per-mode live counts stay accurate
    // and toggling filters updates instantly with zero network flicker
    this.ws.send(
      JSON.stringify({
        type: 'SUBSCRIBE_REGION',
        region: this.region,
      }),
    );
  }

  getVehiclesSnapshot(): UnifiedVehicle[] {
    const out: UnifiedVehicle[] = [];
    for (const s of this.vehicles.values()) {
      out.push(s.data);
    }
    return out;
  }

  setFilters(modes: TransportMode[]): void {
    this.activeModes = new Set(modes);
    if (this.selectedVehicleId) {
      const sel = this.vehicles.get(this.selectedVehicleId);
      if (sel && !this.activeModes.has(sel.data.mode)) {
        this.selectVehicle(null, false);
      }
    }
    this.markersDirty = true;
    this.syncMarkerGeoJson();
    this.map?.triggerRepaint();
  }

  setShow3DModels(visible: boolean): void {
    this.show3DModels = visible;
    if (!visible) {
      this.consistInstancer.hideAll();
      this.selectionRing.visible = false;
    }
    this.map?.triggerRepaint();
  }

  setShowUnderground(visible: boolean): void {
    this.showUnderground = visible;
    this.markersDirty = true;
    this.syncMarkerGeoJson();
    this.map?.triggerRepaint();
  }

  /** Temporary dev/debug counter for parked-train rail-axis alignment diagnostics. */
  getRailAlignDebugStats(): {
    sampleCount: number;
    alignedCount: number;
    fallbackCount: number;
    fallbackReason: string;
  } {
    return { ...this.railAlignDebug };
  }

  /** Toggle visibility of parked / non-passenger yard trains (e.g. Train X) without recreating InstancedMesh buffers. */
  setShowLayoverUnits(visible: boolean): void {
    this.showLayoverUnits = visible;
    this.markersDirty = true;
    this.syncMarkerGeoJson();
    this.map?.triggerRepaint();
  }

  /**
   * Switch the active transit region, re-anchor the local float32 meter-space origin,
   * clear old region meshes, subscribe to ALL vehicles of the new region, and move camera there.
   * Uses instant `jumpTo` when `animate` is false or the jump exceeds 120 km so MapLibre
   * does not stall decoding hundreds of intermediate 3D vector tiles across countries/seas.
   */
  /**
   * Scope displayed vehicles and mode counts to a specific city bounding box
   * (e.g. Espoo inside `fi-hsl`), or pass `null` to show the entire region.
   */
  setCityBounds(bbox: BBox | null): void {
    this.cityBounds = bbox;
    if (this.selectedVehicleId && bbox) {
      const sel = this.vehicles.get(this.selectedVehicleId);
      if (sel && !this.isInsideCityBounds(sel.currentLat, sel.currentLon)) {
        this.selectVehicle(null, false);
      }
    }
    this.markersDirty = true;
    this.syncMarkerGeoJson();
    this.emitStreamStatus(Boolean(this.ws && this.ws.readyState === WebSocket.OPEN));
    this.map?.triggerRepaint();
  }

  setActiveRegion(
    regionId: string,
    lat: number,
    lon: number,
    zoom = 13.4,
    pitch = 50,
    animate = true,
    cityBounds?: BBox | null,
  ): void {
    const regionChanged = regionId !== this.region;
    const prevCenter = this.map?.getCenter();
    const distanceMeters = prevCenter
      ? haversineDistanceMeters(prevCenter.lat, prevCenter.lng, lat, lon)
      : Infinity;
    const shouldAnimate = animate && distanceMeters <= 120_000;

    this.region = regionId;
    if (cityBounds !== undefined) {
      this.cityBounds = cityBounds;
    } else if (regionChanged) {
      this.cityBounds = null;
    }
    this.originLngLat = [lon, lat];
    this.originMerc = maplibregl.MercatorCoordinate.fromLngLat(this.originLngLat, 0);
    this.originScale = this.originMerc.meterInMercatorCoordinateUnits();
    this.sceneToMercator = this.buildSceneToMercator(this.originMerc, this.originScale);

    if (regionChanged) {
      this.elevationCache.clear();
      this.vehicleTrails.clear();
      this.consistInstancer.hideAll();
      this.google3DTiles.updateOrigin(lat, lon);
      const prevCam = this.previousCamera;
      this.followVehicleId = null;
      this.cameraMode = 'free';
      this.cameraInitialized = false;
      this.previousCamera = null;
      if (this.map && prevCam) {
        this.safeSetFov(prevCam.fov);
      }
      this.selectedVehicleId = null;
      this.selectionRing.visible = false;
      this.activeRoute = null;
      this.smoothedRouteLocal = [];
      this.corridorTrack.clear();
      this.syncFollowEnvironment();
      this.syncRouteOverlayGeoJson();
      this.vehicles.clear();
      this.pruneStaleMeshes();
      this.markersDirty = true;
      this.syncMarkerGeoJson();
      this.options.onCameraModeChange?.('free', 'manual');
      this.options.onVehicleDeselected?.();
      this.emitStreamStatus(Boolean(this.ws && this.ws.readyState === WebSocket.OPEN));
      this.sendSubscribe();
    } else {
      if (this.activeRoute) {
        this.rebuildCorridorTrack();
      }
      if (cityBounds !== undefined) {
        if (this.selectedVehicleId && cityBounds) {
          const sel = this.vehicles.get(this.selectedVehicleId);
          if (sel && !this.isInsideCityBounds(sel.currentLat, sel.currentLon)) {
            const prevCam = this.previousCamera;
            this.selectedVehicleId = null;
            this.followVehicleId = null;
            this.cameraMode = 'free';
            this.cameraInitialized = false;
            this.previousCamera = null;
            if (this.map && prevCam) {
              this.safeSetFov(prevCam.fov);
            }
            this.selectionRing.visible = false;
            this.activeRoute = null;
            this.smoothedRouteLocal = [];
            this.corridorTrack.clear();
            this.syncFollowEnvironment();
            this.syncRouteOverlayGeoJson();
            this.options.onCameraModeChange?.('free', 'manual');
            this.options.onVehicleDeselected?.();
          }
        }
        this.markersDirty = true;
        this.syncMarkerGeoJson();
        this.emitStreamStatus(Boolean(this.ws && this.ws.readyState === WebSocket.OPEN));
      }
    }

    if (shouldAnimate) {
      this.map?.flyTo({
        center: [lon, lat],
        zoom,
        pitch,
        bearing: 0,
        duration: 900,
        essential: true,
      });
    } else {
      this.map?.jumpTo({
        center: [lon, lat],
        zoom,
        pitch,
        bearing: 0,
      });
    }
  }

  setShowMarkers(visible: boolean): void {
    this.showMarkers = visible;
    if (!this.map || !this.styleReady) return;
    const vis = visible ? 'visible' : 'none';
    for (const layerId of [LAYER_DOTS_ID, LAYER_COMPACT_ID, LAYER_FULL_ID]) {
      if (this.map.getLayer(layerId)) {
        this.map.setLayoutProperty(layerId, 'visibility', vis);
      }
    }
    this.map.triggerRepaint();
  }

  selectVehicle(vehicleId: string | null, flyTo = false): void {
    if (!vehicleId) {
      const prevCam = this.previousCamera;
      this.followVehicleId = null;
      this.cameraMode = 'free';
      this.cameraInitialized = false;
      this.previousCamera = null;
      if (this.map && prevCam) {
        this.safeSetFov(prevCam.fov);
      }
      this.selectedVehicleId = null;
      this.selectionRing.visible = false;
      this.activeRoute = null;
      this.smoothedRouteLocal = [];
      this.corridorTrack.clear();
      this.syncFollowEnvironment();
      this.syncRouteOverlayGeoJson();
      this.markersDirty = true;
      this.syncMarkerGeoJson();
      this.options.onCameraModeChange?.('free', 'manual');
      this.options.onVehicleDeselected?.();
      this.map?.triggerRepaint();
      return;
    }

    const target = this.vehicles.get(vehicleId);
    if (!target) return;

    const changedVehicle = this.selectedVehicleId !== vehicleId;
    this.selectedVehicleId = vehicleId;
    if (changedVehicle) {
      this.activeRoute = null;
      this.smoothedRouteLocal = [];
      this.corridorTrack.clear();
      this.syncFollowEnvironment();
      this.syncRouteOverlayGeoJson();
      if (this.followVehicleId) {
        this.followVehicleId = vehicleId;
        this.cameraInitialized = false;
      }
    }

    this.markersDirty = true;
    this.syncMarkerGeoJson();
    this.options.onVehicleSelected?.(target.data);

    if (flyTo && this.map) {
      this.map.flyTo({
        center: [target.currentLon, target.currentLat],
        zoom: Math.max(this.map.getZoom(), 15.0),
        pitch: Math.max(this.map.getPitch(), 48),
        duration: 750,
      });
    }
    this.map?.triggerRepaint();
  }

  setFollowSatelliteUnderlay(enabled: boolean): void {
    if (this.followSatelliteUnderlay === enabled) return;
    this.followSatelliteUnderlay = enabled;
    this.syncFollowEnvironment();
    this.map?.triggerRepaint();
  }

  getFollowSatelliteUnderlay(): boolean {
    return this.followSatelliteUnderlay;
  }

  setCity3DTilesEnabled(enabled: boolean): void {
    this.city3DTilesEnabled = enabled;
    if (this.map) {
      const c = this.map.getCenter();
      this.city3DTiles.evaluateCamera(
        c.lat,
        c.lng,
        this.map.getZoom(),
        enabled ? this.quality : 'balanced',
        this.originMerc,
        this.originScale,
      );
    }
    this.applyBuildingRealism();
    this.map?.triggerRepaint();
  }

  private updateHorizonVeil(): void {
    if (!this.horizonVeilEl) return;
    const inFollow = this.cameraMode !== 'free';
    // Allow high tilt/close zoom ONLY inside controlled POV/Follow; restore safe ceilings in free mode
    // so users can never tilt or scroll underneath Google Photorealistic 3D Tiles street meshes.
    if (this.map) {
      const targetMaxPitch = this.cameraMode === 'pov' ? 85 : inFollow ? 72 : FREE_NAV_MAX_PITCH;
      const targetMaxZoom = this.cameraMode === 'pov' ? 21 : inFollow ? 20 : FREE_NAV_MAX_ZOOM;
      this.map.setMaxPitch(targetMaxPitch);
      this.map.setMaxZoom(targetMaxZoom);
    }
    const fxEnabled = inFollow && this.quality !== 'battery_saver';
    if (!fxEnabled || !this.map) {
      this.horizonVeilEl.style.opacity = '0';
      return;
    }
    const effectiveSatellite = this.isGoogleSatelliteMode();
    const preset = getAtmospherePreset(effectiveSatellite ? 'google-satellite' : this.mapStyleId);
    const ratio = computeHorizonScreenRatio(
      this.map.getPitch(),
      this.safeGetFov(),
    );
    // Keep haze strictly confined to the upper sky-horizon line so vehicles/roads never wash out
    const pct = Math.min(28, Math.round(ratio * 100));
    const topPct = Math.max(0, pct - 5);
    const midPct = Math.min(34, pct + 2);
    const bottomPct = Math.min(42, pct + 10);

    this.horizonVeilEl.style.background = `linear-gradient(to bottom, transparent ${topPct}%, ${preset.horizonColor}61 ${midPct}%, transparent ${bottomPct}%)`;
    this.horizonVeilEl.style.opacity = '1';
  }

  private rebuildCorridorTrack(): void {
    const route = this.activeRoute;
    if (!route || !route.available || route.geometry.length < 2) {
      this.smoothedRouteLocal = [];
      this.corridorTrack.clear();
      return;
    }

    const rawLocal: LocalPoint[] = [];
    for (const [lon, lat] of route.geometry) {
      const merc = maplibregl.MercatorCoordinate.fromLngLat([lon, lat], 0);
      rawLocal.push({
        x: (merc.x - this.originMerc.x) / this.originScale,
        z: (merc.y - this.originMerc.y) / this.originScale,
      });
    }

    this.smoothedRouteLocal = smoothCorridorPolyline(rawLocal, 12);
    const selectedState = this.selectedVehicleId
      ? this.vehicles.get(this.selectedVehicleId)
      : undefined;
    const effectiveMode: TransportMode = selectedState?.data.mode ?? 'tram';
    const effectiveColor = selectedState
      ? resolveLivery(selectedState.data.asset.liveryId, selectedState.data.mode).primary
      : route.color;

    this.corridorTrack.updateRoute(
      this.smoothedRouteLocal,
      effectiveMode,
      effectiveColor,
      isDarkChromeStyle(this.mapStyleId),
    );
  }

  private syncTilesCamera(): void {
    if (!this.map) return;
    const canvas = this.map.getCanvas();
    const width = Math.max(1, canvas.clientWidth || canvas.width);
    const height = Math.max(1, canvas.clientHeight || canvas.height);
    const fovDeg = this.safeGetFov();
    const fovRad = (fovDeg * Math.PI) / 180;
    const pitchRad = (this.map.getPitch() * Math.PI) / 180;
    const bearingRad = (this.map.getBearing() * Math.PI) / 180;
    const zoom = this.map.getZoom();
    const center = this.map.getCenter();

    const merc = maplibregl.MercatorCoordinate.fromLngLat([center.lng, center.lat], 0);
    const tx = (merc.x - this.originMerc.x) / this.originScale;
    const tz = (merc.y - this.originMerc.y) / this.originScale;

    const cameraToCenterPx = (0.5 / Math.tan(fovRad / 2)) * height;
    const metersPerPx = (1 / (512 * Math.pow(2, zoom))) / this.originScale;
    const distMeters = Math.max(10, cameraToCenterPx * metersPerPx);

    const dx = -Math.sin(bearingRad) * Math.sin(pitchRad) * distMeters;
    const dz = Math.cos(bearingRad) * Math.sin(pitchRad) * distMeters;
    const dy = Math.max(2, Math.cos(pitchRad) * distMeters);

    this.tilesCamera.fov = fovDeg;
    this.tilesCamera.aspect = width / height;
    // Scale near/far dynamically so planetary/globe views (zoom 2.5..10.5) cover the entire
    // 12,742 km Earth sphere without clipping while preserving 24-bit depth precision.
    const isGlobeZoom = zoom < GLOBE_CAMERA_MAX_ZOOM;
    this.tilesCamera.near = isGlobeZoom
      ? Math.max(100, distMeters * 0.01)
      : Math.max(1, distMeters * 0.001);
    this.tilesCamera.far = isGlobeZoom
      ? Math.max(35_000_000, distMeters * 40)
      : Math.max(500_000, distMeters * 40);

    // At planetary zoom (zoom < 7.5), smoothly blend the camera lookAt target from the city
    // surface `(tx, 0, tz)` toward the Earth sphere center `(0, -EARTH_RADIUS_METERS, 0)` so
    // the full globe sits dead-center in the viewport instead of pushed to the bottom half.
    const rawBlend = Math.max(0, Math.min(1, (7.5 - zoom) / 4.0));
    const globeBlend = rawBlend * rawBlend * (3 - 2 * rawBlend); // smoothstep

    if (globeBlend > 0.001) {
      const surfaceCamX = tx + dx;
      const surfaceCamY = dy;
      const surfaceCamZ = tz + dz;

      // Full-globe orbit distance: guarantees the entire Earth disc fits cleanly inside the frame
      const halfFovRad = fovRad * 0.5;
      const minFitDist = (EARTH_RADIUS_METERS / Math.sin(halfFovRad)) * 1.18;
      const orbitDist = Math.max(minFitDist, EARTH_RADIUS_METERS + distMeters * 0.85);
      // Damp pitch toward a gentle planetary viewing angle so Earth stays centered and majestic
      const globePitch = Math.min(pitchRad, 0.35);
      const gx = -Math.sin(bearingRad) * Math.sin(globePitch) * orbitDist;
      const gz = Math.cos(bearingRad) * Math.sin(globePitch) * orbitDist;
      const gy = -EARTH_RADIUS_METERS + Math.cos(globePitch) * orbitDist;

      this.tilesCamera.position.set(
        surfaceCamX + (gx - surfaceCamX) * globeBlend,
        surfaceCamY + (gy - surfaceCamY) * globeBlend,
        surfaceCamZ + (gz - surfaceCamZ) * globeBlend,
      );
      this.tilesCamera.up.set(0, 1, 0);
      this.tilesCamera.lookAt(
        tx * (1 - globeBlend),
        -EARTH_RADIUS_METERS * globeBlend,
        tz * (1 - globeBlend),
      );
    } else {
      this.tilesCamera.position.set(tx + dx, dy, tz + dz);
      this.tilesCamera.up.set(0, 1, 0);
      this.tilesCamera.lookAt(tx, 0, tz);
    }

    this.tilesCamera.updateProjectionMatrix();
    this.tilesCamera.updateMatrixWorld(true);
  }

  private syncBasemapProvider(): void {
    const effectiveStyle: MapStyleId = this.isGoogleSatelliteMode()
      ? 'google-satellite'
      : this.mapStyleId;
    const provider = resolveBasemapProvider(effectiveStyle);
    const styleOpt = getMapStyleOption(effectiveStyle);

    if (provider === 'google-3d-tiles') {
      // Strictly Google Photorealistic 3D Tiles across ALL zoom levels and quality tiers
      if (this.google3DTiles.hasApiKey()) {
        this.google3DTiles.ensureActive(this.originLngLat[1], this.originLngLat[0]);
        this.options.onBasemapStatusChange?.({
          mode: effectiveStyle,
          provider,
          attribution: styleOpt.attribution,
          error: null,
        });
      } else {
        const err =
          'Google 3D Tiles API key (NEXT_PUBLIC_GOOGLE_3D_TILES_API_KEY) is not configured.';
        this.options.onActive3DTilesStatusChange?.({
          status: 'fallback',
          tileset: null,
          error: err,
        });
        this.options.onBasemapStatusChange?.({
          mode: effectiveStyle,
          provider,
          attribution: styleOpt.attribution,
          error: err,
        });
      }
      return;
    }

    // Non-Google-3D modes: cleanly unload & dispose Google 3D Tiles & starfield GPU resources
    if (this.google3DTiles.getStatus() !== 'idle' || this.google3DTiles.isActive()) {
      this.elevationCache.clear();
      this.google3DTiles.dispose();
      this.starfield.dispose();
    }

    if (provider === 'osm') {
      this.options.onBasemapStatusChange?.({
        mode: effectiveStyle,
        provider,
        attribution: styleOpt.attribution,
        error: null,
      });
      return;
    }

    if (provider === 'mapbox') {
      const hasToken = Boolean(this.options.mapboxAccessToken?.trim());
      if (!hasToken) {
        this.options.onBasemapStatusChange?.({
          mode: effectiveStyle,
          provider,
          attribution: styleOpt.attribution,
          error: 'Mapbox access token (NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN) is not configured.',
        });
        return;
      }
      this.options.onBasemapStatusChange?.({
        mode: effectiveStyle,
        provider,
        attribution: styleOpt.attribution,
        error: null,
      });
    } else {
      this.options.onBasemapStatusChange?.({
        mode: effectiveStyle,
        provider,
        attribution: styleOpt.attribution,
        error: null,
      });
    }

    if (this.map) {
      const c = this.map.getCenter();
      this.city3DTiles.evaluateCamera(
        c.lat,
        c.lng,
        this.map.getZoom(),
        this.city3DTilesEnabled ? this.quality : 'balanced',
        this.originMerc,
        this.originScale,
      );
    }
  }

  private applyBuildingRealism(): void {
    if (!this.map || !this.styleReady) return;
    // Never inject custom fill-extrusion overrides on native Mapbox Standard modes
    if (this.activeMapEngine === 'mapbox') return;
    const activeStyle: MapStyleId = this.isGoogleSatelliteMode()
      ? 'google-satellite'
      : this.mapStyleId;
    const isGoogleTilesMode = resolveBasemapProvider(activeStyle) === 'google-3d-tiles';
    const is2DOverlayMode = activeStyle === 'mapbox-2d-overlay';
    const beforeLayerId = this.map.getLayer(LAYER_ROUTE_CASING_ID)
      ? LAYER_ROUTE_CASING_ID
      : this.map.getLayer(LAYER_3D_ID)
        ? LAYER_3D_ID
        : undefined;

    this.buildingRealism.apply(this.map, {
      styleReady: this.styleReady,
      styleId: activeStyle,
      quality: this.quality,
      zoom: this.map.getZoom(),
      facadeDetail: this.options.buildingFacadeDetail ?? true,
      activeCutoutBbox: this.city3DTiles.getActiveCutoutBbox(),
      hideAll: isGoogleTilesMode || is2DOverlayMode,
      beforeLayerId,
    });
  }

  private startTrackingLoop(): void {
    if (this.trackingRafId !== null || typeof requestAnimationFrame === 'undefined') return;
    this.lastTrackingMs = performance.now();
    const tick = () => {
      this.trackingRafId = null;
      if (this.disposed || this.paused || !this.followVehicleId || this.cameraMode === 'free') {
        return;
      }
      const now = performance.now();
      const dt = Math.min(0.1, Math.max(0.008, (now - this.lastTrackingMs) / 1000));
      this.lastTrackingMs = now;
      this.updateTrackingCamera(dt);
      this.updateHorizonVeil();
      this.map?.triggerRepaint();
      if (!this.disposed && !this.paused && this.followVehicleId) {
        this.trackingRafId = requestAnimationFrame(tick);
      }
    };
    this.trackingRafId = requestAnimationFrame(tick);
  }

  private stopTrackingLoop(): void {
    if (this.trackingRafId !== null && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(this.trackingRafId);
    }
    this.trackingRafId = null;
  }

  /**
   * Apply Follow/POV corridor styling, non-transit POI decluttering, 3D dual-rail track,
   * optional satellite underlay, sky/fog, and balanced lighting.
   * Restores 100% of overview state cleanly on exit or in `'battery_saver'`.
   */
  private syncFollowEnvironment(): void {
    const inFollow = this.cameraMode !== 'free';
    // Allow high tilt/close zoom ONLY inside controlled POV/Follow; restore safe ceilings in free mode
    // so users can never tilt or scroll underneath Google Photorealistic 3D Tiles street meshes.
    if (this.map) {
      const targetMaxPitch = this.cameraMode === 'pov' ? 85 : inFollow ? 72 : FREE_NAV_MAX_PITCH;
      const targetMaxZoom = this.cameraMode === 'pov' ? 21 : inFollow ? 20 : FREE_NAV_MAX_ZOOM;
      this.map.setMaxPitch(targetMaxPitch);
      this.map.setMaxZoom(targetMaxZoom);
    }
    const fxEnabled = inFollow && this.quality !== 'battery_saver';
    const effectiveSatellite = this.isGoogleSatelliteMode();
    const isDarkStyle = isDarkChromeStyle(this.mapStyleId);
    const isNativeMapbox = this.activeMapEngine === 'mapbox';
    const asphaltActive = fxEnabled && !effectiveSatellite && !isNativeMapbox;

    if (inFollow && this.followVehicleId && !this.paused) {
      this.startTrackingLoop();
    } else {
      this.stopTrackingLoop();
    }

    if (!fxEnabled) {
      this.heroModels.release();
    }

    // 1. Restore asphalt paint overrides BEFORE toggling satellite or exiting Follow
    if (!asphaltActive && !isNativeMapbox) {
      this.streetCorridor.setAsphaltPalette(this.map, false, isDarkStyle, this.styleReady);
    }

    // 2. Apply strict mutually exclusive basemap routing + satellite layer hiding + globe projection
    this.syncBasemapProvider();
    this.applySatelliteVisibility(effectiveSatellite);
    this.syncGlobeProjection();
    this.syncGlobeDragLock();

    // 3. Apply non-transit POI decluttering (only on MapLibre styles; never override Mapbox Standard)
    if (!isNativeMapbox) {
      const declutterActive = inFollow || this.city3DTiles.getActiveTileset() !== null;
      this.streetCorridor.setDeclutter(this.map, declutterActive, this.styleReady);

      // 4. Apply dark asphalt + lane markings when in non-satellite Follow/POV
      if (asphaltActive) {
        this.streetCorridor.setAsphaltPalette(this.map, true, isDarkStyle, this.styleReady);
      }

      // 5. Re-apply global tiered 3D building realism (safe height fallbacks, lighting)
      this.applyBuildingRealism();
    } else {
      this.applyMapboxStandardConfig(false);
    }

    // 6. Toggle 3D dual-rail track vs 2D route line
    const show3DTrack = fxEnabled && this.corridorTrack.hasTrack();
    this.corridorTrack.setVisible(show3DTrack);
    if (this.map && this.styleReady) {
      const lineVis = show3DTrack ? 'none' : 'visible';
      for (const layerId of [LAYER_ROUTE_CASING_ID, LAYER_ROUTE_LINE_ID]) {
        if (this.map.getLayer(layerId)) {
          this.map.setLayoutProperty(layerId, 'visibility', lineVis);
        }
      }
      if (this.map.getLayer(LAYER_ROUTE_STOP_LABELS_ID)) {
        const darkLabels = asphaltActive || this.theme === 'dark';
        this.map.setPaintProperty(
          LAYER_ROUTE_STOP_LABELS_ID,
          'text-color',
          darkLabels ? '#F8FAFC' : '#141413',
        );
        this.map.setPaintProperty(
          LAYER_ROUTE_STOP_LABELS_ID,
          'text-halo-color',
          darkLabels ? '#1D222A' : '#FFFFFF',
        );
      }
    }

    // 7. Apply sky, FogExp2, horizon veil, and street-level lighting (skip sky override on Mapbox Standard)
    const fogScale = this.quality === 'high' ? 1.0 : 0.78;
    const atmoStyle: MapStyleId = effectiveSatellite ? 'google-satellite' : this.mapStyleId;
    if (!isNativeMapbox) {
      applyFollowAtmosphere(this.map, this.scene, atmoStyle, fxEnabled, fogScale, this.styleReady);
    }
    this.updateHorizonVeil();

    if (fxEnabled) {
      const preset = getAtmospherePreset(atmoStyle);
      this.hemiLight.color.setHex(preset.hemiSky);
      this.hemiLight.groundColor.setHex(preset.hemiGround);
      this.hemiLight.intensity = preset.hemiIntensity;
      this.keyLight.color.setHex(preset.keyColor);
      this.keyLight.intensity = preset.keyIntensity;
      this.fillLight.color.setHex(preset.fillColor);
      this.fillLight.intensity = preset.fillIntensity;
      this.modelFactory.setShadowOpacity(preset.shadowOpacity);
      this.consistInstancer.setShadowOpacity(preset.shadowOpacity);
    } else {
      const profile = QUALITY_PROFILES[this.quality];
      const isSat = effectiveSatellite;
      this.hemiLight.color.setHex(0xf8fbff);
      this.hemiLight.groundColor.setHex(0x3b4252);
      this.hemiLight.intensity = isSat ? 0.78 : 0.72;
      this.keyLight.color.setHex(0xfffaf0);
      this.keyLight.intensity = isSat ? 1.05 : 0.98;
      this.fillLight.color.setHex(0xdbeafe);
      this.fillLight.intensity = isSat ? 0.36 : 0.34;
      const shOp = isSat ? profile.shadowSatellite : profile.shadowVector;
      this.modelFactory.setShadowOpacity(shOp);
      this.consistInstancer.setShadowOpacity(shOp);
    }
  }

  private updateTrackingCamera(dtSeconds: number): void {
    if (!this.map || !this.followVehicleId || this.cameraMode === 'free') return;
    const target = this.vehicles.get(this.followVehicleId);
    if (!target) {
      const expiredId = this.followVehicleId;
      const prevCam = this.previousCamera;
      this.followVehicleId = null;
      this.cameraMode = 'free';
      this.cameraInitialized = false;
      this.previousCamera = null;
      if (prevCam) this.safeSetFov(prevCam.fov);
      this.syncFollowEnvironment();
      this.options.onFollowReleased?.(expiredId, 'vehicle_removed');
      this.options.onCameraModeChange?.('free', 'vehicle_removed');
      return;
    }
    if (target.data.status === 'offline') {
      const expiredId = this.followVehicleId;
      const prevCam = this.previousCamera;
      this.followVehicleId = null;
      this.cameraMode = 'free';
      this.cameraInitialized = false;
      this.previousCamera = null;
      if (prevCam) this.safeSetFov(prevCam.fov);
      this.syncFollowEnvironment();
      this.options.onFollowReleased?.(expiredId, 'vehicle_expired');
      this.options.onCameraModeChange?.('free', 'vehicle_expired');
      return;
    }
    if (!this.activeModes.has(target.data.mode)) return;

    const consistProfile = resolveVehiclePhysicalProfile(
      target.data,
      this.options.routeConsistOverrides,
    );
    const activeProfile =
      this.quality === 'battery_saver'
        ? resolveBatterySaverProfile(consistProfile)
        : consistProfile;
    const chase = computeChaseCameraParams(
      this.cameraMode,
      target.data.position.speedMs,
      activeProfile.lengthMeters,
      target.data.mode,
      activeProfile.cabOffsetMeters,
    );
    let desiredBearing = target.currentBearing;
    if (this.smoothedRouteLocal.length >= 2) {
      const merc = maplibregl.MercatorCoordinate.fromLngLat(
        [target.currentLon, target.currentLat],
        0,
      );
      const vx = (merc.x - this.originMerc.x) / this.originScale;
      const vz = (merc.y - this.originMerc.y) / this.originScale;
      const aheadBearing = sampleRouteAheadBearing(
        this.smoothedRouteLocal,
        vx,
        vz,
        target.currentBearing,
        chase.lookAheadMeters * 0.85,
      );
      if (aheadBearing !== null) {
        const diff = shortestAngleDelta(target.currentBearing, aheadBearing);
        desiredBearing = ((target.currentBearing + diff * 0.55) % 360 + 360) % 360;
      }
    }

    const clampedDt = Math.max(0.008, Math.min(0.1, dtSeconds));
    const posAlpha = 1 - Math.exp(-7.5 * clampedDt);
    const rotAlpha = 1 - Math.exp(-(this.cameraMode === 'pov' ? 2.6 : 3.2) * clampedDt);
    const zoomAlpha = 1 - Math.exp(-2.6 * clampedDt);

    if (!this.cameraInitialized) {
      this.smoothedCamLat = target.currentLat;
      this.smoothedCamLon = target.currentLon;
      this.smoothedCamBearing = desiredBearing;
      this.smoothedCamZoom = this.map.getZoom();
      this.cameraInitialized = true;
    } else {
      this.smoothedCamLat += (target.currentLat - this.smoothedCamLat) * posAlpha;
      this.smoothedCamLon += (target.currentLon - this.smoothedCamLon) * posAlpha;
      const delta = shortestAngleDelta(this.smoothedCamBearing, desiredBearing);
      this.smoothedCamBearing =
        ((this.smoothedCamBearing + delta * rotAlpha) % 360 + 360) % 360;
    }

    this.smoothedCamZoom += (chase.targetZoom - this.smoothedCamZoom) * zoomAlpha;
    const useBearing =
      this.cameraMode === 'pov' || this.headingLock
        ? this.smoothedCamBearing
        : this.map.getBearing();
    const focal = destinationPoint(
      this.smoothedCamLat,
      this.smoothedCamLon,
      useBearing,
      chase.lookAheadMeters,
    );

    this.map.jumpTo({
      center: [focal.lon, focal.lat],
      bearing: useBearing,
      pitch: chase.targetPitch,
      zoom: this.smoothedCamZoom,
    });
  }

  private syncRouteOverlayGeoJson(): void {
    if (!this.map || !this.styleReady) return;
    const lineSrc = this.map.getSource(ROUTE_LINE_SOURCE_ID) as GeoJSONSource | undefined;
    const stopSrc = this.map.getSource(ROUTE_STOPS_SOURCE_ID) as GeoJSONSource | undefined;
    if (!lineSrc || !stopSrc) return;

    const route = this.activeRoute;
    if (!route || !route.available || route.geometry.length < 2) {
      lineSrc.setData({ type: 'FeatureCollection', features: [] });
      stopSrc.setData({ type: 'FeatureCollection', features: [] });
      return;
    }

    // Always match the route line & stop color to the selected vehicle's actual livery color
    const selectedState = this.selectedVehicleId
      ? this.vehicles.get(this.selectedVehicleId)
      : undefined;
    const effectiveColor = selectedState
      ? resolveLivery(selectedState.data.asset.liveryId, selectedState.data.mode).primary
      : route.color;

    const coords =
      route.geometry.length >= 3 ? smoothGeoPolyline(route.geometry, 10) : route.geometry;

    lineSrc.setData({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          geometry: { type: 'LineString', coordinates: coords },
          properties: {
            color: effectiveColor,
            dashed: route.geometrySource === 'stop_sequence',
          },
        },
      ],
    });

    stopSrc.setData({
      type: 'FeatureCollection',
      features: route.stops.map((s) => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [s.lon, s.lat] },
        properties: {
          id: s.id,
          name: s.name,
          status: s.status,
          color: effectiveColor,
        },
      })),
    });
  }

  private registerJourneyMapPinImage(imageId: string, fillHex: string): void {
    if (!this.map || this.map.hasImage(imageId)) return;
    const dpr = 2;
    const w = 36;
    const h = 46;
    const canvas = document.createElement('canvas');
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);

    // Subtle ground shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.beginPath();
    ctx.ellipse(w / 2, h - 4, 8, 3, 0, 0, Math.PI * 2);
    ctx.fill();

    // Teardrop map pin body
    ctx.beginPath();
    ctx.moveTo(w / 2, h - 4);
    ctx.bezierCurveTo(w / 2 - 4, h - 14, 5, 22, 5, 16);
    ctx.arc(w / 2, 16, 13, Math.PI, 0, false);
    ctx.bezierCurveTo(w - 5, 22, w / 2 + 4, h - 14, w / 2, h - 4);
    ctx.closePath();

    ctx.fillStyle = fillHex;
    ctx.fill();
    ctx.lineWidth = 2.6;
    ctx.strokeStyle = '#FFFFFF';
    ctx.stroke();

    // Inner white dot
    ctx.beginPath();
    ctx.arc(w / 2, 16, 4.8, 0, Math.PI * 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();

    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    this.map.addImage(imageId, {
      width: canvas.width,
      height: canvas.height,
      data: imgData.data,
    }, { pixelRatio: dpr });
  }

  private registerJourneyBadgeImage(imageId: string, label: string, color: string, isWalk: boolean): void {
    if (!this.map || !this.styleReady) return;
    if (this.registeredImages.has(imageId) && this.map.hasImage(imageId)) return;
    if (typeof document === 'undefined') return;

    const scale = 2;
    const fontSize = isWalk ? 11 : 12.5;
    const padX = isWalk ? 9 : 11;
    const height = isWalk ? 22 : 26;

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.font = `700 ${fontSize * scale}px system-ui, -apple-system, sans-serif`;
    const textW = Math.ceil(ctx.measureText(label).width);
    const w = textW + padX * 2 * scale;
    const h = height * scale;
    canvas.width = w;
    canvas.height = h;

    ctx.font = `700 ${fontSize * scale}px system-ui, -apple-system, sans-serif`;
    const r = h / 2;
    ctx.beginPath();
    ctx.roundRect(1.5 * scale, 1.5 * scale, w - 3 * scale, h - 3 * scale, r);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.lineWidth = 2 * scale;
    ctx.strokeStyle = '#FFFFFF';
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, w / 2, h / 2 + 0.5 * scale);

    try {
      const imgData = ctx.getImageData(0, 0, w, h);
      if (!this.map.hasImage(imageId)) {
        this.map.addImage(imageId, imgData, { pixelRatio: scale });
      }
      this.registeredImages.add(imageId);
    } catch {
      // Ignore during style transition
    }
  }

  private applyRouteModeLayerVisibility(): void {
    if (!this.map || !this.styleReady) return;
    const hideVehicles = this.routeModeActive;
    const markerVis = !hideVehicles && this.showMarkers ? 'visible' : 'none';
    const rotatedVis =
      !hideVehicles && (this.vehicleRenderMode === 'icon2d' || this.vehicleRenderMode === 'illustration2d')
        ? 'visible'
        : 'none';
    const selectedVis = hideVehicles ? 'none' : 'visible';
    const heatmapVis =
      !hideVehicles && this.mapStyleId === 'mapbox-2d-overlay' ? 'visible' : 'none';

    for (const id of [LAYER_DOTS_ID, LAYER_COMPACT_ID, LAYER_FULL_ID]) {
      if (this.map.getLayer(id)) this.map.setLayoutProperty(id, 'visibility', markerVis);
    }
    if (this.map.getLayer(LAYER_ROTATED_VEHICLES_ID)) {
      this.map.setLayoutProperty(LAYER_ROTATED_VEHICLES_ID, 'visibility', rotatedVis);
    }
    if (this.map.getLayer(LAYER_SELECTED_ID)) {
      this.map.setLayoutProperty(LAYER_SELECTED_ID, 'visibility', selectedVis);
    }
    if (this.map.getLayer(LAYER_TRANSIT_HEATMAP_ID)) {
      this.map.setLayoutProperty(LAYER_TRANSIT_HEATMAP_ID, 'visibility', heatmapVis);
    }
  }

  private syncJourneyOverlayGeoJson(): void {
    if (!this.map || !this.styleReady) return;
    const lineSrc = this.map.getSource(JOURNEY_SOURCE_ID) as GeoJSONSource | undefined;
    const stopSrc = this.map.getSource(JOURNEY_STOPS_SOURCE_ID) as GeoJSONSource | undefined;
    const labelSrc = this.map.getSource(JOURNEY_LABELS_SOURCE_ID) as GeoJSONSource | undefined;
    if (!lineSrc || !stopSrc) return;

    const legs = this.activeJourneyLegs;
    if (!legs || legs.length === 0) {
      lineSrc.setData({ type: 'FeatureCollection', features: [] });
      labelSrc?.setData({ type: 'FeatureCollection', features: [] });
      const pinFeatures: Array<{
        type: 'Feature';
        geometry: { type: 'Point'; coordinates: [number, number] };
        properties: { kind: string; name: string };
      }> = [];
      if (this.journeyPickPins.origin) {
        pinFeatures.push({
          type: 'Feature',
          geometry: {
            type: 'Point',
            coordinates: [this.journeyPickPins.origin.lon, this.journeyPickPins.origin.lat],
          },
          properties: { kind: 'origin', name: 'Origin' },
        });
      }
      if (this.journeyPickPins.destination) {
        pinFeatures.push({
          type: 'Feature',
          geometry: {
            type: 'Point',
            coordinates: [
              this.journeyPickPins.destination.lon,
              this.journeyPickPins.destination.lat,
            ],
          },
          properties: { kind: 'destination', name: 'Destination' },
        });
      }
      stopSrc.setData({ type: 'FeatureCollection', features: pinFeatures });
      return;
    }

    const lineFeatures = legs
      .filter((l) => l.geometry.length >= 2)
      .map((l) => ({
        type: 'Feature' as const,
        geometry: { type: 'LineString' as const, coordinates: l.geometry },
        properties: {
          mode: l.mode,
          routeLabel: l.routeLabel ?? '',
          color: l.color,
          dashed: l.mode === 'walk',
        },
      }));

    const stopFeatures: Array<{
      type: 'Feature';
      geometry: { type: 'Point'; coordinates: [number, number] };
      properties: { kind: string; name: string };
    }> = [];
    const labelFeatures: Array<{
      type: 'Feature';
      geometry: { type: 'Point'; coordinates: [number, number] };
      properties: { imageId: string; label: string };
    }> = [];

    const firstLeg = legs[0];
    const lastLeg = legs[legs.length - 1];
    if (firstLeg?.geometry[0]) {
      stopFeatures.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: firstLeg.geometry[0] },
        properties: { kind: 'origin', name: firstLeg.fromName ?? 'Start' },
      });
    }
    for (let i = 0; i < legs.length - 1; i++) {
      const pts = legs[i]!.geometry;
      const transferPt = pts[pts.length - 1];
      if (transferPt) {
        stopFeatures.push({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: transferPt },
          properties: { kind: 'transfer', name: legs[i]!.toName ?? 'Transfer' },
        });
      }
    }
    if (lastLeg && lastLeg.geometry.length > 0) {
      stopFeatures.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: lastLeg.geometry[lastLeg.geometry.length - 1]! },
        properties: { kind: 'destination', name: lastLeg.toName ?? 'Destination' },
      });
    }

    // Inline pill badges centered along each leg polyline (transit route names + walk durations)
    for (const leg of legs) {
      if (leg.geometry.length < 2) continue;
      const isWalk = leg.mode === 'walk';
      const label = isWalk
        ? leg.durationMin
          ? `Walk · ${leg.durationMin}m`
          : 'Walk'
        : leg.routeLabel ?? leg.mode.toUpperCase();
      // Skip tiny walk badges to avoid crowding origin/destination pins
      if (isWalk && leg.durationMin !== undefined && leg.durationMin < 2) continue;
      const midPt = leg.geometry[Math.floor(leg.geometry.length / 2)]!;
      const imageId = `interscope-jleg:${leg.mode}:${label}:${leg.color}`;
      this.registerJourneyBadgeImage(imageId, label, leg.color, isWalk);
      labelFeatures.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: midPt },
        properties: { imageId, label },
      });
    }

    lineSrc.setData({ type: 'FeatureCollection', features: lineFeatures });
    stopSrc.setData({ type: 'FeatureCollection', features: stopFeatures });
    labelSrc?.setData({ type: 'FeatureCollection', features: labelFeatures });
  }

  /**
   * Highlight (or clear) the currently selected station/stop with a glowing blue ring on the map
   * and continuously track its screen coordinates for anchored StationInspectorSheet placement.
   */
  setSelectedStopPin(stop: { lat: number; lon: number } | null): void {
    this.selectedStopCoord = stop ? { lat: stop.lat, lon: stop.lon } : null;
    if (!this.map || !this.styleReady) return;
    const srcId = 'interscope-selected-stop-source';
    const ringLayerId = 'interscope-selected-stop-ring';
    const dotLayerId = 'interscope-selected-stop-dot';

    if (!this.map.getSource(srcId)) {
      this.map.addSource(srcId, {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
    }
    if (!this.map.getLayer(ringLayerId)) {
      this.map.addLayer({
        id: ringLayerId,
        type: 'circle',
        source: srcId,
        paint: {
          'circle-radius': 17,
          'circle-color': 'rgba(59, 130, 246, 0.22)',
          'circle-stroke-width': 3,
          'circle-stroke-color': '#3B82F6',
          ...(this.activeMapEngine === 'mapbox' ? { 'circle-emissive-strength': 1 } : {}),
        } as never,
      });
    }
    if (!this.map.getLayer(dotLayerId)) {
      this.map.addLayer({
        id: dotLayerId,
        type: 'circle',
        source: srcId,
        paint: {
          'circle-radius': 5,
          'circle-color': '#FFFFFF',
          'circle-stroke-width': 2.5,
          'circle-stroke-color': '#2563EB',
          ...(this.activeMapEngine === 'mapbox' ? { 'circle-emissive-strength': 1 } : {}),
        } as never,
      });
    }

    const src = this.map.getSource(srcId) as GeoJSONSource | undefined;
    if (src) {
      src.setData({
        type: 'FeatureCollection',
        features: this.selectedStopCoord
          ? [
              {
                type: 'Feature',
                geometry: {
                  type: 'Point',
                  coordinates: [this.selectedStopCoord.lon, this.selectedStopCoord.lat],
                },
                properties: {},
              },
            ]
          : [],
      });
    }
    this.map.triggerRepaint();
  }

  /**
   * Find the closest live vehicle matching (mode, routeLabel) near a stop,
   * center the camera on it, and select it.
   */
  selectClosestLiveVehicleByRoute(
    routeLabel: string,
    mode: TransportMode,
    nearLat: number,
    nearLon: number,
  ): UnifiedVehicle | null {
    const targetRoute = routeLabel.trim().toLowerCase();
    let best: ReturnType<typeof this.vehicles.get> | null = null;
    let bestDist = Infinity;

    for (const st of this.vehicles.values()) {
      if (st.data.mode !== mode) continue;
      if ((st.data.route ?? '').trim().toLowerCase() !== targetRoute) continue;
      const d = Math.hypot(st.currentLat - nearLat, st.currentLon - nearLon);
      if (d < bestDist) {
        bestDist = d;
        best = st;
      }
    }

    if (!best) return null;
    this.setSelectedStopPin(null);
    this.selectVehicle(best.id, false);
    this.map?.easeTo({
      center: [best.currentLon, best.currentLat],
      zoom: Math.max(this.map.getZoom(), 15.2),
      duration: 650,
    });
    return best.data;
  }

  /**
   * Enable or disable one-shot map picking for Journey Planner Origin/Destination.
   */
  setMapPickMode(handler: ((coord: { lat: number; lon: number }) => void) | null): void {
    this.mapPickHandler = handler;
    if (this.map) {
      this.map.getCanvas().style.cursor = handler ? 'crosshair' : '';
    }
  }

  /**
   * Show standalone origin (blue) / destination (red) teardrop map pins.
   */
  setJourneyPickPins(pins: {
    origin?: { lat: number; lon: number } | null;
    destination?: { lat: number; lon: number } | null;
  }): void {
    this.journeyPickPins = pins;
    if (!this.activeJourneyLegs) {
      this.syncJourneyOverlayGeoJson();
      this.map?.triggerRepaint();
    }
  }

  /**
   * Render or clear an independent A -> B multi-leg Journey Planner overlay.
   * Hides live vehicles/badges WITHOUT disposing InstancedMesh buffers while active,
   * and restores them instantaneously when cleared.
   */
  setJourneyOverlay(legs: JourneyOverlayLeg[] | null, fitBounds = false): void {
    this.activeJourneyLegs = legs && legs.length > 0 ? legs : null;
    this.routeModeActive = Boolean(this.activeJourneyLegs);
    this.applyRouteModeLayerVisibility();
    this.syncJourneyOverlayGeoJson();

    if (fitBounds && this.activeJourneyLegs && this.map) {
      let minLon = Infinity;
      let maxLon = -Infinity;
      let minLat = Infinity;
      let maxLat = -Infinity;
      for (const leg of this.activeJourneyLegs) {
        for (const [lon, lat] of leg.geometry) {
          if (lon < minLon) minLon = lon;
          if (lon > maxLon) maxLon = lon;
          if (lat < minLat) minLat = lat;
          if (lat > maxLat) maxLat = lat;
        }
      }
      if (Number.isFinite(minLon) && Number.isFinite(maxLon)) {
        this.map.fitBounds(
          [
            [minLon, minLat],
            [maxLon, maxLat],
          ],
          {
            padding: { top: 130, bottom: 80, left: 420, right: 420 },
            duration: 750,
            maxZoom: 15.5,
          },
        );
      }
    }
    this.map?.triggerRepaint();
  }

  setRouteOverlay(route: VehicleRouteDetail | null, fitBounds = false): void {
    this.activeRoute = route;
    this.rebuildCorridorTrack();
    this.syncFollowEnvironment();
    this.syncRouteOverlayGeoJson();

    if (fitBounds && route && route.available && route.geometry.length >= 2 && this.map) {
      let minLon = Infinity;
      let maxLon = -Infinity;
      let minLat = Infinity;
      let maxLat = -Infinity;
      for (const [lon, lat] of route.geometry) {
        if (lon < minLon) minLon = lon;
        if (lon > maxLon) maxLon = lon;
        if (lat < minLat) minLat = lat;
        if (lat > maxLat) maxLat = lat;
      }
      this.map.fitBounds(
        [
          [minLon, minLat],
          [maxLon, maxLat],
        ],
        {
          padding: { top: 120, bottom: 90, left: 390, right: 80 },
          duration: 750,
          maxZoom: 15,
        },
      );
    }
    this.map?.triggerRepaint();
  }

  setCameraMode(mode: CameraMode, vehicleId?: string | null): void {
    if (mode === 'free') {
      const prevCam = this.previousCamera;
      const wasTracking = this.cameraMode !== 'free';
      const releasedId = this.followVehicleId;
      this.cameraMode = 'free';
      this.followVehicleId = null;
      this.cameraInitialized = false;
      this.previousCamera = null;
      if (this.map && prevCam) {
        this.safeSetFov(prevCam.fov);
      }
      this.syncFollowEnvironment();
      this.markersDirty = true;
      this.syncMarkerGeoJson();
      if (releasedId && wasTracking) {
        this.options.onFollowReleased?.(releasedId, 'manual');
      }
      this.options.onCameraModeChange?.('free', 'manual');
      if (wasTracking && this.map) {
        if (prevCam) {
          this.map.flyTo({
            center: prevCam.center,
            zoom: prevCam.zoom,
            pitch: prevCam.pitch,
            bearing: prevCam.bearing,
            duration: 680,
          });
        } else if (this.selectedVehicleId) {
          const target = this.vehicles.get(this.selectedVehicleId);
          if (target) {
            this.map.flyTo({
              center: [target.currentLon, target.currentLat],
              zoom: 15.2,
              pitch: 50,
              bearing: 0,
              duration: 650,
            });
          }
        }
      }
      return;
    }

    const targetId = vehicleId ?? this.selectedVehicleId;
    if (!targetId) return;
    const target = this.vehicles.get(targetId);
    if (!target) return;

    // Snapshot overview camera once when entering Follow/Chase/POV from free navigation
    if (this.cameraMode === 'free' && this.map) {
      const c = this.map.getCenter();
      this.previousCamera = {
        center: [c.lng, c.lat],
        zoom: this.map.getZoom(),
        pitch: this.map.getPitch(),
        bearing: this.map.getBearing(),
        fov: this.safeGetFov(),
      };
    }

    this.selectedVehicleId = targetId;
    this.followVehicleId = targetId;
    this.cameraMode = mode;
    this.smoothedCamLat = target.currentLat;
    this.smoothedCamLon = target.currentLon;
    this.smoothedCamBearing = target.currentBearing;
    this.cameraInitialized = true;
    this.rebuildCorridorTrack();
    this.syncFollowEnvironment();
    this.markersDirty = true;
    this.syncMarkerGeoJson();
    this.options.onCameraModeChange?.(mode, 'manual');

    if (!this.map) return;

    const consistProfile = resolveVehiclePhysicalProfile(
      target.data,
      this.options.routeConsistOverrides,
    );
    const activeProfile =
      this.quality === 'battery_saver'
        ? resolveBatterySaverProfile(consistProfile)
        : consistProfile;
    const chase = computeChaseCameraParams(
      mode,
      target.data.position.speedMs,
      activeProfile.lengthMeters,
      target.data.mode,
      activeProfile.cabOffsetMeters,
    );
    this.smoothedCamZoom = chase.targetZoom;
    this.safeSetFov(chase.targetFov);
    const useBearing =
      mode === 'pov' || this.headingLock ? target.currentBearing : this.map.getBearing();
    const focal = destinationPoint(
      target.currentLat,
      target.currentLon,
      useBearing,
      chase.lookAheadMeters,
    );
    this.map.easeTo({
      center: [focal.lon, focal.lat],
      zoom: chase.targetZoom,
      pitch: chase.targetPitch,
      bearing: useBearing,
      duration: 650,
    });
    this.updateHorizonVeil();
  }

  setHeadingLock(locked: boolean): void {
    this.headingLock = locked;
  }

  followVehicle(vehicleId: string | null): void {
    if (!vehicleId) {
      this.setCameraMode('free');
    } else {
      this.setCameraMode('follow3d', vehicleId);
    }
  }

  setRegion(lat: number, lon: number, zoom = 14.0, pitch = 52): void {
    this.map?.flyTo({ center: [lon, lat], zoom, pitch, essential: true });
  }

  zoomIn(): void {
    this.map?.zoomIn({ duration: 250 });
  }

  zoomOut(): void {
    this.map?.zoomOut({ duration: 250 });
  }

  setPitch(pitch: number): void {
    this.map?.easeTo({ pitch, duration: 400 });
  }

  resetView(): void {
    this.followVehicleId = null;
    this.map?.flyTo({
      center: this.originLngLat,
      zoom: this.options.zoom ?? 14.0,
      minZoom: 2.5,
      pitch: this.options.pitch ?? 52,
      bearing: 0,
      duration: 700,
    });
  }

  resetBearing(): void {
    this.map?.easeTo({ bearing: 0, duration: 350 });
  }

  resize(): void {
    this.map?.resize();
  }

  setModeLabels(labels: ModeLabelMap): void {
    this.modeLabels = { ...labels };
    this.markersDirty = true;
    this.syncMarkerGeoJson();
    this.map?.triggerRepaint();
  }

  /**
   * Switch between the 6 mutually exclusive basemap modes (`open-bright`, `open-dark`,
   * `mapbox-3d`, `mapbox-globe`, `mapbox-2d-overlay`, `google-satellite`) while preserving
   * camera position, active city, selected vehicle, live 3D `vehicleMeshes`, and WS stream.
   */
  setMapStyle(styleInput: MapStyleInput): void {
    if (!this.map) return;
    const styleId = normalizeMapStyleId(styleInput);
    if (this.mapStyleId === styleId) return;

    const targetBaseVector: Exclude<MapStyleId, 'google-satellite'> =
      styleId === 'google-satellite' ? 'open-bright' : styleId;
    const token = this.options.mapboxAccessToken?.trim() ?? '';
    const wantsNativeMapbox = usesNativeMapboxEngine(styleId);
    const targetEngine: 'mapbox' | 'maplibre' =
      wantsNativeMapbox && token.length > 0 ? 'mapbox' : 'maplibre';

    this.mapStyleId = styleId;
    this.theme = isDarkChromeStyle(styleId) ? 'dark' : 'light';

    const prevCenter = this.map.getCenter();
    const prevZoom = this.map.getZoom();
    const prevBearing = this.map.getBearing();
    const targetCamera = this.computeModeCameraFraming(
      styleId,
      [prevCenter.lng, prevCenter.lat],
      prevZoom,
      prevBearing,
      this.map.getPitch(),
    );

    // Fast path A: switching between Mapbox Standard modes ('mapbox-3d', 'mapbox-globe', 'mapbox-2d-overlay')
    // requires ZERO style/engine reload — update projection, Standard config (3D objects / POIs),
    // heatmap overlay, pitch lock, fog, and distinct camera framing in place!
    if (this.styleReady && targetEngine === 'mapbox' && this.activeMapEngine === 'mapbox') {
      this.baseVectorStyle = targetBaseVector;
      this.map.setMaxPitch(styleId === 'mapbox-2d-overlay' ? 0 : FREE_NAV_MAX_PITCH);
      this.syncGlobeProjection();
      this.syncGlobeDragLock();
      this.syncBasemapProvider();
      this.applyMapboxStandardConfig(true);
      if (this.map.getLayer(LAYER_TRANSIT_HEATMAP_ID)) {
        this.map.setLayoutProperty(
          LAYER_TRANSIT_HEATMAP_ID,
          'visibility',
          styleId === 'mapbox-2d-overlay' ? 'visible' : 'none',
        );
      }
      this.map.flyTo({
        center: targetCamera.center,
        zoom: targetCamera.zoom,
        pitch: targetCamera.pitch,
        bearing: targetCamera.bearing,
        duration: 750,
        essential: true,
      });
      this.markersDirty = true;
      this.syncMarkerGeoJson();
      this.map.triggerRepaint();
      return;
    }

    // Fast path B: toggle Google Satellite 3D Tiles in place on the loaded MapLibre vector style
    if (
      this.styleReady &&
      targetEngine === 'maplibre' &&
      this.activeMapEngine === 'maplibre' &&
      targetBaseVector === this.baseVectorStyle
    ) {
      this.applySatelliteVisibility(styleId === 'google-satellite');
      this.syncFollowEnvironment();
      if (prevZoom < 8 && styleId !== 'google-satellite') {
        this.map.flyTo({
          center: targetCamera.center,
          zoom: targetCamera.zoom,
          pitch: targetCamera.pitch,
          bearing: targetCamera.bearing,
          duration: 700,
          essential: true,
        });
      }
      this.markersDirty = true;
      this.syncMarkerGeoJson();
      this.map.triggerRepaint();
      return;
    }

    this.baseVectorStyle = targetBaseVector;

    // Cross-engine swap (MapLibre <-> native Mapbox GL JS v3):
    // Keep this.vehicles, this.vehicleMeshes, this.scene, and WebSocket completely intact!
    if (targetEngine !== this.activeMapEngine) {
      if (this.google3DTiles.getStatus() !== 'idle' || this.google3DTiles.isActive()) {
        this.elevationCache.clear();
        this.google3DTiles.dispose();
        this.starfield.dispose();
      }
      this.stopLightPresetWatcher();
      this.renderer?.dispose();
      this.renderer = null;
      this.map.remove();
      this.map = null;

      this.mountMapInstance(targetEngine, targetCamera);
      return;
    }

    // Same MapLibre engine style switch (e.g. open-bright <-> open-dark, google-default, or Mapbox without token)
    const switchSeq = ++this.styleSwitchSeq;
    this.styleReady = false;
    this.registeredImages.clear();
    this.savedVectorLayerVisibility.clear();
    this.savedSatelliteSymbolVisibility.clear();

    const applyNextMapLibreStyle = (nextStyle: string | maplibregl.StyleSpecification) => {
      if (this.disposed || !this.map || switchSeq !== this.styleSwitchSeq) return;
      this.map.setStyle(nextStyle, { diff: false });
      this.map.once('style.load', () => {
        if (this.disposed || !this.map || switchSeq !== this.styleSwitchSeq) return;
        this.map.jumpTo({
          center: targetCamera.center,
          zoom: targetCamera.zoom,
          bearing: targetCamera.bearing,
          pitch: targetCamera.pitch,
        });
        this.attachMapLayers();
        this.syncFollowEnvironment();
      });
    };

    if (styleId === 'osm-standard') {
      this.options.onBasemapStatusChange?.({
        mode: 'osm-standard',
        provider: 'osm',
        attribution: getMapStyleOption('osm-standard').attribution,
        error: null,
      });
      applyNextMapLibreStyle(buildOsmStandardStyleSpec());
      return;
    }

    const nextStyle = wantsNativeMapbox
      ? buildEmptyBackdropStyleSpec('#f3f0ea')
      : resolveMapStyle(
          targetBaseVector,
          this.options.styleUrl,
          this.options.darkStyleUrl,
          this.options.satelliteTileUrl,
          this.options.mapboxAccessToken,
        );

    applyNextMapLibreStyle(nextStyle);
  }

  private computeModeCameraFraming(
    styleId: MapStyleId,
    currentCenter: [number, number],
    currentZoom: number,
    currentBearing: number,
    currentPitch: number,
  ): { center: [number, number]; zoom: number; pitch: number; bearing: number } {
    if (styleId === 'osm-standard') {
      // Clean standard 2D OpenStreetMap view
      return {
        center: currentZoom < 9 ? this.originLngLat : currentCenter,
        zoom: currentZoom < 10 ? 13.8 : Math.min(currentZoom, 18.0),
        pitch: 0,
        bearing: 0,
      };
    }
    if (styleId === 'mapbox-2d-overlay') {
      return {
        center: currentZoom < 9 ? this.originLngLat : currentCenter,
        zoom: currentZoom < 9 ? 12.8 : Math.min(currentZoom, 15.8),
        pitch: 0,
        bearing: 0,
      };
    }
    if (styleId === 'mapbox-3d') {
      return {
        center: currentZoom < 9 ? this.originLngLat : currentCenter,
        zoom: currentZoom < 14.4 ? 15.6 : currentZoom,
        pitch: currentPitch < 45 ? 56 : currentPitch,
        bearing: currentBearing,
      };
    }
    if (currentZoom < 8 && styleId !== 'google-satellite') {
      return {
        center: this.originLngLat,
        zoom: 13.8,
        pitch: 52,
        bearing: 0,
      };
    }
    return {
      center: currentCenter,
      zoom: currentZoom,
      pitch: currentPitch,
      bearing: currentBearing,
    };
  }

  /**
   * Switch vehicle representation independently from the map style:
   * `auto` | `3d` | `icon2d` | `illustration2d`.
   */
  setVehicleRenderMode(mode: VehicleRenderMode): void {
    this.vehicleRenderMode = mode;
    if (mode === 'icon2d' || mode === 'illustration2d') {
      this.consistInstancer.hideAll();
      this.selectionRing.visible = false;
    }
    if (this.map && this.styleReady && this.map.getLayer(LAYER_ROTATED_VEHICLES_ID)) {
      const showRotated = mode === 'icon2d' || mode === 'illustration2d';
      this.map.setLayoutProperty(
        LAYER_ROTATED_VEHICLES_ID,
        'visibility',
        showRotated ? 'visible' : 'none',
      );
      this.map.setLayoutProperty(
        LAYER_ROTATED_VEHICLES_ID,
        'icon-image',
        mode === 'illustration2d' ? ['get', 'illustrationImage'] : ['get', 'headingIconImage'],
      );
    }
    this.markersDirty = true;
    this.syncMarkerGeoJson();
    this.map?.triggerRepaint();
  }

  /**
   * Dynamically tune rendering quality (`high` | `balanced` | `battery_saver`)
   * for mobile GPU/battery stability without recreating the map or WebSocket stream.
   */
  setQuality(quality: EngineQuality): void {
    this.quality = quality;
    if (this.map) {
      const c = this.map.getCenter();
      this.city3DTiles.evaluateCamera(
        c.lat,
        c.lng,
        this.map.getZoom(),
        this.quality,
        this.originMerc,
        this.originScale,
      );
    }
    // Immediately honor battery_saver mid-Follow (disables sky/fog/hero-mesh swaps cleanly)
    this.syncFollowEnvironment();
    this.markersDirty = true;
    this.map?.triggerRepaint();
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    if (!paused && !this.disposed) {
      this.lastFrameMs = performance.now();
      if (this.followVehicleId && this.cameraMode !== 'free') {
        this.startTrackingLoop();
      }
      this.markersDirty = true;
      this.map?.triggerRepaint();
    } else if (paused) {
      this.stopTrackingLoop();
    }
  }

  setTheme(theme: MapStyleInput): void {
    this.setMapStyle(theme);
  }

  destroy(): void {
    this.disposed = true;
    this.styleReady = false;
    this.stopTrackingLoop();
    this.stopGlobeSpin();
    this.stopLightPresetWatcher();
    if (this.zoomSettleTimer !== null) {
      window.clearTimeout(this.zoomSettleTimer);
      this.zoomSettleTimer = null;
    }
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.ws?.close();
    this.ws = null;
    for (const tracked of this.vehicleMeshes.values()) {
      this.scene.remove(tracked.group);
    }
    this.vehicleMeshes.clear();
    this.vehicleTrails.clear();
    this.elevationCache.clear();
    this.savedSatelliteSymbolVisibility.clear();
    this.badgeSpecCache.clear();
    this.registeredImages.clear();
    this.scene.fog = null;
    this.horizonVeilEl?.remove();
    this.horizonVeilEl = null;
    if (this.savedContainerBg !== null) {
      this.options.container.style.backgroundColor = this.savedContainerBg;
      this.savedContainerBg = null;
    }
    this.google3DTiles.dispose();
    this.starfield.dispose();
    this.city3DTiles.dispose();
    this.corridorTrack.dispose();
    this.heroModels.dispose();
    this.consistInstancer.dispose();
    this.modelFactory.dispose();
    this.renderer?.dispose();
    this.map?.remove();
    this.map = null;
  }
}
