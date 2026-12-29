'use client';

import { useTranslation } from 'react-i18next';
import '@/i18n/config';
import { ContactForm } from './ContactForm';

export function ContactView() {
  const { t } = useTranslation();

  return (
    <div style={{ maxWidth: 820, margin: '0 auto', padding: '14px 20px 80px', display: 'flex', flexDirection: 'column', gap: 24 }}>
      <section className="docs-section">
        <span className="eyebrow">
          <span className="eyebrow-dot" />
          {t('contact.eyebrow')}
        </span>
        <h1 className="docs-h1" style={{ fontSize: 'clamp(28px, 4vw, 42px)' }}>
          {t('contact.title')}
        </h1>
        <p className="docs-lead">{t('contact.subtitle')}</p>
      </section>

      <section className="docs-section">
        <ContactForm />
      </section>
    </div>
  );
}
