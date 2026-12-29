import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { TransitViewer } from '@/components/TransitViewer';
import {
  buildCityPath,
  fetchRegionsCatalog,
  resolveCityLocation,
  slugifySegment,
} from '@/lib/locations';

interface CityPageProps {
  params: Promise<{ country: string; city: string }>;
}

export async function generateStaticParams() {
  const regions = await fetchRegionsCatalog();
  const seen = new Set<string>();
  const out: Array<{ country: string; city: string }> = [];

  for (const r of regions) {
    const country = slugifySegment(r.country);
    for (const c of r.cities) {
      const city = slugifySegment(c.name);
      const key = `${country}/${city}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ country, city });
    }
  }
  return out;
}

export async function generateMetadata({ params }: CityPageProps): Promise<Metadata> {
  const { country, city } = await params;
  const regions = await fetchRegionsCatalog();
  const resolved = resolveCityLocation(country, city, regions);
  if (!resolved) {
    return { title: 'City not found | Interscope' };
  }
  const { region, city: cityInfo } = resolved;
  const canonical = buildCityPath(region.country, cityInfo.name);
  return {
    title: `${cityInfo.name} Live 3D Transit Map | Interscope`,
    description: `Live 3D public transit map for ${cityInfo.name}, ${region.countryName} (${region.operators.join(', ')}).`,
    alternates: { canonical },
  };
}

export default async function CityTransitPage({ params }: CityPageProps) {
  const { country, city } = await params;
  const regions = await fetchRegionsCatalog();
  const resolved = resolveCityLocation(country, city, regions);
  if (!resolved) notFound();

  const { region, city: cityInfo } = resolved;
  return (
    <TransitViewer
      region={region.id}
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
