'use client';

import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import '@/i18n/config';
import { LocalizedDocsSidebar, LocalizedLegalIntro } from './LocalizedDocsParts';

const TOC = [
  { id: 'acceptance', key: 'terms.toc.acceptance' },
  { id: 'non-goals', key: 'terms.toc.nonGoals' },
  { id: 'accounts', key: 'terms.toc.accounts' },
  { id: 'acceptable-use', key: 'terms.toc.acceptableUse' },
  { id: 'accuracy', key: 'terms.toc.accuracy' },
  { id: 'attribution', key: 'terms.toc.attribution' },
  { id: 'ip', key: 'terms.toc.ip' },
  { id: 'liability', key: 'terms.toc.liability' },
  { id: 'termination', key: 'terms.toc.termination' },
  { id: 'law', key: 'terms.toc.law' },
  { id: 'contact', key: 'terms.toc.contact' },
] as const;

export function TermsContent() {
  const { t } = useTranslation();
  const s3Items = (t('termsFull.s3items', { returnObjects: true }) as string[]) ?? [];
  const s4Items = (t('termsFull.s4items', { returnObjects: true }) as string[]) ?? [];

  return (
    <div className="docs-layout">
      <LocalizedDocsSidebar items={TOC} dateKey="terms.date" />

      <article className="docs-content">
        <LocalizedLegalIntro namespace="terms" showB2BLink />

        <section id="non-goals" className="docs-section">
          <h2>{t('termsFull.s2Title')}</h2>
          <p>{t('termsFull.s2p1')}</p>
          <p>{t('termsFull.s2p2')}</p>
        </section>

        <section id="accounts" className="docs-section">
          <h2>{t('termsFull.s3Title')}</h2>
          <p>{t('termsFull.s3p1')}</p>
          <ul className="docs-list">
            {s3Items.map((item, i) => (
              <li key={i}>{item}</li>
            ))}
          </ul>
        </section>

        <section id="acceptable-use" className="docs-section">
          <h2>{t('termsFull.s4Title')}</h2>
          <p>{t('termsFull.s4p1')}</p>
          <ul className="docs-list">
            {s4Items.map((item, i) => (
              <li key={i}>{item}</li>
            ))}
          </ul>
        </section>

        <section id="accuracy" className="docs-section">
          <h2>{t('termsFull.s5Title')}</h2>
          <p>{t('termsFull.s5p1')}</p>
          <p>{t('termsFull.s5p2')}</p>
        </section>

        <section id="attribution" className="docs-section">
          <h2>{t('termsFull.s6Title')}</h2>
          <p>{t('termsFull.s6p1')}</p>
          <div className="docs-table-wrap">
            <table className="docs-table">
              <thead>
                <tr>
                  <th>{t('termsFull.s6colProvider')}</th>
                  <th>{t('termsFull.s6colScope')}</th>
                  <th>{t('termsFull.s6colLicense')}</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>HSL / Digitransit &amp; Waltti</td>
                  <td>Helsinki metropolitan area &amp; 16 Finnish regions</td>
                  <td>CC BY 4.0 — © HSL / Digitransit / Waltti</td>
                </tr>
                <tr>
                  <td>Fintraffic / Digitraffic</td>
                  <td>Finnish national railway timetables &amp; telemetry</td>
                  <td>CC BY 4.0 — Source: Fintraffic / digitraffic.fi</td>
                </tr>
                <tr>
                  <td>ITS Factory (Tampere) &amp; Föli (Turku)</td>
                  <td>Regional bus &amp; tram realtime feeds</td>
                  <td>CC BY 4.0</td>
                </tr>
                <tr>
                  <td>City of Helsinki Ortoilmakuva</td>
                  <td>Aerial orthophoto overlay (Helsinki bounds)</td>
                  <td>CC BY 4.0 — © City of Helsinki</td>
                </tr>
                <tr>
                  <td>Entur AS</td>
                  <td>Norway realtime vehicles &amp; journey planner</td>
                  <td>NLOD — Data from Entur (entur.no)</td>
                </tr>
                <tr>
                  <td>Tallinna Linnatranspordi AS</td>
                  <td>Estonia (Tallinn) open public transport feed</td>
                  <td>Tallinn Open Data — transport.tallinn.ee</td>
                </tr>
                <tr>
                  <td>OpenFreeMap / OpenStreetMap</td>
                  <td>Vector map tiles &amp; base geographic data</td>
                  <td>ODbL — © OpenStreetMap contributors</td>
                </tr>
                <tr>
                  <td>Esri World Imagery / Mapbox Satellite</td>
                  <td>Global satellite raster imagery (where enabled)</td>
                  <td>© Esri, Maxar, Earthstar Geographics · © Mapbox</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p>{t('termsFull.s6p2')}</p>
        </section>

        <section id="ip" className="docs-section">
          <h2>{t('termsFull.s7Title')}</h2>
          <p>
            {t('termsFull.s7p1')}{' '}
            <a
              href="https://github.com/hha297/Interscope"
              target="_blank"
              rel="noreferrer"
              style={{ color: '#007AC9', fontWeight: 600 }}
            >
              github.com/hha297/Interscope
            </a>
          </p>
        </section>

        <section id="liability" className="docs-section">
          <h2>{t('termsFull.s8Title')}</h2>
          <p>{t('termsFull.s8p1')}</p>
          <p>{t('termsFull.s8p2')}</p>
        </section>

        <section id="termination" className="docs-section">
          <h2>{t('termsFull.s9Title')}</h2>
          <p>{t('termsFull.s9p1')}</p>
        </section>

        <section id="law" className="docs-section">
          <h2>{t('termsFull.s10Title')}</h2>
          <p>{t('termsFull.s10p1')}</p>
        </section>

        <section id="contact" className="docs-section">
          <h2>{t('termsFull.s11Title')}</h2>
          <p>
            {t('termsFull.s11p1')}{' '}
            <Link href="/contact" style={{ color: '#007AC9', fontWeight: 600 }}>
              {t('terms.b2bLink')}
            </Link>
            .
          </p>
        </section>
      </article>
    </div>
  );
}
