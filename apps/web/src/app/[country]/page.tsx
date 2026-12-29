import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { CountryDirectoryContent } from '@/components/CountryDirectoryContent';
import { DocsShell } from '@/components/DocsShell';
import {
  fetchRegionsCatalog,
  groupRegionsByCountry,
  resolveCountry,
} from '@/lib/locations';

interface CountryPageProps {
  params: Promise<{ country: string }>;
}

export async function generateStaticParams() {
  const regions = await fetchRegionsCatalog();
  return groupRegionsByCountry(regions).map((c) => ({ country: c.slug }));
}

export async function generateMetadata({ params }: CountryPageProps): Promise<Metadata> {
  const { country: countrySlug } = await params;
  const regions = await fetchRegionsCatalog();
  const country = resolveCountry(countrySlug, regions);
  if (!country) {
    return { title: 'Country not found | Interscope' };
  }
  const canonical = `/${country.slug}`;
  return {
    title: `${country.name} Live 3D Public Transit | Interscope`,
    description: `Explore live 3D public transit maps across ${country.regions.length} ${country.regions.length === 1 ? 'region' : 'regions'} in ${country.name}.`,
    alternates: { canonical },
  };
}

export default async function CountryPage({ params }: CountryPageProps) {
  const { country: countrySlug } = await params;
  const regions = await fetchRegionsCatalog();
  const country = resolveCountry(countrySlug, regions);
  if (!country) notFound();

  const allCountries = [...groupRegionsByCountry(regions)].sort(
    (a, b) => b.regions.length - a.regions.length,
  );

  return (
    <DocsShell sectionLabel={country.name}>
      <CountryDirectoryContent country={country} allCountries={allCountries} />
    </DocsShell>
  );
}
