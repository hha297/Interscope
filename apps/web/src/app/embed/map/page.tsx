import type { Metadata } from 'next';
import { TransitViewer } from '@/components/TransitViewer';

export const metadata: Metadata = {
  title: 'Interscope 3D Map Engine',
  robots: { index: false, follow: false },
};

interface EmbedMapPageProps {
  searchParams: Promise<{
    region?: string;
    lat?: string;
    lon?: string;
    zoom?: string;
  }>;
}

/**
 * Pure WebView map canvas route for the native React Native mobile app.
 * Renders ONLY @interscope/transit-3d (MapLibre + Three.js + direct WS + bridge)
 * with zero web chrome, so native UI overlays never double up or overlap.
 */
export default async function EmbedMapPage({ searchParams }: EmbedMapPageProps) {
  const sp = await searchParams;
  const region = sp.region?.trim() || 'fi-hsl';
  const lat = Number(sp.lat);
  const lon = Number(sp.lon);
  const zoom = Number(sp.zoom);
  const hasCoords = Number.isFinite(lat) && Number.isFinite(lon);

  return (
    <TransitViewer
      embedMode
      region={region}
      initialLocation={
        hasCoords
          ? {
              regionId: region,
              cityId: `${region}:embed`,
              cityName: '',
              country: 'FI',
              countryName: 'Finland',
              lat,
              lon,
              zoom: Number.isFinite(zoom) && zoom > 0 ? zoom : 13.6,
            }
          : undefined
      }
    />
  );
}
