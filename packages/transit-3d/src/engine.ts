import maplibregl, {
  type CustomLayerInterface,
  type GeoJSONSource,
  type Map as MapLibreMap,
} from 'maplibre-gl';
import * as THREE from 'three';
import {
  destinationPoint,
  shortestAngleDelta,
  type BBox,
  type RegionRuntimeStatus,
  type ServerWsMessage,
  type TransportMode,
  type UnifiedVehicle,
  type VehicleRouteDetail,
} from '@interscope/shared-types';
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
  DEFAULT_ORTHOPHOTO_OVERLAYS,
  SATELLITE_LAYER_ID,
  SATELLITE_PAINT_DEFAULTS,
  SATELLITE_SOURCE_ID,
  isDarkChromeStyle,
  orthophotoLayerId,
  resolveMapStyle,
  resolveSatelliteSourceConfig,
  type MapStyleId,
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
  mapStyleId?: MapStyleId;
  vehicleRenderMode?: VehicleRenderMode;
  modeLabels?: ModeLabelMap;
  theme?: 'light' | 'dark' | 'satellite';
  center?: [number, number]; // [lon, lat]
  zoom?: number;
  pitch?: number;
  bearing?: number;
  quality?: EngineQuality;
  modes?: TransportMode[];
  show3DModels?: boolean;
  showMarkers?: boolean;
  showUnderground?: boolean;
  /** Set false when the host UI already renders a single consolidated attribution button/modal. */
  showAttributionControl?: boolean;
  onReady?: () => void;
  onVehicleSelected?: (vehicle: UnifiedVehicle) => void;
  onSelectedVehicleUpdated?: (vehicle: UnifiedVehicle) => void;
  onVehicleDeselected?: () => void;
  onCameraIdle?: (payload: { bbox: BBox; zoom: number; pitch: number; bearing: number }) => void;
  onCameraChange?: (payload: { zoom: number; pitch: number; bearing: number }) => void;
  onRegionStatus?: (status: {
    region: string;
    status: RegionRuntimeStatus;
    vehicleCount: number;
  }) => void;
  onCameraModeChange?: (mode: CameraMode, reason?: 'manual' | 'user_pan' | 'vehicle_removed') => void;
  onStreamStatus?: (status: {
    connected: boolean;
    region: string;
    vehicleCount: number;
    counts: VehicleCountsByMode;
  }) => void;
  onFollowReleased?: (vehicleId: string, reason: 'user_pan' | 'vehicle_removed') => void;
}

const LOD_3D_MIN_ZOOM = 12.4;

const VEHICLE_SOURCE_ID = 'interscope-vehicles-source';
const ROUTE_LINE_SOURCE_ID = 'interscope-route-line-source';
const ROUTE_STOPS_SOURCE_ID = 'interscope-route-stops-source';
const LAYER_ROUTE_CASING_ID = 'interscope-route-line-casing';
const LAYER_ROUTE_LINE_ID = 'interscope-route-line';
const LAYER_ROUTE_STOPS_ID = 'interscope-route-stops';
const LAYER_ROUTE_STOP_LABELS_ID = 'interscope-route-stop-labels';
const LAYER_3D_ID = 'interscope-3d-vehicles';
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

  private readonly options: Transit3DEngineOptions;
  private readonly vehicles = new Map<string, InterpolatedVehicleState>();
  private activeModes: Set<TransportMode>;
  private region: string;
  private mapStyleId: MapStyleId;
  private baseVectorStyle: 'street' | 'dark';
  private readonly orthophotoOverlays: OrthophotoOverlayConfig[];
  private readonly orthophotoLayerIds: Set<string>;
  private vehicleRenderMode: VehicleRenderMode;
  private modeLabels: ModeLabelMap;
  private theme: 'light' | 'dark';
  private savedVectorLayerVisibility = new Map<string, 'visible' | 'none'>();
  private hemiLight: THREE.HemisphereLight;
  private keyLight: THREE.DirectionalLight;
  private fillLight: THREE.DirectionalLight;
  private quality: EngineQuality;
  private show3DModels: boolean;
  private showMarkers: boolean;
  private showUnderground: boolean;
  private selectedVehicleId: string | null = null;
  private followVehicleId: string | null = null;
  private cameraMode: CameraMode = 'free';
  private headingLock = true;
  private smoothedCamBearing = 0;
  private smoothedCamLat = 0;
  private smoothedCamLon = 0;
  private cameraInitialized = false;
  private activeRoute: VehicleRouteDetail | null = null;
  private userLocation: { lat: number; lon: number; accuracyMeters: number | null } | null = null;

  // Local meter-scale Mercator anchor (re-anchored cleanly whenever region changes)
  private originLngLat: [number, number];
  private originMerc: maplibregl.MercatorCoordinate;
  private originScale: number;
  private sceneToMercator: THREE.Matrix4;

  private renderer: THREE.WebGLRenderer | null = null;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.Camera();
  private readonly modelFactory = new VehicleModelFactory();
  private readonly selectionRing: THREE.Group;
  private readonly selectionRingOuterMat: THREE.MeshBasicMaterial;
  private readonly vehicleMeshes = new Map<string, TrackedVehicleMesh>();
  private readonly badgeSpecCache = new Map<string, MarkerBadgeSpec>();
  private readonly registeredImages = new Set<string>();

  private lastFrameMs = performance.now();
  private lastMarkerSyncMs = 0;
  private markersDirty = true;
  private markerSyncScheduled = false;
  private lastCameraNotifyMs = 0;

  constructor(options: Transit3DEngineOptions) {
    this.options = options;
    this.region = options.region ?? 'fi-hsl';
    this.mapStyleId =
      options.mapStyleId ??
      (options.theme === 'dark'
        ? 'dark'
        : options.theme === 'satellite'
          ? 'satellite'
          : 'street');
    this.baseVectorStyle = this.mapStyleId === 'dark' ? 'dark' : 'street';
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

    // Initialize scene lighting ONCE (never duplicated on style reload)
    this.hemiLight = new THREE.HemisphereLight(0xf8fbff, 0x3b4252, 0.95);
    this.keyLight = new THREE.DirectionalLight(0xfffaf0, 1.35);
    this.keyLight.position.set(80, 160, 100);
    this.fillLight = new THREE.DirectionalLight(0xdbeafe, 0.55);
    this.fillLight.position.set(-100, 90, -80);
    this.scene.add(this.hemiLight, this.keyLight, this.fillLight);

    const ring = this.modelFactory.buildSelectionRing();
    this.selectionRing = ring.group;
    this.selectionRingOuterMat = ring.outerMaterial;
    this.scene.add(this.selectionRing);

    this.init();
  }

  private init(): void {
    // Always load the street/dark vector style underneath so satellite toggles via visibility
    // without recreating the Three.js layer or dropping semi-transparent road/place labels.
    const initialStyle = resolveMapStyle(
      this.baseVectorStyle,
      this.options.styleUrl,
      this.options.darkStyleUrl,
      this.options.satelliteTileUrl,
    );

    this.map = new maplibregl.Map({
      container: this.options.container,
      style: initialStyle,
      center: this.originLngLat,
      zoom: this.options.zoom ?? 14.0,
      pitch: this.options.pitch ?? 52,
      maxPitch: 85, // Required so Simulated First-Person POV (pitch 81°) is never clamped to 60°
      fadeDuration: 0, // Eliminates flickering fade ghosts when dense badges collide
      bearing: this.options.bearing ?? 0,
      attributionControl: false,
      canvasContextAttributes: {
        antialias: this.quality !== 'battery_saver',
      },
    });

    if (this.options.showAttributionControl !== false) {
      this.map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right');
      // Start compact attribution collapsed to a discreet corner icon so it doesn't clutter the map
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

    // Keep map and WebGL viewport synchronized on any resize or orientation change
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        if (!this.disposed) {
          this.map?.resize();
        }
      });
      this.resizeObserver.observe(this.options.container);
    }

    this.map.on('styleimagemissing', (e) => {
      const spec = this.badgeSpecCache.get(e.id);
      if (spec) {
        this.registerBadgeImage(spec);
      }
    });

    this.map.on('load', () => {
      if (this.disposed || !this.map) return;
      this.attachMapLayers();
      this.connectWebSocket();
      this.options.onReady?.();
    });

    this.map.on('dragstart', () => {
      if (this.cameraMode !== 'free' || this.followVehicleId) {
        const released = this.followVehicleId;
        this.followVehicleId = null;
        this.cameraMode = 'free';
        this.cameraInitialized = false;
        if (released) {
          this.options.onFollowReleased?.(released, 'user_pan');
        }
        this.options.onCameraModeChange?.('free', 'user_pan');
      }
    });

    this.map.on('move', () => {
      if (!this.map) return;
      const now = performance.now();
      if (now - this.lastCameraNotifyMs >= 80) {
        this.lastCameraNotifyMs = now;
        this.options.onCameraChange?.({
          zoom: this.map.getZoom(),
          pitch: this.map.getPitch(),
          bearing: this.map.getBearing(),
        });
      }
    });

    this.map.on('moveend', () => {
      if (!this.map) return;
      const b = this.map.getBounds();
      const zoom = this.map.getZoom();
      const pitch = this.map.getPitch();
      const bearing = this.map.getBearing();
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
      const existingLayers = INTERACTIVE_MARKER_LAYERS.filter((id) => Boolean(this.map?.getLayer(id)));
      const hits =
        existingLayers.length > 0
          ? this.map.queryRenderedFeatures(e.point, { layers: existingLayers })
          : [];
      const nearVehicle = hits.length > 0 || this.findClosestVehicleAtPoint(e.point.x, e.point.y, 24) !== null;
      this.map.getCanvas().style.cursor = nearVehicle ? 'pointer' : '';
    });

    this.map.on('click', (e) => {
      this.handleMapClick(e.point.x, e.point.y);
    });
  }

  private attachSatelliteLayer(): void {
    if (!this.map) return;

    const layers = this.map.getStyle()?.layers ?? [];
    const firstSymbolOrInterscope = layers.find(
      (l) => l.type === 'symbol' || l.id.startsWith('interscope-'),
    );
    const satVis = this.mapStyleId === 'satellite' ? 'visible' : 'none';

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
    const layers = this.map.getStyle()?.layers ?? [];

    if (active) {
      if (this.map.getLayer(SATELLITE_LAYER_ID)) {
        this.map.setLayoutProperty(SATELLITE_LAYER_ID, 'visibility', 'visible');
      }
      for (const layerId of this.orthophotoLayerIds) {
        if (this.map.getLayer(layerId)) {
          this.map.setLayoutProperty(layerId, 'visibility', 'visible');
        }
      }
      for (const layer of layers) {
        if (
          layer.id === SATELLITE_LAYER_ID ||
          this.orthophotoLayerIds.has(layer.id) ||
          layer.id.startsWith('interscope-')
        ) {
          continue;
        }
        // Keep road/place symbol labels readable above imagery; hide obscuring flat fills/lines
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

      // Stronger grounding contact shadow + balanced lighting for 3D livery legibility on satellite
      this.modelFactory.setShadowOpacity(0.44);
      this.hemiLight.intensity = 1.05;
      this.keyLight.intensity = 1.48;
      this.fillLight.intensity = 0.62;
    } else {
      if (this.map.getLayer(SATELLITE_LAYER_ID)) {
        this.map.setLayoutProperty(SATELLITE_LAYER_ID, 'visibility', 'none');
      }
      for (const layerId of this.orthophotoLayerIds) {
        if (this.map.getLayer(layerId)) {
          this.map.setLayoutProperty(layerId, 'visibility', 'none');
        }
      }
      for (const [layerId, vis] of this.savedVectorLayerVisibility.entries()) {
        if (this.map.getLayer(layerId)) {
          this.map.setLayoutProperty(layerId, 'visibility', vis);
        }
      }
      this.savedVectorLayerVisibility.clear();

      this.modelFactory.setShadowOpacity(0.28);
      this.hemiLight.intensity = 0.95;
      this.keyLight.intensity = 1.35;
      this.fillLight.intensity = 0.55;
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

  private attachMapLayers(): void {
    if (!this.map || this.disposed) return;
    this.styleReady = true;
    this.registeredImages.clear();
    this.savedVectorLayerVisibility.clear();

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
          'line-opacity': 0.9,
        },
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
          'line-opacity': 0.94,
        },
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
        },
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
          }
        },
        render: (gl, args) => {
          if (!this.map || !this.renderer || this.disposed) return;
          const now = performance.now();
          const dt = Math.min(0.1, Math.max(0, (now - this.lastFrameMs) / 1000));
          this.lastFrameMs = now;

          const zoom = this.map.getZoom();
          const wants3D =
            this.show3DModels &&
            (this.vehicleRenderMode === '3d'
              ? zoom >= 11.4
              : this.vehicleRenderMode === 'auto'
                ? zoom >= LOD_3D_MIN_ZOOM
                : false);

          this.stepVehiclesAndScene(dt, zoom, wants3D, now);

          if (wants3D && this.vehicles.size > 0) {
            const mainMatrix = new THREE.Matrix4().fromArray(
              args.defaultProjectionData.mainMatrix,
            );
            this.camera.projectionMatrix.multiplyMatrices(mainMatrix, this.sceneToMercator);
            this.renderer.resetState();
            gl.enable(gl.DEPTH_TEST);
            this.renderer.render(this.scene, this.camera);
          }

          if (this.followVehicleId && this.cameraMode !== 'free') {
            this.updateTrackingCamera(dt);
          }

          // Adapt marker GeoJSON sync cadence to zoom level so zoomed-out collision stays rock-steady
          const markerSyncIntervalMs =
            this.selectedVehicleId !== null
              ? 60
              : zoom < 12.2
                ? 450
                : zoom < 13.8
                  ? 180
                  : 65;
          if (this.markersDirty || now - this.lastMarkerSyncMs >= markerSyncIntervalMs) {
            this.lastMarkerSyncMs = now;
            this.markersDirty = false;
            this.scheduleMarkerSync();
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

    // Distant overview colored dots (ensures zero disappearing vehicles even at country zoom)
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
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 6, 4.5, 11.5, 6.5],
          'circle-color': ['get', 'color'],
          'circle-stroke-color': this.theme === 'dark' ? '#141413' : '#FFFFFF',
          'circle-stroke-width': 2,
          'circle-opacity': ['case', ['get', 'stale'], 0.55, 0.95],
        },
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
          'icon-offset': [0, -3],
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
          'icon-offset': [
            'interpolate',
            ['linear'],
            ['zoom'],
            12.0,
            ['literal', [0, -4]],
            13.8,
            ['literal', [0, -14]],
            16.5,
            ['literal', [0, -24]],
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
          'icon-offset': [
            'interpolate',
            ['linear'],
            ['zoom'],
            10.0,
            ['literal', [0, -4]],
            13.8,
            ['literal', [0, -16]],
            16.5,
            ['literal', [0, -28]],
          ],
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
        },
      });
    }

    this.applySatelliteVisibility(this.mapStyleId === 'satellite');
    this.attachUserLocationLayers();
    this.syncUserLocationGeoJson();
    this.markersDirty = true;
    this.syncRouteOverlayGeoJson();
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

  /**
   * Decide whether a vehicle should be rendered.
   * When a specific vehicle is selected, isolate ONLY vehicles on that same mode & route
   * (e.g. selecting Bus 531 shows all Bus 531 vehicles and hides all other traffic).
   */
  private isVehicleVisibleForCurrentSelection(state: InterpolatedVehicleState): boolean {
    if (!this.showUnderground && state.data.position.level === 'underground') return false;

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

  private stepVehiclesAndScene(
    dtSeconds: number,
    zoom: number,
    render3D: boolean,
    nowMs: number,
  ): void {
    // True-to-life scale at close street zoom, subtle readability boost at medium zoom
    const zoomScaleBoost =
      zoom >= 15.5 ? 1.0 : zoom >= 14.0 ? 1.15 : zoom >= 13.0 ? 1.3 : 1.45;

    let selectedPositioned = false;

    for (const state of this.vehicles.values()) {
      sampleInterpolatedPose(state, nowMs, dtSeconds);
      const isSelected = state.id === this.selectedVehicleId;
      // Hide own 3D mesh while inside Simulated First-Person POV so the road ahead is unobstructed
      const hideForPov = isSelected && this.cameraMode === 'pov';
      const visible = !hideForPov && this.isVehicleVisibleForCurrentSelection(state);
      const tracked = this.vehicleMeshes.get(state.id);

      if (!visible || !render3D) {
        if (tracked) tracked.group.visible = false;
        continue;
      }

      const group = this.getOrCreateVehicleMesh(state);
      group.visible = true;

      const merc = maplibregl.MercatorCoordinate.fromLngLat(
        [state.currentLon, state.currentLat],
        0,
      );

      // Local right-handed meter coordinates relative to city anchor
      const localX = (merc.x - this.originMerc.x) / this.originScale;
      const localZ = (merc.y - this.originMerc.y) / this.originScale;
      const localY = ((merc.z ?? 0) - (this.originMerc.z ?? 0)) / this.originScale;

      // Correct for Web Mercator latitude scale variation
      const latScale = merc.meterInMercatorCoordinateUnits() / this.originScale;
      const finalScale = latScale * zoomScaleBoost * (isSelected ? 1.08 : 1.0);

      group.position.set(localX, localY, localZ);
      // Models are built with nose pointing -Z (North); clockwise bearing rotates by -bearing around +Y
      group.rotation.set(0, -(state.currentBearing * Math.PI) / 180, 0);
      group.scale.set(finalScale, finalScale, finalScale);

      if (isSelected) {
        selectedPositioned = true;
        const livery = resolveLivery(state.data.asset.liveryId, state.data.mode);
        this.selectionRingOuterMat.color.set(livery.primary);
        const dim =
          MODEL_DIMENSIONS[state.data.asset.modelType] ?? MODEL_DIMENSIONS.bus_standard;
        const ringRadius = Math.max(dim.length * 0.58, dim.width * 1.15) * finalScale;
        const pulse = 1 + Math.sin(nowMs * 0.005) * 0.05;
        this.selectionRing.visible = true;
        this.selectionRing.position.set(localX, localY + 0.06, localZ);
        this.selectionRing.scale.set(ringRadius * pulse, 1, ringRadius * pulse);
      }
    }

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
    if (!this.map || !this.styleReady) return;
    const source = this.map.getSource(VEHICLE_SOURCE_ID) as GeoJSONSource | undefined;
    if (!source) return;

    const features: Array<{
      type: 'Feature';
      geometry: { type: 'Point'; coordinates: [number, number] };
      properties: Record<string, string | number | boolean>;
    }> = [];

    for (const state of this.vehicles.values()) {
      if (!this.isVehicleVisibleForCurrentSelection(state)) continue;

      const selected = state.id === this.selectedVehicleId;
      if (selected && this.cameraMode === 'pov') continue;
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

      const livery = resolveLivery(state.data.asset.liveryId, state.data.mode);
      const headingIconId = buildHeadingIconId(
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

      const illImageId = buildIllustrationImageId(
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
    } else if (this.selectedVehicleId) {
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
      counts.total++;
      counts[state.data.mode]++;
    }
    return counts;
  }

  private pruneStaleMeshes(): void {
    for (const [id, tracked] of this.vehicleMeshes.entries()) {
      if (!this.vehicles.has(id)) {
        this.scene.remove(tracked.group);
        this.vehicleMeshes.delete(id);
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
              this.followVehicleId = null;
              this.options.onFollowReleased?.(id, 'vehicle_removed');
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
            this.followVehicleId = null;
            this.options.onFollowReleased?.(msg.vehicleId, 'vehicle_removed');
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
      for (const tracked of this.vehicleMeshes.values()) {
        tracked.group.visible = false;
      }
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

  /**
   * Switch the active transit region, re-anchor the local float32 meter-space origin,
   * clear old region meshes, subscribe to ALL vehicles of the new region, and fly camera there.
   */
  setActiveRegion(
    regionId: string,
    lat: number,
    lon: number,
    zoom = 13.4,
    pitch = 50,
  ): void {
    const regionChanged = regionId !== this.region;
    this.region = regionId;
    this.originLngLat = [lon, lat];
    this.originMerc = maplibregl.MercatorCoordinate.fromLngLat(this.originLngLat, 0);
    this.originScale = this.originMerc.meterInMercatorCoordinateUnits();
    this.sceneToMercator = this.buildSceneToMercator(this.originMerc, this.originScale);

    if (regionChanged) {
      this.followVehicleId = null;
      this.cameraMode = 'free';
      this.cameraInitialized = false;
      this.selectedVehicleId = null;
      this.selectionRing.visible = false;
      this.activeRoute = null;
      this.syncRouteOverlayGeoJson();
      this.vehicles.clear();
      this.pruneStaleMeshes();
      this.markersDirty = true;
      this.syncMarkerGeoJson();
      this.options.onCameraModeChange?.('free', 'manual');
      this.options.onVehicleDeselected?.();
      this.emitStreamStatus(Boolean(this.ws && this.ws.readyState === WebSocket.OPEN));
      this.sendSubscribe();
    }

    this.map?.flyTo({
      center: [lon, lat],
      zoom,
      pitch,
      bearing: 0,
      duration: 900,
      essential: true,
    });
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
      this.followVehicleId = null;
      this.cameraMode = 'free';
      this.cameraInitialized = false;
      this.selectedVehicleId = null;
      this.selectionRing.visible = false;
      this.activeRoute = null;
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

  private updateTrackingCamera(dtSeconds: number): void {
    if (!this.map || !this.followVehicleId) return;
    const target = this.vehicles.get(this.followVehicleId);
    if (!target || !this.activeModes.has(target.data.mode)) return;

    const clampedDt = Math.max(0.008, Math.min(0.1, dtSeconds));
    const posAlpha = 1 - Math.exp(-8.5 * clampedDt);
    const rotAlpha = 1 - Math.exp(-4.5 * clampedDt);

    if (!this.cameraInitialized) {
      this.smoothedCamLat = target.currentLat;
      this.smoothedCamLon = target.currentLon;
      this.smoothedCamBearing = target.currentBearing;
      this.cameraInitialized = true;
    } else {
      this.smoothedCamLat += (target.currentLat - this.smoothedCamLat) * posAlpha;
      this.smoothedCamLon += (target.currentLon - this.smoothedCamLon) * posAlpha;
      const delta = shortestAngleDelta(this.smoothedCamBearing, target.currentBearing);
      this.smoothedCamBearing =
        ((this.smoothedCamBearing + delta * rotAlpha) % 360 + 360) % 360;
    }

    if (this.cameraMode === 'pov') {
      // Close street-level Simulated First-Person POV (unlocked with maxPitch: 85)
      const lookAhead = destinationPoint(
        this.smoothedCamLat,
        this.smoothedCamLon,
        this.smoothedCamBearing,
        24,
      );
      this.map.jumpTo({
        center: [lookAhead.lon, lookAhead.lat],
        bearing: this.smoothedCamBearing,
        pitch: 81,
        zoom: 19.6,
      });
    } else if (this.cameraMode === 'follow3d') {
      this.map.jumpTo({
        center: [this.smoothedCamLon, this.smoothedCamLat],
        bearing: this.headingLock ? this.smoothedCamBearing : this.map.getBearing(),
      });
    } else if (this.cameraMode === 'follow') {
      this.map.jumpTo({
        center: [this.smoothedCamLon, this.smoothedCamLat],
        bearing: this.headingLock ? this.smoothedCamBearing : this.map.getBearing(),
      });
    }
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

    lineSrc.setData({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          geometry: { type: 'LineString', coordinates: route.geometry },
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

  setRouteOverlay(route: VehicleRouteDetail | null, fitBounds = false): void {
    this.activeRoute = route;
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
      const wasPov = this.cameraMode === 'pov';
      this.cameraMode = 'free';
      this.followVehicleId = null;
      this.cameraInitialized = false;
      this.markersDirty = true;
      this.syncMarkerGeoJson();
      this.options.onCameraModeChange?.('free', 'manual');
      if (wasPov && this.map && this.selectedVehicleId) {
        const target = this.vehicles.get(this.selectedVehicleId);
        if (target) {
          this.map.flyTo({
            center: [target.currentLon, target.currentLat],
            zoom: 15.2,
            pitch: 50,
            duration: 650,
          });
        }
      }
      return;
    }

    const targetId = vehicleId ?? this.selectedVehicleId;
    if (!targetId) return;
    const target = this.vehicles.get(targetId);
    if (!target) return;

    this.selectedVehicleId = targetId;
    this.followVehicleId = targetId;
    this.cameraMode = mode;
    this.smoothedCamLat = target.currentLat;
    this.smoothedCamLon = target.currentLon;
    this.smoothedCamBearing = target.currentBearing;
    this.cameraInitialized = true;
    this.markersDirty = true;
    this.syncMarkerGeoJson();
    this.options.onCameraModeChange?.(mode, 'manual');

    if (!this.map) return;

    if (mode === 'follow') {
      this.map.easeTo({
        center: [target.currentLon, target.currentLat],
        zoom: Math.max(this.map.getZoom(), 15.6),
        pitch: Math.max(this.map.getPitch(), 48),
        bearing: this.headingLock ? target.currentBearing : this.map.getBearing(),
        duration: 600,
      });
    } else if (mode === 'follow3d') {
      this.map.easeTo({
        center: [target.currentLon, target.currentLat],
        zoom: Math.max(this.map.getZoom(), 15.8),
        pitch: 56,
        bearing: this.headingLock ? target.currentBearing : this.map.getBearing(),
        duration: 650,
      });
    } else if (mode === 'pov') {
      const lookAhead = destinationPoint(target.currentLat, target.currentLon, target.currentBearing, 24);
      this.map.easeTo({
        center: [lookAhead.lon, lookAhead.lat],
        zoom: 19.6,
        pitch: 81,
        bearing: target.currentBearing,
        duration: 600,
      });
    }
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
   * Switch map style (`street`, `dark`, `satellite`) while preserving camera
   * center/zoom/bearing/pitch, active city, selected vehicle, route, and WS stream.
   *
   * Toggling between `'street'` and `'satellite'` swaps `satellite-layer` visibility
   * in place without destroying the Three.js `CustomLayerInterface` or reloading tiles.
   */
  setMapStyle(styleId: MapStyleId): void {
    if (!this.map) return;
    if (this.mapStyleId === styleId) return;

    const targetBaseVector: 'street' | 'dark' = styleId === 'dark' ? 'dark' : 'street';
    this.mapStyleId = styleId;
    this.theme = isDarkChromeStyle(styleId) ? 'dark' : 'light';

    // Fast path: toggle satellite raster visibility in place on the loaded street vector style
    if (this.styleReady && targetBaseVector === this.baseVectorStyle) {
      this.applySatelliteVisibility(styleId === 'satellite');
      this.markersDirty = true;
      this.syncMarkerGeoJson();
      this.map.triggerRepaint();
      return;
    }

    const prevCenter = this.map.getCenter();
    const prevZoom = this.map.getZoom();
    const prevBearing = this.map.getBearing();
    const prevPitch = this.map.getPitch();

    this.baseVectorStyle = targetBaseVector;
    this.styleReady = false;
    this.registeredImages.clear();
    this.savedVectorLayerVisibility.clear();

    const nextStyle = resolveMapStyle(
      targetBaseVector,
      this.options.styleUrl,
      this.options.darkStyleUrl,
      this.options.satelliteTileUrl,
    );

    this.map.setStyle(nextStyle, { diff: false });
    this.map.once('style.load', () => {
      if (this.disposed || !this.map) return;
      this.map.jumpTo({
        center: prevCenter,
        zoom: prevZoom,
        bearing: prevBearing,
        pitch: prevPitch,
      });
      this.attachMapLayers();
    });
  }

  /**
   * Switch vehicle representation independently from the map style:
   * `auto` | `3d` | `icon2d` | `illustration2d`.
   */
  setVehicleRenderMode(mode: VehicleRenderMode): void {
    this.vehicleRenderMode = mode;
    if (mode === 'icon2d' || mode === 'illustration2d') {
      for (const tracked of this.vehicleMeshes.values()) {
        tracked.group.visible = false;
      }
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

  setTheme(theme: 'light' | 'dark' | 'satellite'): void {
    this.setMapStyle(theme === 'light' ? 'street' : theme);
  }

  destroy(): void {
    this.disposed = true;
    this.styleReady = false;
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
    this.badgeSpecCache.clear();
    this.registeredImages.clear();
    this.modelFactory.dispose();
    this.renderer?.dispose();
    this.map?.remove();
    this.map = null;
  }
}
