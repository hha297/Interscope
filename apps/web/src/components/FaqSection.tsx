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
  const [openIds, setOpenIds] = useState<Set<string>>(() => new Set(['why-created']));
  const [devExpanded, setDevExpanded] = useState(false);

  const rawItems = t('faq.items', { returnObjects: true });
  const items: FaqItem[] = Array.isArray(rawItems) ? (rawItems as FaqItem[]) : [];

  const toggleItem = (id: string) => {
    setOpenIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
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

      {/* Clean Accordion List */}
      <div className="faq-list">
        {items.map((item) => {
          const isOpen = openIds.has(item.id);
          const panelId = `faq-panel-${item.id}`;
          const btnId = `faq-btn-${item.id}`;
          const isDevItem = item.id === 'developers-contribute';

          return (
            <article key={item.id} className={`faq-item ${isOpen ? 'open' : ''}`}>
              <h3 className="faq-q-heading">
                <button
                  id={btnId}
                  type="button"
                  className="faq-trigger"
                  aria-expanded={isOpen}
                  aria-controls={panelId}
                  onClick={() => toggleItem(item.id)}
                >
                  <span className="faq-q-title">{item.q}</span>
                  <span className={`faq-chevron ${isOpen ? 'open' : ''}`} aria-hidden="true">
                    +
                  </span>
                </button>
              </h3>

              <div
                id={panelId}
                role="region"
                aria-labelledby={btnId}
                className={`faq-panel ${isOpen ? 'open' : ''}`}
              >
                <div className="faq-panel-inner">
                  <p className="faq-answer">{item.a}</p>

                  {isDevItem ? (
                    <div className="faq-dev-wrap">
                      <button
                        type="button"
                        className="faq-dev-toggle"
                        aria-expanded={devExpanded}
                        onClick={() => setDevExpanded((v) => !v)}
                      >
                        <span>{devExpanded ? t('faq.devPanelHide') : t('faq.devPanelShow')}</span>
                        <span aria-hidden="true">{devExpanded ? '−' : '+'}</span>
                      </button>

                      {devExpanded ? (
                        <div className="faq-dev-grid">
                          <div className="faq-dev-card">
                            <h4>{t('faq.devContributeTitle')}</h4>
                            <p>{t('faq.devContributeBody')}</p>
                            <div className="faq-dev-links">
                              <a href={GITHUB_URL} target="_blank" rel="noreferrer">
                                GitHub ↗
                              </a>
                              <a href={`${GITHUB_URL}/issues`} target="_blank" rel="noreferrer">
                                Issues ↗
                              </a>
                            </div>
                          </div>
                          <div className="faq-dev-card">
                            <h4>{t('faq.devApiTitle')}</h4>
                            <p>{t('faq.devApiBody')}</p>
                            <pre className="faq-dev-code">
                              <code>GET /api/v1/vehicles?country=FI&amp;modes=bus,tram&amp;limit=50</code>
                            </pre>
                            <div className="faq-dev-links">
                              <Link href="/api">{t('shell.apiDocs')} →</Link>
                              <Link href="/api/keys">{t('shell.apiKeys')} →</Link>
                            </div>
                          </div>
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
