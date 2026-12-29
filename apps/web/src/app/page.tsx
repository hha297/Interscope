import { LandingPage } from '@/components/LandingPage';
import { fetchRegionsCatalog, groupRegionsByCountry } from '@/lib/locations';

export default async function HomePage() {
  const regions = await fetchRegionsCatalog();
  const countries = groupRegionsByCountry(regions);
  const totalCities = new Set(
    regions.flatMap((r) => r.cities.map((c) => `${r.country}:${c.name.toLowerCase()}`)),
  ).size;

  return (
    <LandingPage
      countries={countries}
      totalRegions={regions.length}
      totalCities={totalCities}
    />
  );
}
