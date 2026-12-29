import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { TransitViewer } from '@/components/TransitViewer';
import {
  buildCityPath,
  fetchRegionsCatalog,
  formatRouteSlugLabel,
  inferModeFromRouteSlug,
  resolveCityLocation,
} from '@/lib/locations';

interface RoutePageProps {
  params: Promise<{ country: string; city: string; route: string }>;
}

export async function generateMetadata({ params }: RoutePageProps): Promise<Metadata> {
  const { country, city, route } = await params;
  const regions = await fetchRegionsCatalog();
  const resolved = resolveCityLocation(country, city, regions);
  if (!resolved) {
    return { title: 'Route not found | Interscope' };
  }
  const label = formatRouteSlugLabel(route);
  const canonical = `${buildCityPath(resolved.region.country, resolved.city.name)}/${route.toLowerCase()}`;
  return {
    title: `${label} — ${resolved.city.name} Live 3D | Interscope`,
    description: `Track ${label} live in 3D across ${resolved.city.name}, ${resolved.region.countryName}.`,
    alternates: { canonical },
  };
}

export default async function CityRoutePage({ params }: RoutePageProps) {
  const { country, city, route } = await params;
  const regions = await fetchRegionsCatalog();
  const resolved = resolveCityLocation(country, city, regions);
  if (!resolved) notFound();

  const { region, city: cityInfo } = resolved;
  const inferredMode = inferModeFromRouteSlug(route);
  const label = formatRouteSlugLabel(route);

  return (
    <TransitViewer
      region={region.id}
      initialModes={inferredMode ? [inferredMode] : region.modes}
      routeBanner={label}
      initialLocation={{
        regionId: region.id,
        cityId: cityInfo.id,
        cityName: cityInfo.name,
        country: region.country,
        countryName: region.countryName,
        lat: cityInfo.center.lat,
        lon: cityInfo.center.lon,
        zoom: cityInfo.zoom,
        bbox: cityInfo.bbox ?? null,
      }}
    />
  );
}
