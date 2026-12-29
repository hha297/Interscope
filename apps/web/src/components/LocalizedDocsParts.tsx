'use client';

import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import '@/i18n/config';

export interface LocalizedTocItem {
  id: string;
  key: string;
}

export function LocalizedDocsSidebar({
  items,
  dateKey,
  noteKey,
}: {
  items: readonly LocalizedTocItem[];
  dateKey: string;
  noteKey?: string;
}) {
  const { t } = useTranslation();

  return (
    <aside className="docs-sidebar" aria-label={t('shell.onThisPage')}>
      <div className="docs-sidebar-card">
        <span className="eyebrow" style={{ marginBottom: 8 }}>
          <span className="eyebrow-dot" />
          {t('shell.onThisPage')}
        </span>
        <nav className="docs-toc">
          {items.map((item) => (
            <a key={item.id} href={`#${item.id}`} className="docs-toc-link">
              {t(item.key)}
            </a>
          ))}
        </nav>
        <div className="docs-sidebar-note">
          <strong>{t('shell.lastUpdated')}</strong> {t(dateKey)}
          <p style={{ marginTop: 6 }}>
            {noteKey ? (
              t(noteKey)
            ) : (
              <>
                {t('shell.questionsContact')}{' '}
                <a href="mailto:interscope.map@gmail.com">interscope.map@gmail.com</a>.
              </>
            )}
          </p>
        </div>
      </div>
    </aside>
  );
}

export function LocalizedLegalIntro({
  namespace,
  showB2BLink = false,
}: {
  namespace: 'terms' | 'privacy';
  showB2BLink?: boolean;
}) {
  const { t } = useTranslation();

  return (
    <section id={namespace === 'terms' ? 'acceptance' : 'controller'} className="docs-section">
      <span className="eyebrow">
        <span className="eyebrow-dot" />
        {t(`${namespace}.eyebrow`)}
      </span>
      <h1 className="docs-h1">{t(`${namespace}.title`)}</h1>
      <p className="docs-lead">{t(`${namespace}.lead`)}</p>
      {namespace === 'terms' ? (
        <p>
          {t('terms.notice')}{' '}
          {showB2BLink ? (
            <Link href="/contact" style={{ color: '#007AC9', fontWeight: 600 }}>
              {t('terms.b2bLink')}
            </Link>
          ) : null}
        </p>
      ) : (
        <p>
          <strong>interscope.map@gmail.com</strong> — {t('privacy.note')}
        </p>
      )}
    </section>
  );
}
