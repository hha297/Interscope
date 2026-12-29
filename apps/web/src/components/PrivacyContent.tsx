'use client';

import { useTranslation } from 'react-i18next';
import '@/i18n/config';
import { LocalizedDocsSidebar, LocalizedLegalIntro } from './LocalizedDocsParts';

const TOC = [
  { id: 'controller', key: 'privacy.toc.controller' },
  { id: 'data-collected', key: 'privacy.toc.dataCollected' },
  { id: 'legal-bases', key: 'privacy.toc.legalBases' },
  { id: 'location', key: 'privacy.toc.location' },
  { id: 'processors', key: 'privacy.toc.processors' },
  { id: 'retention', key: 'privacy.toc.retention' },
  { id: 'security', key: 'privacy.toc.security' },
  { id: 'rights', key: 'privacy.toc.rights' },
  { id: 'children', key: 'privacy.toc.children' },
  { id: 'updates', key: 'privacy.toc.updates' },
] as const;

export function PrivacyContent() {
  const { t } = useTranslation();
  const s2Items = (t('privacyFull.s2items', { returnObjects: true }) as string[]) ?? [];
  const s4Items = (t('privacyFull.s4items', { returnObjects: true }) as string[]) ?? [];
  const s5Items = (t('privacyFull.s5items', { returnObjects: true }) as string[]) ?? [];
  const s6Items = (t('privacyFull.s6items', { returnObjects: true }) as string[]) ?? [];
  const s8Items = (t('privacyFull.s8items', { returnObjects: true }) as string[]) ?? [];

  return (
    <div className="docs-layout">
      <LocalizedDocsSidebar items={TOC} dateKey="privacy.date" noteKey="privacy.note" />

      <article className="docs-content">
        <LocalizedLegalIntro namespace="privacy" />

        <section id="data-collected" className="docs-section">
          <h2>{t('privacyFull.s2Title')}</h2>
          <ul className="docs-list">
            {s2Items.map((item, i) => (
              <li key={i}>{item}</li>
            ))}
          </ul>
        </section>

        <section id="legal-bases" className="docs-section">
          <h2>{t('privacyFull.s3Title')}</h2>
          <div className="docs-table-wrap">
            <table className="docs-table">
              <thead>
                <tr>
                  <th>{t('privacyFull.s3colActivity')}</th>
                  <th>{t('privacyFull.s3colPurpose')}</th>
                  <th>{t('privacyFull.s3colBasis')}</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Geolocation</td>
                  <td>Center map on user</td>
                  <td>Art. 6(1)(a) — Consent</td>
                </tr>
                <tr>
                  <td>Accounts / API Keys</td>
                  <td>Authenticated features</td>
                  <td>Art. 6(1)(b) — Contract</td>
                </tr>
                <tr>
                  <td>Security &amp; rate logs</td>
                  <td>Stability &amp; abuse prevention</td>
                  <td>Art. 6(1)(f) — Legitimate interest</td>
                </tr>
                <tr>
                  <td>Legal requests</td>
                  <td>GDPR compliance</td>
                  <td>Art. 6(1)(c) — Legal obligation</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <section id="location" className="docs-section">
          <h2>{t('privacyFull.s4Title')}</h2>
          <p>{t('privacyFull.s4p1')}</p>
          <ul className="docs-list">
            {s4Items.map((item, i) => (
              <li key={i}>{item}</li>
            ))}
          </ul>
        </section>

        <section id="processors" className="docs-section">
          <h2>{t('privacyFull.s5Title')}</h2>
          <p>{t('privacyFull.s5p1')}</p>
          <ul className="docs-list">
            {s5Items.map((item, i) => (
              <li key={i}>{item}</li>
            ))}
          </ul>
          <p>{t('privacyFull.s5p2')}</p>
        </section>

        <section id="retention" className="docs-section">
          <h2>{t('privacyFull.s6Title')}</h2>
          <ul className="docs-list">
            {s6Items.map((item, i) => (
              <li key={i}>{item}</li>
            ))}
          </ul>
        </section>

        <section id="security" className="docs-section">
          <h2>{t('privacyFull.s7Title')}</h2>
          <p>{t('privacyFull.s7p1')}</p>
        </section>

        <section id="rights" className="docs-section">
          <h2>{t('privacyFull.s8Title')}</h2>
          <p>{t('privacyFull.s8p1')}</p>
          <ul className="docs-list">
            {s8Items.map((item, i) => (
              <li key={i}>{item}</li>
            ))}
          </ul>
        </section>

        <section id="children" className="docs-section">
          <h2>{t('privacyFull.s9Title')}</h2>
          <p>{t('privacyFull.s9p1')}</p>
        </section>

        <section id="updates" className="docs-section">
          <h2>{t('privacyFull.s10Title')}</h2>
          <p>{t('privacyFull.s10p1')}</p>
        </section>
      </article>
    </div>
  );
}
