'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import '@/i18n/config';
import { SUPPORTED_LANGUAGES, type SupportedLang } from '@/i18n/config';
import { CountryFlag } from './CountryFlag';
import { CloseIcon, MoonIcon, SunIcon } from './TransitIcons';

const GITHUB_URL = 'https://github.com/hha297/Interscope';

interface SiteFooterProps {
  siteTheme: 'light' | 'dark';
  onToggleTheme: () => void;
  langCode: SupportedLang;
  onSelectLanguage: (code: SupportedLang) => void;
  onOpenStoreNotice?: (store: 'app_store' | 'google_play') => void;
}

export function SiteFooter({
  siteTheme,
  onToggleTheme,
  langCode,
  onSelectLanguage,
  onOpenStoreNotice,
}: SiteFooterProps) {
  const { t } = useTranslation();
  const [langOpen, setLangOpen] = useState(false);
  const langRef = useRef<HTMLDivElement | null>(null);
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [localStoreNotice, setLocalStoreNotice] = useState<'app_store' | 'google_play' | null>(null);

  const currentLang =
    SUPPORTED_LANGUAGES.find((l) => l.code === langCode) ?? SUPPORTED_LANGUAGES[2]!;

  useEffect(() => {
    if (!langOpen) return;
    const onDown = (e: MouseEvent) => {
      if (langRef.current && !langRef.current.contains(e.target as Node)) {
        setLangOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLangOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [langOpen]);

  const handleStoreClick = (store: 'app_store' | 'google_play') => {
    if (onOpenStoreNotice) {
      onOpenStoreNotice(store);
    } else {
      setLocalStoreNotice(store);
    }
  };

  return (
    <>
      <footer className="lp-footer">
        <div className="lp-footer-inner">
          <div className="lp-footer-brand">
            <Link href="/" className="brand-mark">
              <img src="/logo-mark.png" alt="Interscope" className="brand-logo-img" width={28} height={28} />
              <span>Interscope</span>
            </Link>
            <p>{t('landing.footer.tagline')}</p>

            <div className="lp-footer-stores">
              <button
                type="button"
                className="lp-footer-store-btn"
                onClick={() => handleStoreClick('app_store')}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M16.9 12.6c0-2.1 1.7-3.1 1.8-3.2-1-1.4-2.5-1.6-3-1.7-1.3-.1-2.5.8-3.2.8-.7 0-1.7-.7-2.8-.7-1.4 0-2.8.8-3.5 2.1-1.5 2.6-.4 6.5 1.1 8.6.7 1 1.6 2.2 2.7 2.1 1.1 0 1.5-.7 2.8-.7 1.3 0 1.7.7 2.8.7 1.2 0 1.9-1 2.6-2.1.8-1.2 1.2-2.4 1.2-2.5-.1 0-2.5-1-2.5-3.8ZM14.8 6.4c.6-.7 1-1.7.9-2.7-.9 0-2 .6-2.6 1.3-.5.6-1 1.6-.9 2.6 1 .1 2-.5 2.6-1.2Z" />
                </svg>
                <span>
                  <small>{t('landing.mobile.appTop')}</small>
                  <strong>{t('landing.mobile.appMain')}</strong>
                </span>
              </button>

              <button
                type="button"
                className="lp-footer-store-btn"
                onClick={() => handleStoreClick('google_play')}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M3.6 2.3 14.3 12 3.6 21.7c-.4-.3-.6-.8-.6-1.4V3.7c0-.6.2-1.1.6-1.4Zm11.7 10.6 2.9 2.6-12.1 6.9 9.2-9.5Zm0-1.8L6.1 1.6l12.1 6.9-2.9 2.6Zm4-1.9 2.2 1.2c.9.5.9 1.9 0 2.4l-2.2 1.2-3.1-2.8 3.1-2Z" />
                </svg>
                <span>
                  <small>{t('landing.mobile.playTop')}</small>
                  <strong>{t('landing.mobile.playMain')}</strong>
                </span>
              </button>
            </div>
          </div>

          <div className="lp-footer-cols">
            <div>
              <h4>{t('shell.legalSupport')}</h4>
              <Link href="/terms">{t('shell.terms')}</Link>
              <Link href="/privacy">{t('shell.privacy')}</Link>
              <Link href="/terms#attribution">{t('shell.dataAttribution')}</Link>
              <Link href="/contact">{t('shell.support')}</Link>
            </div>
            <div>
              <h4>{t('shell.developers')}</h4>
              <Link href="/api">{t('shell.apiDocs')}</Link>
              <Link href="/api/keys">{t('shell.apiKeys')}</Link>
              <a href={GITHUB_URL} target="_blank" rel="noreferrer">
                GitHub <span className="arrow-up-right" aria-hidden="true">↗</span>
              </a>
              <a href={`${GITHUB_URL}/issues`} target="_blank" rel="noreferrer">
                {t('landing.contribute.issuesCta')} <span className="arrow-up-right" aria-hidden="true">↗</span>
              </a>
            </div>
            <div className="lp-footer-contact-col">
              <h4>{t('shell.contactB2B')}</h4>
              <p className="lp-footer-contact-note">{t('shell.contactNote')}</p>
              <form
                className="lp-footer-email-form"
                noValidate
                onSubmit={(e) => {
                  e.preventDefault();
                  const trimmed = email.trim();
                  if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
                    setEmailError(t('shell.invalidEmail'));
                    return;
                  }
                  setEmailError(null);
                  window.location.href = `/contact?email=${encodeURIComponent(trimmed)}`;
                }}
              >
                <input
                  type="email"
                  className={`lp-footer-email-input ${emailError ? 'invalid' : ''}`}
                  placeholder={t('shell.emailPlaceholder')}
                  aria-label={t('shell.contactB2B')}
                  aria-invalid={Boolean(emailError)}
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (emailError) setEmailError(null);
                  }}
                />
                <button type="submit" className="lp-footer-email-btn" aria-label={t('shell.contactB2B')}>
                  <span className="arrow-right" aria-hidden="true">→</span>
                </button>
              </form>
              {emailError ? (
                <span className="lp-footer-email-error" role="alert">
                  {emailError}
                </span>
              ) : null}
            </div>
          </div>
        </div>

        <div className="lp-footer-bottom">
          <span className="lp-footer-copy">{t('shell.copyright')}</span>

          <div className="lp-footer-controls">
            <button
              type="button"
              className="lp-footer-theme-btn"
              aria-label={siteTheme === 'dark' ? t('lightTheme') : t('darkTheme')}
              onClick={onToggleTheme}
            >
              {siteTheme === 'dark' ? <SunIcon size={14} /> : <MoonIcon size={14} />}
              <span>{siteTheme === 'dark' ? t('shell.light') : t('shell.dark')}</span>
            </button>

            <div className="lang-dropdown-shell" ref={langRef}>
              <button
                type="button"
                className={`lang-trigger-btn ${langOpen ? 'open' : ''}`}
                style={{ height: 32, fontSize: 12 }}
                aria-haspopup="listbox"
                aria-expanded={langOpen}
                aria-label="Language"
                onClick={() => setLangOpen((v) => !v)}
              >
                <CountryFlag country={currentLang.country} width={16} height={11} />
                <span className="lang-trigger-label">{currentLang.label}</span>
                <span className={`lang-chevron ${langOpen ? 'up' : ''}`} aria-hidden="true">
                  ▾
                </span>
              </button>

              {langOpen ? (
                <div className="lang-dropdown-menu lang-dropdown-up" role="listbox" aria-label="Select language">
                  {SUPPORTED_LANGUAGES.map((lang) => {
                    const active = currentLang.code === lang.code;
                    return (
                      <button
                        key={lang.code}
                        type="button"
                        role="option"
                        aria-selected={active}
                        className={`lang-option-item ${active ? 'active' : ''}`}
                        onClick={() => {
                          setLangOpen(false);
                          onSelectLanguage(lang.code);
                        }}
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
      </footer>

      {!onOpenStoreNotice && localStoreNotice ? (
        <div
          className="city-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={t('landing.mobile.noticeTitle')}
          onClick={(e) => {
            if (e.target === e.currentTarget) setLocalStoreNotice(null);
          }}
        >
          <div className="city-modal-card" style={{ maxWidth: 440 }}>
            <div className="city-modal-header">
              <div>
                <span className="eyebrow">
                  <span className="eyebrow-dot" />
                  {localStoreNotice === 'google_play' ? 'GOOGLE PLAY' : 'APP STORE'}
                </span>
                <h2 className="city-modal-title" style={{ fontSize: 26 }}>
                  {t('landing.mobile.noticeTitle')}
                </h2>
              </div>
              <button
                type="button"
                className="inspector-close-btn"
                aria-label={t('landing.mobile.close')}
                onClick={() => setLocalStoreNotice(null)}
              >
                <CloseIcon size={15} />
              </button>
            </div>
            <p style={{ fontSize: 14.5, color: '#565656', lineHeight: 1.55 }}>
              {t('landing.mobile.noticeBody')}
            </p>
            <div className="city-modal-footer" style={{ justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="pill-btn-secondary"
                style={{ height: 40 }}
                onClick={() => setLocalStoreNotice(null)}
              >
                {t('landing.mobile.close')}
              </button>
              <Link
                href="/fi/helsinki"
                className="pill-btn-primary"
                style={{ flex: 'none', height: 40, padding: '0 20px' }}
                onClick={() => setLocalStoreNotice(null)}
              >
                {t('landing.mobile.noticeAction')}
              </Link>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
