import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { CountryFlag } from '@/components/CountryFlag';
import {
  buildCityPath,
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

  const allCountries = groupRegionsByCountry(regions);

  return (
    <main className="doc-shell">
      <div className="doc-container">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 12,
            marginBottom: 24,
          }}
        >
          <Link href="/" className="brand-mark">
            <img src="/logo-mark.png" alt="Interscope" className="brand-logo-img" width={28} height={28} />
            <span>Interscope</span>
          </Link>
          <div style={{ display: 'flex', gap: 8 }}>
            <Link href="/" className="pill-btn-secondary" style={{ height: 36, fontSize: 13 }}>
              Live Map
            </Link>
            <Link href="/api" className="pill-btn-secondary" style={{ height: 36, fontSize: 13 }}>
              Developer API
            </Link>
          </div>
        </div>

        <div className="doc-card" style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <CountryFlag country={country.code} width={44} height={30} />
          <div>
            <span className="eyebrow">
              <span className="eyebrow-dot" />
              COUNTRY DIRECTORY
            </span>
            <h1 style={{ fontSize: 'clamp(28px, 4vw, 40px)', fontWeight: 500, letterSpacing: '-0.02em' }}>
              {country.name}
            </h1>
            <p style={{ color: 'var(--text-secondary)', fontSize: 14 }}>
              {country.regions.length} transit {country.regions.length === 1 ? 'region' : 'regions'} available · Real-time visualization
            </p>
          </div>
        </div>

        <div style={{ display: 'grid', gap: 14, gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))' }}>
          {country.regions.map((region) => (
            <section key={region.id} className="doc-card" style={{ marginBottom: 0 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <span className="eyebrow">{region.adminArea}</span>
                <span className={`coverage-chip ${region.coverage === 'full' && !region.simulated ? 'live' : 'partial'}`}>
                  {region.simulated ? 'Simulated' : region.coverage === 'partial' ? 'Partial' : 'Live'}
                </span>
              </div>
              <h2 style={{ fontSize: 20, fontWeight: 600, marginTop: 6 }}>{region.name}</h2>
              <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 4 }}>
                {region.operators.join(' · ')}
              </p>
              {region.coverageNote ? (
                <p style={{ fontSize: 12, color: '#9a3a0a', marginTop: 6 }}>{region.coverageNote}</p>
              ) : null}

              <div className="city-chip-grid" style={{ marginTop: 14 }}>
                {region.cities.map((city) => (
                  <Link
                    key={city.id}
                    href={buildCityPath(country.code, city.name)}
                    className="city-select-chip"
                  >
                    <span>{city.name}</span>
                    <span className="city-arrow" aria-hidden="true">
                      →
                    </span>
                  </Link>
                ))}
              </div>
            </section>
          ))}
        </div>

        {allCountries.length > 1 ? (
          <div className="doc-card" style={{ marginTop: 18 }}>
            <span className="eyebrow" style={{ marginBottom: 10 }}>
              OTHER COUNTRIES
            </span>
            <div className="city-chip-grid">
              {allCountries.map((c) => (
                <Link
                  key={c.slug}
                  href={`/${c.slug}`}
                  className={`city-select-chip ${c.slug === country.slug ? 'active' : ''}`}
                >
                  <CountryFlag country={c.code} width={18} height={12} />
                  <span>{c.name}</span>
                </Link>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </main>
  );
}
