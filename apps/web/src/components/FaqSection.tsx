'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import '@/i18n/config';

const GITHUB_URL = 'https://github.com/hha297/Interscope';

interface FaqItem {
  id: string;
  category: 'product' | 'data' | 'privacy' | 'developers';
  q: string;
  a: string;
}

export function FaqSection() {
  const { t } = useTranslation();
  const [openId, setOpenId] = useState<string | null>('why-created');
  const [devExpanded, setDevExpanded] = useState(false);

  const rawItems = t('faq.items', { returnObjects: true });
  const items: FaqItem[] = Array.isArray(rawItems) ? (rawItems as FaqItem[]) : [];

  const toggleItem = (id: string) => {
    setOpenId((prev) => (prev === id ? null : id));
  };

  return (
    <section id="faq" className="lp-section">
      <div className="lp-section-head">
        <span className="eyebrow">
          <span className="eyebrow-dot" />
          {t('faq.eyebrow')}
        </span>
        <h2 className="lp-section-title">{t('faq.title')}</h2>
        <p className="lp-section-subtitle">{t('faq.subtitle')}</p>
      </div>

      {/* Single-Open Numbered Accordion with Accent Glow & Smooth Motion */}
      <div className="flex flex-col gap-3">
        {items.map((item, idx) => {
          const num = String(idx + 1).padStart(2, '0');
          const isOpen = openId === item.id;
          const panelId = `faq-panel-${item.id}`;
          const btnId = `faq-btn-${item.id}`;
          const isDevItem = item.id === 'developers-contribute';

          return (
            <article
              key={item.id}
              className={`group relative rounded-[20px] border bg-[var(--surface-card)] overflow-hidden transition-all duration-300 ease-out ${
                isOpen
                  ? 'border-[#f37338]/55 shadow-[0_16px_42px_-16px_rgba(243,115,56,0.32)]'
                  : 'border-[var(--hairline)] hover:border-[#f37338]/35 hover:-translate-y-[1px] hover:shadow-[0_10px_28px_-14px_rgba(0,0,0,0.16)]'
              }`}
            >
              {/* Subtle ambient gradient wash when active */}
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute inset-0 bg-gradient-to-br from-[#f37338]/[0.08] via-[#ff9d5c]/[0.02] to-transparent transition-opacity duration-300 ${
                  isOpen ? 'opacity-100' : 'opacity-0 group-hover:opacity-60'
                }`}
              />

              {/* Animated left orange accent rail */}
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute left-0 top-0 bottom-0 w-1 bg-gradient-to-b from-[#f37338] via-[#ff8c42] to-[#cf4500] transition-all duration-300 origin-center ${
                  isOpen ? 'scale-y-100 opacity-100' : 'scale-y-0 opacity-0'
                }`}
              />

              <h3 className="relative m-0">
                <button
                  id={btnId}
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={panelId}
                  onClick={() => toggleItem(item.id)}
                  className="w-full flex items-center justify-between gap-4 px-5 sm:px-6 py-5 border-0 bg-transparent text-left font-[inherit] cursor-pointer focus-visible:outline-2 focus-visible:outline-[#f37338] focus-visible:-outline-offset-2"
                >
                  <div className="flex items-center gap-4 min-w-0">
                    <span
                      className={`w-10 h-10 rounded-xl inline-flex items-center justify-center text-[13.5px] font-bold tabular-nums shrink-0 transition-all duration-300 ${
                        isOpen
                          ? 'bg-gradient-to-br from-[#f37338] to-[#cf4500] text-white shadow-[0_6px_16px_-4px_rgba(243,115,56,0.55)] scale-105'
                          : 'bg-[var(--surface-subtle)] border border-[var(--hairline)] text-[var(--text-secondary)] group-hover:border-[#f37338]/40 group-hover:text-[#f37338]'
                      }`}
                    >
                      {num}
                    </span>

                    <span
                      className={`text-[clamp(17px,1.75vw,21px)] font-semibold tracking-[-0.02em] leading-[1.3] transition-colors duration-200 ${
                        isOpen
                          ? 'text-[var(--text-primary)]'
                          : 'text-[var(--text-primary)] group-hover:text-[#cf4500] dark:group-hover:text-[#ff9d5c]'
                      }`}
                    >
                      {item.q}
                    </span>
                  </div>

                  <span
                    aria-hidden="true"
                    className={`w-8 h-8 rounded-full inline-flex items-center justify-center text-lg font-medium shrink-0 transition-all duration-300 ${
                      isOpen
                        ? 'rotate-45 bg-[#f37338] text-white shadow-[0_4px_14px_-2px_rgba(243,115,56,0.55)]'
                        : 'border border-[var(--hairline)] text-[var(--text-secondary)] group-hover:border-[#f37338]/50 group-hover:text-[#f37338]'
                    }`}
                  >
                    +
                  </span>
                </button>
              </h3>

              <div
                id={panelId}
                role="region"
                aria-labelledby={btnId}
                className={`relative faq-panel ${isOpen ? 'open' : ''}`}
              >
                <div className="faq-panel-inner px-5 sm:px-6 pl-[76px] sm:pl-[80px]">
                  <div
                    className={`transition-all duration-300 ease-out ${
                      isOpen
                        ? 'pb-6 opacity-100 translate-y-0'
                        : 'pb-0 opacity-0 -translate-y-1.5'
                    }`}
                  >
                    <p className="m-0 text-[15px] leading-[1.68] text-[var(--text-secondary)]">
                      {item.a}
                    </p>

                    {isDevItem ? (
                      <div className="mt-4">
                        <button
                          type="button"
                          aria-expanded={devExpanded}
                          onClick={() => setDevExpanded((v) => !v)}
                          className="inline-flex items-center gap-2 px-4 py-2 rounded-full border border-[#f37338]/35 bg-[#f37338]/[0.08] text-[var(--text-primary)] font-[inherit] text-[13px] font-semibold cursor-pointer hover:bg-[#f37338] hover:text-white hover:border-[#f37338] transition-all duration-200"
                        >
                          <span>{devExpanded ? t('faq.devPanelHide') : t('faq.devPanelShow')}</span>
                          <span aria-hidden="true">{devExpanded ? '−' : '+'}</span>
                        </button>

                        {devExpanded ? (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3.5">
                            <div className="p-4 rounded-[14px] border border-[var(--hairline)] bg-[var(--surface-subtle)] flex flex-col gap-2 hover:border-[#f37338]/40 transition-colors">
                              <h4 className="m-0 text-[14.5px] font-bold text-[var(--text-primary)]">
                                {t('faq.devContributeTitle')}
                              </h4>
                              <p className="m-0 text-[13.5px] leading-[1.5] text-[var(--text-secondary)]">
                                {t('faq.devContributeBody')}
                              </p>
                              <div className="flex flex-wrap gap-3.5 text-[13px] font-semibold pt-1">
                                <a
                                  href={GITHUB_URL}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="text-[#f37338] no-underline hover:underline"
                                >
                                  GitHub ↗
                                </a>
                                <a
                                  href={`${GITHUB_URL}/issues`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="text-[#f37338] no-underline hover:underline"
                                >
                                  Issues ↗
                                </a>
                              </div>
                            </div>
                            <div className="p-4 rounded-[14px] border border-[var(--hairline)] bg-[var(--surface-subtle)] flex flex-col gap-2 hover:border-[#f37338]/40 transition-colors">
                              <h4 className="m-0 text-[14.5px] font-bold text-[var(--text-primary)]">
                                {t('faq.devApiTitle')}
                              </h4>
                              <p className="m-0 text-[13.5px] leading-[1.5] text-[var(--text-secondary)]">
                                {t('faq.devApiBody')}
                              </p>
                              <pre className="m-0 px-3 py-2 rounded-[10px] bg-slate-900/85 text-slate-100 text-xs overflow-x-auto">
                                <code>GET /api/v1/vehicles?country=FI&amp;modes=bus,tram&amp;limit=50</code>
                              </pre>
                              <div className="flex flex-wrap gap-3.5 text-[13px] font-semibold pt-1">
                                <Link href="/api" className="text-[#f37338] no-underline hover:underline">
                                  {t('shell.apiDocs')} →
                                </Link>
                                <Link href="/api/keys" className="text-[#f37338] no-underline hover:underline">
                                  {t('shell.apiKeys')} →
                                </Link>
                              </div>
                            </div>
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
