'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import '@/i18n/config';
import {
  translateAdminArea,
  translateCityName,
  translateCountryName,
  translateCoverageNote,
  translateRegionName,
} from '@/lib/catalogI18n';
import { buildCityPath, type CountrySummary } from '@/lib/locations';
import { CountryFlag } from './CountryFlag';
import { CloseIcon, SearchIcon } from './TransitIcons';

interface CountryDirectoryContentProps {
  country: CountrySummary;
  allCountries: CountrySummary[];
}

interface DirectoryCardGroup {
  key: string;
  adminArea: string;
  regions: CountrySummary['regions'];
  isMerged: boolean;
}

export function CountryDirectoryContent({
  country,
  allCountries,
}: CountryDirectoryContentProps) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');

  const groupedCards = useMemo<DirectoryCardGroup[]>(() => {
    const q = query.trim().toLowerCase();
    const filtered = !q
      ? country.regions
      : country.regions.filter((r) =>
          [
            translateRegionName(t, r.id, r.name),
            r.name,
            translateAdminArea(t, r.adminArea),
            r.adminArea,
            ...r.operators,
            ...r.cities.flatMap((c) => [translateCityName(t, c.id, r.id, c.name), c.name]),
          ]
            .join(' ')
            .toLowerCase()
            .includes(q),
        );

    const byArea = new Map<string, CountrySummary['regions']>();
    for (const region of filtered) {
      const list = byArea.get(region.adminArea);
      if (list) list.push(region);
      else byArea.set(region.adminArea, [region]);
    }

    return Array.from(byArea.entries()).map(([adminArea, regs]) => ({
      key: regs.length === 1 ? regs[0]!.id : `area:${adminArea}`,
      adminArea,
      regions: regs,
      isMerged: regs.length > 1,
    }));
  }, [country.regions, query, t]);

  const subtitle =
    country.regions.length === 1
      ? t('countryDir.subtitle_one', { count: country.regions.length })
      : t('countryDir.subtitle_other', { count: country.regions.length });

  return (
    <div className="country-dir-wrap">
      {/* Header Card */}
      <section className="country-dir-hero">
        <div className="country-dir-title-block">
          <span className="lp-country-flag-frame">
            <CountryFlag country={country.code} width={44} height={30} />
          </span>
          <div>
            <span className="eyebrow">
              <span className="eyebrow-dot" />
              {t('countryDir.eyebrow')}
            </span>
            <h1 className="country-dir-h1">
              {translateCountryName(t, country.code, country.name)}
            </h1>
            <p className="country-dir-sub">{subtitle}</p>
          </div>
        </div>

        <div className="country-dir-search-wrap">
          <SearchIcon size={16} />
          <input
            type="text"
            className="country-dir-search-input"
            placeholder={t('countryDir.searchPlaceholder')}
            aria-label={t('countryDir.searchPlaceholder')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {query ? (
            <button
              type="button"
              className="search-clear-btn"
              aria-label={t('viewerAria.clearSearch')}
              onClick={() => setQuery('')}
            >
              <CloseIcon size={12} />
            </button>
          ) : null}
        </div>
      </section>

      {/* Regions Grid (groups separate local feeds sharing the same admin area into one card) */}
      {groupedCards.length === 0 ? (
        <div className="country-dir-empty">{t('countryDir.noResults')}</div>
      ) : (
        <div className="country-dir-grid">
          {groupedCards.map((group) => {
            const single = group.regions[0]!;
            const hasSimulated = group.regions.some((r) => r.simulated);
            const hasPartial = group.regions.some((r) => r.coverage === 'partial');
            const badgeKind = hasSimulated || hasPartial ? 'partial' : 'live';
            const badgeLabel = hasSimulated
              ? t('countryDir.simulated')
              : hasPartial
                ? t('countryDir.partial')
                : t('countryDir.live');

            const displayArea = translateAdminArea(t, group.adminArea);
            const title = group.isMerged
              ? displayArea
              : translateRegionName(t, single.id, single.name);
            const uniqueOps = Array.from(new Set(group.regions.flatMap((r) => r.operators)));
            const notes = group.regions
              .map((r) => translateCoverageNote(t, r.id, r.coverageNote))
              .filter((n): n is string => Boolean(n));
            const cityEntries = group.regions.flatMap((r) =>
              r.cities.map((city) => ({ region: r, city })),
            );
            const totalTiles = cityEntries.length;

            return (
              <section key={group.key} className="country-dir-card">
                <div className="country-dir-card-head">
                  <span className="country-dir-area">{displayArea}</span>
                  <span className={`coverage-chip ${badgeKind}`}>{badgeLabel}</span>
                </div>

                <div>
                  <h2 className="country-dir-card-title">{title}</h2>
                  <p className="country-dir-card-ops">{uniqueOps.join(' · ')}</p>
                  {notes.map((note, idx) => (
                    <p key={idx} className="country-dir-card-note">
                      {note}
                    </p>
                  ))}
                </div>

                <div className={`lp-city-grid ${totalTiles === 1 ? 'cols-1' : 'cols-2'}`}>
                  {cityEntries.map(({ region, city }) => (
                    <Link
                      key={`${region.id}:${city.id}`}
                      href={buildCityPath(country.code, city.name)}
                      className="lp-city-tile"
                    >
                      <span className="lp-city-tile-name">
                        {translateCityName(t, city.id, region.id, city.name)}
                      </span>
                      <span className="lp-city-tile-arrow arrow-right" aria-hidden="true">
                        →
                      </span>
                    </Link>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* Other Countries Switcher */}
      {allCountries.length > 1 ? (
        <section className="country-dir-others">
          <span className="eyebrow" style={{ marginBottom: 12 }}>
            <span className="eyebrow-dot" />
            {t('countryDir.otherCountries')}
          </span>
          <div className="country-dir-others-row">
            {allCountries.map((c) => {
              const active = c.slug === country.slug;
              return (
                <Link
                  key={c.slug}
                  href={`/${c.slug}`}
                  className={`country-other-pill ${active ? 'active' : ''}`}
                >
                  <CountryFlag country={c.code} width={18} height={12} />
                  <span>{translateCountryName(t, c.code, c.name)}</span>
                </Link>
              );
            })}
          </div>
        </section>
      ) : null}
    </div>
  );
}
