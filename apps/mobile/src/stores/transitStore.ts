import { create } from 'zustand';
import type { TransportMode, UnifiedVehicle } from '@interscope/shared-types';
import type { MobileLang } from '../i18n';
import type { MapTheme } from '../theme';

const ALL_MODES: TransportMode[] = ['bus', 'tram', 'metro', 'train', 'ferry'];

export type UiTheme = 'light' | 'dark';
export type QualityTier = 'high' | 'balanced' | 'battery_saver';
export type VehicleRenderMode = 'auto' | '3d' | 'icon2d' | 'illustration2d';

interface TransitUiState {
  region: string;
  cityName: string;
  country: string;
  hasChosenCity: boolean;
  /** Basemap raster/vector style (independent from floating UI chrome theme). */
  theme: MapTheme;
  /** Floating mobile UI appearance (light / dark). */
  uiTheme: UiTheme;
  /** UI language (`fi` | `sv` | `en` | `vi`). */
  language: MobileLang;
  quality: QualityTier;
  vehicleRenderMode: VehicleRenderMode;
  show3DModels: boolean;
  showMarkers: boolean;
  showUnderground: boolean;
  is3DTilt: boolean;
  activeModes: TransportMode[];
  selectedVehicle: UnifiedVehicle | null;
  followingVehicleId: string | null;
  followCameraMode: 'follow3d' | 'pov';
  followSatelliteUnderlay: boolean;
  streamConnected: boolean;
  vehicleCount: number;
  mapReady: boolean;
  bridgeError: string | null;
  searchQuery: string;
  layersOpen: boolean;
  sheetSnap: 0 | 1 | 2;

  setLocation: (region: string, cityName: string, country: string) => void;
  setMapReady: (ready: boolean) => void;
  setBridgeError: (err: string | null) => void;
  setStreamStatus: (connected: boolean, vehicleCount?: number) => void;
  selectMode: (mode: TransportMode) => void;
  selectAllModes: () => void;
  setSelectedVehicle: (vehicle: UnifiedVehicle | null) => void;
  setFollowingVehicleId: (id: string | null) => void;
  setFollowCameraMode: (mode: 'follow3d' | 'pov') => void;
  setFollowSatelliteUnderlay: (enabled: boolean) => void;
  setTheme: (theme: MapTheme) => void;
  setUiTheme: (uiTheme: UiTheme) => void;
  toggleUiTheme: () => void;
  setLanguage: (language: MobileLang) => void;
  setQuality: (quality: QualityTier) => void;
  setVehicleRenderMode: (mode: VehicleRenderMode) => void;
  setShow3DModels: (visible: boolean) => void;
  setShowMarkers: (visible: boolean) => void;
  setShowUnderground: (visible: boolean) => void;
  setIs3DTilt: (tilted: boolean) => void;
  setLayersOpen: (open: boolean) => void;
  setSheetSnap: (snap: 0 | 1 | 2) => void;
  setSearchQuery: (q: string) => void;
}

export const useTransitStore = create<TransitUiState>((set, get) => ({
  region: 'fi-hsl',
  cityName: 'Helsinki',
  country: 'FI',
  hasChosenCity: false,
  theme: 'mapbox-3d',
  uiTheme: 'light',
  language: 'en',
  quality: 'balanced',
  vehicleRenderMode: 'auto',
  show3DModels: true,
  showMarkers: true,
  showUnderground: true,
  is3DTilt: true,
  activeModes: ALL_MODES,
  selectedVehicle: null,
  followingVehicleId: null,
  followCameraMode: 'follow3d',
  followSatelliteUnderlay: false,
  streamConnected: false,
  vehicleCount: 0,
  mapReady: false,
  bridgeError: null,
  searchQuery: '',
  layersOpen: false,
  sheetSnap: 0,

  setLocation: (region, cityName, country) =>
    set({
      region,
      cityName,
      country,
      hasChosenCity: true,
      selectedVehicle: null,
      followingVehicleId: null,
      sheetSnap: 0,
    }),
  setMapReady: (mapReady) => set({ mapReady, bridgeError: mapReady ? null : get().bridgeError }),
  setBridgeError: (bridgeError) => set({ bridgeError }),
  setStreamStatus: (streamConnected, vehicleCount) =>
    set((s) => ({
      streamConnected,
      vehicleCount: vehicleCount ?? s.vehicleCount,
    })),
  selectMode: (mode) => set({ activeModes: [mode] }),
  selectAllModes: () => set({ activeModes: ALL_MODES }),
  setSelectedVehicle: (selectedVehicle) =>
    set((s) => ({
      selectedVehicle,
      sheetSnap: selectedVehicle ? (s.sheetSnap === 0 ? 1 : s.sheetSnap) : 0,
    })),
  setFollowingVehicleId: (followingVehicleId) =>
    set((s) => ({
      followingVehicleId,
      followCameraMode: followingVehicleId ? s.followCameraMode : 'follow3d',
    })),
  setFollowCameraMode: (followCameraMode) => set({ followCameraMode }),
  setFollowSatelliteUnderlay: (followSatelliteUnderlay) => set({ followSatelliteUnderlay }),
  setTheme: (theme) => set({ theme }),
  setUiTheme: (uiTheme) => set({ uiTheme }),
  toggleUiTheme: () => set((s) => ({ uiTheme: s.uiTheme === 'light' ? 'dark' : 'light' })),
  setLanguage: (language) => set({ language }),
  setQuality: (quality) => set({ quality }),
  setVehicleRenderMode: (vehicleRenderMode) => set({ vehicleRenderMode }),
  setShow3DModels: (show3DModels) => set({ show3DModels }),
  setShowMarkers: (showMarkers) => set({ showMarkers }),
  setShowUnderground: (showUnderground) => set({ showUnderground }),
  setIs3DTilt: (is3DTilt) => set({ is3DTilt }),
  setLayersOpen: (layersOpen) => set({ layersOpen }),
  setSheetSnap: (sheetSnap) => set({ sheetSnap }),
  setSearchQuery: (searchQuery) => set({ searchQuery }),
}));
