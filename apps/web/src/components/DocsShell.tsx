'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import '@/i18n/config';
import { SUPPORTED_LANGUAGES, type SupportedLang } from '@/i18n/config';
import { useSiteTheme } from '@/lib/siteTheme';
import { CountryFlag } from './CountryFlag';
import { SiteFooter } from './SiteFooter';
import { MoonIcon, SunIcon } from './TransitIcons';

const LANG_STORAGE_KEY = 'interscope.language.v1';

interface DocsShellProps {
  sectionKey?: 'terms' | 'privacy' | 'contact' | 'api' | 'keys';
  sectionLabel?: string;
  compact?: boolean;
  children: ReactNode;
}

export function DocsShell({
  sectionKey,
  sectionLabel,
  compact = false,
  children,
}: DocsShellProps) {
  const { t, i18n } = useTranslation();
  const { siteTheme, toggleSiteTheme } = useSiteTheme();
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const langMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    try {
      const savedLang = window.localStorage.getItem(LANG_STORAGE_KEY) as SupportedLang | null;
      if (savedLang && SUPPORTED_LANGUAGES.some((l) => l.code === savedLang)) {
        void i18n.changeLanguage(savedLang);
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
      if (e.key === 'Escape') setLangMenuOpen(false);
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

  const handleSelectLanguage = (code: SupportedLang) => {
    void i18n.changeLanguage(code);
    setLangMenuOpen(false);
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, code);
    } catch {
      // Ignore storage errors
    }
  };

  const resolvedSection = sectionKey ? t(`shell.sections.${sectionKey}`) : (sectionLabel ?? '');

  return (
    <div className="docs-shell lp-root" data-site-theme={siteTheme}>
      <header className="docs-topbar">
        <div className="docs-topbar-inner">
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <Link href="/" className="brand-mark">
              <img src="/logo-mark.png" alt="Interscope" className="brand-logo-img" width={26} height={26} />
              <span>Interscope</span>
            </Link>
            <span className="nav-divider" />
            <span className="docs-topbar-section">{resolvedSection}</span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button
              type="button"
              className="lp-nav-ghost-icon"
              aria-label={siteTheme === 'dark' ? t('lightTheme') : t('darkTheme')}
              title={siteTheme === 'dark' ? t('shell.light') : t('shell.dark')}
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
          </div>
        </div>
      </header>

      <main className="docs-main-body">
        <div className={`docs-back-row ${compact ? 'compact' : ''}`}>
          <Link href="/" className="docs-back-link">
            <span className="arrow-left" aria-hidden="true">←</span>
            <span>{t('shell.backToHome')}</span>
          </Link>
        </div>
        {children}
      </main>

      <SiteFooter
        siteTheme={siteTheme}
        onToggleTheme={toggleSiteTheme}
        langCode={langCode}
        onSelectLanguage={handleSelectLanguage}
      />
    </div>
  );
}
