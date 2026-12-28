import type { MetadataRoute } from 'next';
import {
  buildCityPath,
  fetchRegionsCatalog,
  groupRegionsByCountry,
} from '@/lib/locations';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = (process.env.NEXT_PUBLIC_APP_URL ?? 'https://interscope.app').replace(/\/$/, '');
  const regions = await fetchRegionsCatalog();
  const countries = groupRegionsByCountry(regions);
  const now = new Date();

  const entries: MetadataRoute.Sitemap = [
    { url: baseUrl, lastModified: now, changeFrequency: 'hourly', priority: 1.0 },
    { url: `${baseUrl}/api`, lastModified: now, changeFrequency: 'weekly', priority: 0.7 },
  ];

  const seenCities = new Set<string>();
  for (const country of countries) {
    entries.push({
      url: `${baseUrl}/${country.slug}`,
      lastModified: now,
      changeFrequency: 'daily',
      priority: 0.85,
    });
    for (const region of country.regions) {
      for (const city of region.cities) {
        const path = buildCityPath(country.code, city.name);
        if (seenCities.has(path)) continue;
        seenCities.add(path);
        entries.push({
          url: `${baseUrl}${path}`,
          lastModified: now,
          changeFrequency: 'hourly',
          priority: 0.9,
        });
      }
    }
  }

  return entries;
}
