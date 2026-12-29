'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import '@/i18n/config';
import { SUPPORTED_LANGUAGES, type SupportedLang } from '@/i18n/config';
import { translateCityName, translateCountryName } from '@/lib/catalogI18n';
import { buildCityPath, type CountrySummary } from '@/lib/locations';
import { useSiteTheme } from '@/lib/siteTheme';
import { CountryFlag } from './CountryFlag';
import { FaqSection } from './FaqSection';
import { LandingMapPreview, PREVIEW_CITIES } from './LandingMapPreview';
import { SiteFooter } from './SiteFooter';
import { CloseIcon, MoonIcon, SunIcon } from './TransitIcons';

interface LandingPageProps {
  countries: CountrySummary[];
  totalRegions: number;
  totalCities: number;
}

const LANG_STORAGE_KEY = 'interscope.language.v1';
const GITHUB_URL = 'https://github.com/hha297/Interscope';

export function LandingPage({ countries, totalRegions, totalCities }: LandingPageProps) {
  const { t, i18n } = useTranslation();
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const langMenuRef = useRef<HTMLDivElement | null>(null);
  const [previewIdx, setPreviewIdx] = useState(0);
  const [previewStatus, setPreviewStatus] = useState({ connected: false, count: 0 });
  const [storeNotice, setStoreNotice] = useState<'google_play' | 'app_store' | null>(null);
  const [primaryMapHref, setPrimaryMapHref] = useState('/fi/helsinki');
  const { siteTheme, toggleSiteTheme } = useSiteTheme();

  useEffect(() => {
    try {
      const savedLang = window.localStorage.getItem(LANG_STORAGE_KEY) as SupportedLang | null;
      if (savedLang && SUPPORTED_LANGUAGES.some((l) => l.code === savedLang)) {
        void i18n.changeLanguage(savedLang);
      }
      const savedLocRaw = window.localStorage.getItem('interscope.selectedLocation.v1');
      if (savedLocRaw) {
        const parsed = JSON.parse(savedLocRaw) as { country?: string; cityName?: string };
        if (parsed.country && parsed.cityName) {
          setPrimaryMapHref(buildCityPath(parsed.country, parsed.cityName));
        }
      }
    } catch {
      // Ignore storage errors
    }
  }, [i18n]);

  useEffect(() => {
    if (!langMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (langMenuRef.current && !langMenuRef.current.contains(e.target as Node)) {
        setLangMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLangMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [langMenuOpen]);

  const langCode = (
    SUPPORTED_LANGUAGES.some((l) => l.code === i18n.language) ? i18n.language : 'en'
  ) as SupportedLang;
  const currentLang =
    SUPPORTED_LANGUAGES.find((l) => l.code === langCode) ?? SUPPORTED_LANGUAGES[2]!;
  const featureItems = useMemo(
    () =>
      (t('landing.features.items', { returnObjects: true }) as Array<{
        title: string;
        body: string;
      }>) ?? [],
    [t, langCode],
  );
  const copy = {
    nav: {
      features: t('landing.nav.features'),
      coverage: t('landing.nav.coverage'),
      api: t('landing.nav.api'),
      mobile: t('landing.nav.mobile'),
      openMap: t('landing.nav.openMap'),
    },
    hero: {
      eyebrow: t('landing.hero.eyebrow'),
      title: t('landing.hero.title'),
      subtitle: t('landing.hero.subtitle'),
      primaryCta: t('landing.hero.primaryCta'),
      secondaryCta: t('landing.hero.secondaryCta'),
      disclaimer: t('landing.hero.disclaimer'),
    },
    preview: {
      liveLabel: t('landing.preview.liveLabel'),
      connecting: t('landing.preview.connecting'),
      openFull: t('landing.preview.openFull'),
      hint: t('landing.preview.hint'),
    },
    stats: {
      countries: t('landing.stats.countries'),
      regions: t('landing.stats.regions'),
      cities: t('landing.stats.cities'),
      modes: t('landing.stats.modes'),
    },
    features: {
      eyebrow: t('landing.features.eyebrow'),
      title: t('landing.features.title'),
      items: featureItems,
    },
    coverage: {
      eyebrow: t('landing.coverage.eyebrow'),
      title: t('landing.coverage.title'),
      subtitle: t('landing.coverage.subtitle'),
      viewAll: t('landing.coverage.viewAll'),
      regionOne: t('landing.coverage.regionOne'),
      regionOther: t('landing.coverage.regionOther'),
    },
    mobile: {
      inDev: t('landing.mobile.inDev'),
      title: t('landing.mobile.title'),
      subtitle: t('landing.mobile.subtitle'),
      playTop: t('landing.mobile.playTop'),
      playMain: t('landing.mobile.playMain'),
      appTop: t('landing.mobile.appTop'),
      appMain: t('landing.mobile.appMain'),
      noticeTitle: t('landing.mobile.noticeTitle'),
      noticeBody: t('landing.mobile.noticeBody'),
      noticeAction: t('landing.mobile.noticeAction'),
      close: t('landing.mobile.close'),
    },
    apiSection: {
      eyebrow: t('landing.apiSection.eyebrow'),
      title: t('landing.apiSection.title'),
      subtitle: t('landing.apiSection.subtitle'),
      cta: t('landing.apiSection.cta'),
    },
    contribute: {
      eyebrow: t('landing.contribute.eyebrow'),
      title: t('landing.contribute.title'),
      body: t('landing.contribute.body'),
      cta: t('landing.contribute.cta'),
      issuesCta: t('landing.contribute.issuesCta'),
    },
  };
  const activePreview = PREVIEW_CITIES[previewIdx] ?? PREVIEW_CITIES[0]!;

  const handleSelectLanguage = (code: SupportedLang) => {
    void i18n.changeLanguage(code);
    setLangMenuOpen(false);
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, code);
    } catch {
      // Ignore storage errors
    }
  };

  return (
    <div className="lp-root" data-site-theme={siteTheme}>
      {/* Subtle Ambient Hero Glow */}
      <div className="lp-ambient-bg" aria-hidden="true">
        <div className="lp-glow lp-glow-blue" />
        <div className="lp-glow lp-glow-orange" />
        <div className="lp-dot-grid" />
      </div>

      {/* Floating Editorial Navbar */}
      <header className="lp-header">
        <div className="lp-nav-pill">
          <div className="lp-nav-left">
            <Link href="/" className="brand-mark lp-nav-brand">
              <img src="/logo-mark.png" alt="Interscope" className="brand-logo-img" width={26} height={26} />
              <span>Interscope</span>
            </Link>
          </div>

          <nav className="lp-nav-links" aria-label="Landing navigation">
            <a href="#features" className="lp-nav-link">
              {copy.nav.features}
            </a>
            <a href="#coverage" className="lp-nav-link">
              {copy.nav.coverage}
            </a>
            <Link href="/api" className="lp-nav-link">
              {copy.nav.api}
            </Link>
            <a href="#mobile-app" className="lp-nav-link">
              {copy.nav.mobile}
            </a>
          </nav>

          <div className="lp-nav-right">
            <button
              type="button"
              className="lp-nav-ghost-icon"
              aria-label={siteTheme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              title={siteTheme === 'dark' ? 'Light mode' : 'Dark mode'}
              onClick={toggleSiteTheme}
            >
              {siteTheme === 'dark' ? <SunIcon size={16} /> : <MoonIcon size={15} />}
            </button>

            <div className="lang-dropdown-shell" ref={langMenuRef}>
              <button
                type="button"
                className={`lp-nav-lang-btn ${langMenuOpen ? 'open' : ''}`}
                aria-haspopup="listbox"
                aria-expanded={langMenuOpen}
                aria-label="Language"
                onClick={() => setLangMenuOpen((v) => !v)}
              >
                <CountryFlag country={currentLang.country} width={17} height={12} />
                <span className="lang-trigger-label">{currentLang.label}</span>
                <span className={`lang-chevron ${langMenuOpen ? 'up' : ''}`} aria-hidden="true">
                  ▾
                </span>
              </button>

              {langMenuOpen ? (
                <div className="lang-dropdown-menu" role="listbox" aria-label="Select language">
                  {SUPPORTED_LANGUAGES.map((lang) => {
                    const active = currentLang.code === lang.code;
                    return (
                      <button
                        key={lang.code}
                        type="button"
                        role="option"
                        aria-selected={active}
                        className={`lang-option-item ${active ? 'active' : ''}`}
                        onClick={() => handleSelectLanguage(lang.code)}
                      >
                        <CountryFlag country={lang.country} width={20} height={14} />
                        <span className="lang-option-label">{lang.label}</span>
                        {active ? (
                          <span className="lang-option-check" aria-hidden="true">
                            ✓
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>

            <span className="lp-nav-sep" aria-hidden="true" />

            <Link href={primaryMapHref} className="lp-btn-primary lp-nav-cta">
              <span>{copy.nav.openMap}</span>
              <span className="arrow-right" aria-hidden="true">→</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="lp-main">
        {/* Hero */}
        <section className="lp-hero">
          <div className="lp-eyebrow-pill">
            <span className="lp-pulse-dot" />
            <span>{copy.hero.eyebrow}</span>
          </div>

          <h1 className="lp-hero-title">{copy.hero.title}</h1>
          <p className="lp-hero-subtitle">{copy.hero.subtitle}</p>

          <div className="lp-hero-actions">
            <Link href={primaryMapHref} className="lp-btn-primary lp-btn-lg">
              <span>{copy.hero.primaryCta}</span>
              <span className="arrow-right" aria-hidden="true">→</span>
            </Link>
            <a href="#coverage" className="lp-btn-secondary lp-btn-lg">
              {copy.hero.secondaryCta}
            </a>
          </div>

          <p className="lp-hero-disclaimer">{copy.hero.disclaimer}</p>
        </section>

        {/* Interactive Live 3D Map Preview Frame */}
        <section className="lp-preview-section" aria-label="Live 3D map preview">
          <div className="lp-preview-card">
            <div className="lp-preview-topbar">
              <div className="lp-preview-status">
                <span className={`status-dot ${previewStatus.connected ? 'live' : 'offline'}`} />
                <CountryFlag country={activePreview.country} width={17} height={12} />
                <strong>
                  {activePreview.label} ·{' '}
                  {previewStatus.connected
                    ? `${copy.preview.liveLabel} ${previewStatus.count}`
                    : copy.preview.connecting}
                </strong>
              </div>

              <div className="lp-preview-tabs" role="tablist" aria-label="Preview cities">
                {PREVIEW_CITIES.map((city, idx) => (
                  <button
                    key={city.region}
                    type="button"
                    role="tab"
                    aria-selected={idx === previewIdx}
                    className={`lp-preview-tab ${idx === previewIdx ? 'active' : ''}`}
                    onClick={() => {
                      setPreviewIdx(idx);
                      setPreviewStatus({ connected: false, count: 0 });
                    }}
                  >
                    <CountryFlag country={city.country} width={16} height={11} />
                    <span>{city.label}</span>
                  </button>
                ))}
              </div>

              <Link href={activePreview.href} className="lp-preview-expand">
                <span>{copy.preview.openFull}</span>
                <span className="arrow-up-right" aria-hidden="true">↗</span>
              </Link>
            </div>

            <div className="lp-preview-stage">
              <LandingMapPreview
                activeCity={activePreview}
                siteTheme={siteTheme}
                onStatusChange={(connected, count) => setPreviewStatus({ connected, count })}
              />
            </div>

            <div className="lp-preview-foot">{copy.preview.hint}</div>
          </div>

          {/* Honest Live Catalog Metrics */}
          <div className="lp-stats-grid">
            <div className="lp-stat-item">
              <span className="lp-stat-value">{countries.length}</span>
              <span className="lp-stat-label">{copy.stats.countries}</span>
            </div>
            <div className="lp-stat-item">
              <span className="lp-stat-value">{totalRegions}</span>
              <span className="lp-stat-label">{copy.stats.regions}</span>
            </div>
            <div className="lp-stat-item">
              <span className="lp-stat-value">{totalCities}</span>
              <span className="lp-stat-label">{copy.stats.cities}</span>
            </div>
            <div className="lp-stat-item">
              <span className="lp-stat-value">5</span>
              <span className="lp-stat-label">{copy.stats.modes}</span>
            </div>
          </div>
        </section>

        {/* Features Bento Grid */}
        <section id="features" className="lp-section">
          <div className="lp-section-head">
            <span className="eyebrow">
              <span className="eyebrow-dot" />
              {copy.features.eyebrow}
            </span>
            <h2 className="lp-section-title">{copy.features.title}</h2>
          </div>

          <div className="lp-features-grid">
            {copy.features.items.map((item, idx) => (
              <article key={item.title} className="lp-feature-card">
                <span className="lp-feature-index">0{idx + 1}</span>
                <h3>{item.title}</h3>
                <p>{item.body}</p>
              </article>
            ))}
          </div>
        </section>

        {/* Live Coverage Directory */}
        <section id="coverage" className="lp-section">
          <div className="lp-section-head">
            <span className="eyebrow">
              <span className="eyebrow-dot" />
              {copy.coverage.eyebrow}
            </span>
            <h2 className="lp-section-title">{copy.coverage.title}</h2>
            <p className="lp-section-subtitle">{copy.coverage.subtitle}</p>
          </div>

          <div className="lp-coverage-bento">
            {[...countries]
              .sort((a, b) => b.regions.length - a.regions.length)
              .map((country, idx) => {
                const isFeatured = idx === 0 && countries.length >= 2;
                const uniqueCities = country.regions
                  .flatMap((r) => r.cities.map((c) => ({ ...c, regionId: r.id })))
                  .filter((c, i, arr) => arr.findIndex((x) => x.name === c.name) === i)
                  .slice(0, isFeatured ? 12 : 6);
                const uniqueOps = Array.from(
                  new Set(country.regions.flatMap((r) => r.operators)),
                );
                const opsSummary =
                  uniqueOps.length > 4
                    ? `${uniqueOps.slice(0, 4).join(' · ')} +${uniqueOps.length - 4}`
                    : uniqueOps.join(' · ');

                return (
                  <article
                    key={country.slug}
                    className={`lp-country-card ${isFeatured ? 'featured' : ''}`}
                  >
                    <div className="lp-country-head">
                      <div className="lp-country-title-row">
                        <span className="lp-country-flag-frame">
                          <CountryFlag country={country.code} width={30} height={20} />
                        </span>
                        <div className="lp-country-meta">
                          <div className="lp-country-name-row">
                            <h3>{translateCountryName(t, country.code, country.name)}</h3>
                            <span className="lp-country-count-badge">
                              {country.regions.length}{' '}
                              {country.regions.length === 1
                                ? copy.coverage.regionOne
                                : copy.coverage.regionOther}
                            </span>
                          </div>
                          {opsSummary ? (
                            <p className="lp-country-ops">{opsSummary}</p>
                          ) : null}
                        </div>
                      </div>

                      <Link href={`/${country.slug}`} className="lp-country-link">
                        <span>{copy.coverage.viewAll}</span>
                        <span className="arrow-right" aria-hidden="true">→</span>
                      </Link>
                    </div>

                    <div
                      className={`lp-city-grid ${isFeatured ? 'cols-4' : uniqueCities.length === 1 ? 'cols-1' : 'cols-2'}`}
                    >
                      {uniqueCities.map((city) => (
                        <Link
                          key={city.id}
                          href={buildCityPath(country.code, city.name)}
                          className="lp-city-tile"
                        >
                          <span className="lp-city-tile-name">
                            {translateCityName(t, city.id, city.regionId, city.name)}
                          </span>
                          <span className="lp-city-tile-arrow arrow-right" aria-hidden="true">
                            →
                          </span>
                        </Link>
                      ))}
                    </div>
                  </article>
                );
              })}
          </div>
        </section>

        {/* Mobile Apps (Google Play / App Store — In Development / Maintenance) */}
        <section id="mobile-app" className="lp-section">
          <div className="lp-mobile-card">
            <div className="lp-mobile-left">
              <div className="lp-mobile-badge">
                <span className="lp-pulse-dot amber" />
                <span>{copy.mobile.inDev}</span>
              </div>
              <h2 className="lp-mobile-title">{copy.mobile.title}</h2>
              <p className="lp-mobile-subtitle">{copy.mobile.subtitle}</p>

              <div className="lp-store-row">
                <button
                  type="button"
                  className="lp-store-btn"
                  onClick={() => setStoreNotice('google_play')}
                >
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <path d="M3.6 2.3 14.3 12 3.6 21.7c-.4-.3-.6-.8-.6-1.4V3.7c0-.6.2-1.1.6-1.4Zm11.7 10.6 2.9 2.6-12.1 6.9 9.2-9.5Zm0-1.8L6.1 1.6l12.1 6.9-2.9 2.6Zm4-1.9 2.2 1.2c.9.5.9 1.9 0 2.4l-2.2 1.2-3.1-2.8 3.1-2Z" />
                  </svg>
                  <span className="lp-store-text">
                    <small>{copy.mobile.playTop}</small>
                    <strong>{copy.mobile.playMain}</strong>
                  </span>
                </button>

                <button
                  type="button"
                  className="lp-store-btn"
                  onClick={() => setStoreNotice('app_store')}
                >
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <path d="M16.9 12.6c0-2.1 1.7-3.1 1.8-3.2-1-1.4-2.5-1.6-3-1.7-1.3-.1-2.5.8-3.2.8-.7 0-1.7-.7-2.8-.7-1.4 0-2.8.8-3.5 2.1-1.5 2.6-.4 6.5 1.1 8.6.7 1 1.6 2.2 2.7 2.1 1.1 0 1.5-.7 2.8-.7 1.3 0 1.7.7 2.8.7 1.2 0 1.9-1 2.6-2.1.8-1.2 1.2-2.4 1.2-2.5-.1 0-2.5-1-2.5-3.8ZM14.8 6.4c.6-.7 1-1.7.9-2.7-.9 0-2 .6-2.6 1.3-.5.6-1 1.6-.9 2.6 1 .1 2-.5 2.6-1.2Z" />
                  </svg>
                  <span className="lp-store-text">
                    <small>{copy.mobile.appTop}</small>
                    <strong>{copy.mobile.appMain}</strong>
                  </span>
                </button>
              </div>
            </div>

            <div className="lp-mobile-visual" aria-hidden="true">
              <div className="lp-phone-stage">
                <div className="lp-phone-glow" />
                <div className="lp-phone-mockup">
                  <div className="lp-phone-notch" />
                  <div className="lp-phone-map-dots">
                    <span className="lp-map-route" />
                    <span className="lp-map-dot bus" />
                    <span className="lp-map-dot tram" />
                    <span className="lp-map-dot metro" />
                  </div>
                  <img src="/logo-mark.png" alt="" width={54} height={54} className="lp-phone-logo" />
                  <div className="lp-phone-bar short" />
                  <div className="lp-phone-bar" />
                  <div className="lp-phone-chip-row">
                    <span className="chip-bus" />
                    <span className="chip-tram" />
                    <span className="chip-metro" />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Open-Source Contribution Callout */}
        <section id="contribute" className="lp-section">
          <div className="lp-contrib-card">
            <div className="lp-contrib-copy">
              <span className="eyebrow">
                <span className="eyebrow-dot" />
                {copy.contribute.eyebrow}
              </span>
              <h2 className="lp-contrib-title">
                {copy.contribute.title}
              </h2>
              <p className="lp-section-subtitle" style={{ marginTop: 8 }}>
                {copy.contribute.body}
              </p>
            </div>
            <div className="lp-contrib-actions">
              <a
                href={GITHUB_URL}
                target="_blank"
                rel="noreferrer"
                className="lp-btn-primary lp-btn-lg"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M12 2C6.48 2 2 6.58 2 12.23c0 4.52 2.87 8.35 6.84 9.7.5.1.68-.22.68-.49 0-.24-.01-.88-.01-1.73-2.78.62-3.37-1.37-3.37-1.37-.45-1.18-1.11-1.49-1.11-1.49-.91-.64.07-.63.07-.63 1 .07 1.53 1.06 1.53 1.06.89 1.57 2.34 1.12 2.91.85.09-.66.35-1.12.63-1.38-2.22-.26-4.56-1.14-4.56-5.06 0-1.12.39-2.03 1.03-2.75-.1-.26-.45-1.3.1-2.72 0 0 .84-.28 2.75 1.05A9.38 9.38 0 0 1 12 6.8c.85 0 1.71.12 2.51.35 1.91-1.33 2.75-1.05 2.75-1.05.55 1.42.2 2.46.1 2.72.64.72 1.03 1.63 1.03 2.75 0 3.93-2.34 4.8-4.57 5.05.36.32.68.94.68 1.9 0 1.37-.01 2.48-.01 2.81 0 .27.18.6.69.49A10.22 10.22 0 0 0 22 12.23C22 6.58 17.52 2 12 2Z" />
                </svg>
                <span>{copy.contribute.cta}</span>
              </a>
              <a
                href={`${GITHUB_URL}/issues`}
                target="_blank"
                rel="noreferrer"
                className="lp-btn-secondary lp-btn-lg"
              >
                <span>{copy.contribute.issuesCta}</span>
                <span className="arrow-up-right" aria-hidden="true">↗</span>
              </a>
            </div>
          </div>
        </section>

        {/* Developer API Strip */}
        <section className="lp-section">
          <div className="lp-api-card">
            <div className="lp-api-copy">
              <span className="eyebrow">
                <span className="eyebrow-dot" />
                {copy.apiSection.eyebrow}
              </span>
              <h2 className="lp-section-title" style={{ marginTop: 8 }}>
                {copy.apiSection.title}
              </h2>
              <p className="lp-section-subtitle" style={{ marginTop: 8 }}>
                {copy.apiSection.subtitle}
              </p>
              <Link href="/api" className="lp-btn-primary" style={{ marginTop: 18 }}>
                <span>{copy.apiSection.cta}</span>
                <span className="arrow-right" aria-hidden="true">→</span>
              </Link>
            </div>
            <div className="lp-api-code-shell">
              <div className="lp-api-code-head">
                <span className="lp-code-dots" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </span>
                <span className="lp-code-method">GET</span>
                <span className="lp-code-label">REST · JSON</span>
              </div>
              <pre className="lp-api-code">
                <code>
                  <span className="tok-path">/api/v1/vehicles</span>
                  {'\n  '}
                  <span className="tok-punct">?</span>
                  <span className="tok-key">country</span>
                  <span className="tok-punct">=</span>
                  <span className="tok-val">FI</span>
                  {'\n  '}
                  <span className="tok-punct">&amp;</span>
                  <span className="tok-key">modes</span>
                  <span className="tok-punct">=</span>
                  <span className="tok-val">bus,tram</span>
                  {'\n  '}
                  <span className="tok-punct">&amp;</span>
                  <span className="tok-key">status</span>
                  <span className="tok-punct">=</span>
                  <span className="tok-val">live</span>
                  {'\n  '}
                  <span className="tok-punct">&amp;</span>
                  <span className="tok-key">sort</span>
                  <span className="tok-punct">=</span>
                  <span className="tok-val">delay</span>
                  <span className="tok-punct">&amp;</span>
                  <span className="tok-key">order</span>
                  <span className="tok-punct">=</span>
                  <span className="tok-val">desc</span>
                  {'\n  '}
                  <span className="tok-punct">&amp;</span>
                  <span className="tok-key">limit</span>
                  <span className="tok-punct">=</span>
                  <span className="tok-num">50</span>
                </code>
              </pre>
            </div>
          </div>
        </section>

        {/* Frequently Asked Questions */}
        <FaqSection />
      </main>

      <SiteFooter
        siteTheme={siteTheme}
        onToggleTheme={toggleSiteTheme}
        langCode={langCode}
        onSelectLanguage={handleSelectLanguage}
        onOpenStoreNotice={setStoreNotice}
      />

      {/* Store Maintenance / In-Development Notice Modal */}
      {storeNotice ? (
        <div
          className="city-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={copy.mobile.noticeTitle}
          onClick={(e) => {
            if (e.target === e.currentTarget) setStoreNotice(null);
          }}
        >
          <div className="city-modal-card" style={{ maxWidth: 440 }}>
            <div className="city-modal-header">
              <div>
                <span className="eyebrow">
                  <span className="eyebrow-dot" />
                  {storeNotice === 'google_play' ? 'GOOGLE PLAY' : 'APP STORE'}
                </span>
                <h2 className="city-modal-title" style={{ fontSize: 26 }}>
                  {copy.mobile.noticeTitle}
                </h2>
              </div>
              <button
                type="button"
                className="inspector-close-btn"
                aria-label={copy.mobile.close}
                onClick={() => setStoreNotice(null)}
              >
                <CloseIcon size={15} />
              </button>
            </div>
            <p style={{ fontSize: 14.5, color: '#565656', lineHeight: 1.55 }}>
              {copy.mobile.noticeBody}
            </p>
            <div className="city-modal-footer" style={{ justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="pill-btn-secondary"
                style={{ height: 40 }}
                onClick={() => setStoreNotice(null)}
              >
                {copy.mobile.close}
              </button>
              <Link
                href={primaryMapHref}
                className="pill-btn-primary"
                style={{ flex: 'none', height: 40, padding: '0 20px' }}
                onClick={() => setStoreNotice(null)}
              >
                {copy.mobile.noticeAction}
              </Link>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
