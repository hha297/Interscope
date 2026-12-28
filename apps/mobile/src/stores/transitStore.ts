import { create } from 'zustand';
import type { TransportMode, UnifiedVehicle } from '@interscope/shared-types';

const ALL_MODES: TransportMode[] = ['bus', 'tram', 'metro', 'train', 'ferry'];
export const FREE_FAVORITE_STOP_LIMIT = 3;

export interface FavoriteStop {
  id: string;
  name: string;
  lat: number;
  lon: number;
}

export type MapTheme = 'light' | 'dark' | 'satellite';

interface TransitUiState {
  region: string;
  cityName: string;
  country: string;
  hasChosenCity: boolean;
  theme: MapTheme;
  activeModes: TransportMode[];
  selectedVehicle: UnifiedVehicle | null;
  followingVehicleId: string | null;
  streamConnected: boolean;
  vehicleCount: number;
  mapReady: boolean;
  searchQuery: string;
  favoriteStops: FavoriteStop[];
  isPro: boolean;

  setLocation: (region: string, cityName: string, country: string) => void;
  setMapReady: (ready: boolean) => void;
  setStreamStatus: (connected: boolean, vehicleCount?: number) => void;
  selectMode: (mode: TransportMode) => void;
  selectAllModes: () => void;
  toggleMode: (mode: TransportMode) => void;
  setSelectedVehicle: (vehicle: UnifiedVehicle | null) => void;
  setFollowingVehicleId: (id: string | null) => void;
  setTheme: (theme: MapTheme) => void;
  toggleTheme: () => void;
  setSearchQuery: (q: string) => void;
  addFavoriteStop: (stop: FavoriteStop) => boolean;
  removeFavoriteStop: (id: string) => void;
}

export const useTransitStore = create<TransitUiState>((set, get) => ({
  region: 'fi-hsl',
  cityName: 'Helsinki',
  country: 'FI',
  hasChosenCity: false,
  theme: 'light',
  activeModes: ALL_MODES,
  selectedVehicle: null,
  followingVehicleId: null,
  streamConnected: false,
  vehicleCount: 0,
  mapReady: false,
  searchQuery: '',
  favoriteStops: [],
  isPro: false,

  setLocation: (region, cityName, country) => set({ region, cityName, country, hasChosenCity: true }),
  setMapReady: (mapReady) => set({ mapReady }),
  setStreamStatus: (streamConnected, vehicleCount) =>
    set((s) => ({
      streamConnected,
      vehicleCount: vehicleCount ?? s.vehicleCount,
    })),
  selectMode: (mode) => set({ activeModes: [mode] }),
  selectAllModes: () => set({ activeModes: ALL_MODES }),
  toggleMode: (mode) => set({ activeModes: [mode] }),
  setSelectedVehicle: (selectedVehicle) => set({ selectedVehicle }),
  setFollowingVehicleId: (followingVehicleId) => set({ followingVehicleId }),
  setTheme: (theme) => set({ theme }),
  toggleTheme: () =>
    set((s) => ({
      theme: s.theme === 'light' ? 'dark' : s.theme === 'dark' ? 'satellite' : 'light',
    })),
  setSearchQuery: (searchQuery) => set({ searchQuery }),
  addFavoriteStop: (stop) => {
    const state = get();
    if (state.favoriteStops.some((f) => f.id === stop.id)) return true;
    if (!state.isPro && state.favoriteStops.length >= FREE_FAVORITE_STOP_LIMIT) {
      return false;
    }
    set({ favoriteStops: [...state.favoriteStops, stop] });
    return true;
  },
  removeFavoriteStop: (id) =>
    set((s) => ({ favoriteStops: s.favoriteStops.filter((f) => f.id !== id) })),
}));
