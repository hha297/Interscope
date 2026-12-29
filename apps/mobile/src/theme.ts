import type { BasemapMode } from '@interscope/bridge-contract';
import type { TransportMode } from '@interscope/shared-types';

export type MapTheme = BasemapMode;

export const FONT = {
  regular: 'ChakraPetch_400Regular',
  medium: 'ChakraPetch_500Medium',
  semiBold: 'ChakraPetch_600SemiBold',
  bold: 'ChakraPetch_700Bold',
} as const;

export const PALETTE = {
  canvasCream: '#f3f0ee',
  liftedCream: '#fcfbfa',
  white: '#ffffff',
  inkBlack: '#141413',
  charcoal: '#262627',
  graphite: '#565656',
  slateGray: '#696969',
  signalOrange: '#cf4500',
  lightSignalOrange: '#f37338',
  liveGreen: '#16a34a',
  dangerRed: '#dc2626',
  infoBlue: '#007AC9',
} as const;

export const MODE_META: Record<TransportMode, { label: string; color: string }> = {
  bus: { label: 'Bus', color: '#007AC9' },
  tram: { label: 'Tram', color: '#008151' },
  metro: { label: 'Metro', color: '#CA4000' },
  train: { label: 'Train', color: '#8C4799' },
  ferry: { label: 'Ferry', color: '#007A99' },
};

/** Mirror of packages/transit-3d/src/livery.ts primary colors (zero Three.js dep). */
const LIVERY_PRIMARY_COLORS: Record<string, string> = {
  helsinki_hsl_bus: '#007AC9',
  helsinki_hsl_trunk: '#FF6319',
  helsinki_hsl_tram: '#008151',
  helsinki_hsl_metro: '#CA4000',
  helsinki_hsl_ferry: '#007A99',
  helsinki_hsl_train: '#8C4799',
  finland_vr_train: '#00873E',
};

export function resolveVehicleAccentColor(liveryId: string | undefined, mode: TransportMode): string {
  if (liveryId && LIVERY_PRIMARY_COLORS[liveryId]) {
    return LIVERY_PRIMARY_COLORS[liveryId]!;
  }
  return MODE_META[mode].color;
}

export const MODEL_LABELS: Record<string, string> = {
  bus_standard: 'City Bus (12m)',
  bus_articulated: 'Articulated Bus (18m)',
  bus_double_decker: 'Double-Decker Bus',
  tram_module: 'Articulated Tram',
  metro_car: 'Metro Trainset',
  train_car: 'Rail Trainset',
  ferry: 'Passenger Ferry',
};

export interface SurfaceTokens {
  isDark: boolean;
  floatBg: string;
  cardBg: string;
  subtleBg: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  border: string;
  borderStrong: string;
  activeBg: string;
  activeText: string;
}

export function getSurfaceTokens(theme: MapTheme | 'light' | 'dark'): SurfaceTokens {
  const isDark =
    theme === 'dark' ||
    theme === 'open-dark' ||
    theme === 'google-satellite';
  if (isDark) {
    return {
      isDark: true,
      floatBg: 'rgba(24, 24, 23, 0.92)',
      cardBg: 'rgba(28, 28, 26, 0.97)',
      subtleBg: 'rgba(255, 255, 255, 0.08)',
      textPrimary: '#f3f0ee',
      textSecondary: '#c9c4be',
      textMuted: '#9b9690',
      border: 'rgba(243, 240, 238, 0.14)',
      borderStrong: 'rgba(243, 240, 238, 0.28)',
      activeBg: '#f3f0ee',
      activeText: '#141413',
    };
  }
  return {
    isDark: false,
    floatBg: 'rgba(255, 255, 255, 0.94)',
    cardBg: 'rgba(252, 251, 250, 0.98)',
    subtleBg: '#f3f0ee',
    textPrimary: '#141413',
    textSecondary: '#565656',
    textMuted: '#696969',
    border: 'rgba(20, 20, 19, 0.12)',
    borderStrong: 'rgba(20, 20, 19, 0.24)',
    activeBg: '#141413',
    activeText: '#f3f0ee',
  };
}
