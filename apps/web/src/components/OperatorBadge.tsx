'use client';

import operatorLogos from '@/lib/operatorLogos.json';

interface OperatorBadgeProps {
  regionId: string;
  operator?: string;
}

interface BadgeStyle {
  label: string;
  bg: string;
  fg: string;
  fontSize?: number;
}

const LOGOS = operatorLogos as Record<string, string>;

/**
 * Fallback monogram badges when an authorized official logo file has not yet
 * been dropped into `assets/images/operators/<regionId>.(svg|png|webp)`.
 */
const REGION_BADGES: Record<string, BadgeStyle> = {
  'fi-hsl': { label: 'HSL', bg: '#007AC9', fg: '#FFFFFF', fontSize: 10 },
  'fi-tampere': { label: 'Nysse', bg: '#1B5E9E', fg: '#FFFFFF', fontSize: 8.5 },
  'fi-turku': { label: 'Föli', bg: '#E3A100', fg: '#141413', fontSize: 10 },
  'fi-rail': { label: 'VR', bg: '#00873E', fg: '#FFFFFF', fontSize: 11 },
  'fi-oulu': { label: 'OSL', bg: '#E31C79', fg: '#FFFFFF', fontSize: 10 },
  'fi-jyvaskyla': { label: 'LNK', bg: '#007934', fg: '#FFFFFF', fontSize: 9.5 },
  'fi-vaasa': { label: 'Lifti', bg: '#005EB8', fg: '#FFFFFF', fontSize: 9 },
  'fi-rovaniemi': { label: 'RVN', bg: '#008489', fg: '#FFFFFF', fontSize: 9.5 },
  'fi-kuopio': { label: 'VLK', bg: '#7A2E8A', fg: '#FFFFFF', fontSize: 9.5 },
  'fi-lahti': { label: 'LSL', bg: '#0067A5', fg: '#FFFFFF', fontSize: 10 },
  'fi-joensuu': { label: 'JOJO', bg: '#0093B2', fg: '#FFFFFF', fontSize: 8.5 },
  'fi-lappeenranta': { label: 'JKO', bg: '#C63527', fg: '#FFFFFF', fontSize: 9.5 },
  'fi-hameenlinna': { label: 'HML', bg: '#E85D04', fg: '#FFFFFF', fontSize: 9.5 },
  'fi-kotka': { label: 'KTK', bg: '#005F73', fg: '#FFFFFF', fontSize: 9.5 },
  'fi-kouvola': { label: 'KTS', bg: '#2B9348', fg: '#FFFFFF', fontSize: 9.5 },
  'fi-mikkeli': { label: 'MKL', bg: '#1D3557', fg: '#FFFFFF', fontSize: 9.5 },
  'fi-pori': { label: 'POR', bg: '#D62828', fg: '#FFFFFF', fontSize: 9.5 },
  'fi-rauma': { label: 'RAU', bg: '#003566', fg: '#FFFFFF', fontSize: 9.5 },
  'fi-salo': { label: 'SAL', bg: '#588157', fg: '#FFFFFF', fontSize: 9.5 },
  'fi-kajaani': { label: 'KAJ', bg: '#3A5A40', fg: '#FFFFFF', fontSize: 9.5 },
  'ee-tallinn': { label: 'TLT', bg: '#0054A6', fg: '#FFFFFF', fontSize: 10 },
  'no-bergen': { label: 'SKY', bg: '#E4002B', fg: '#FFFFFF', fontSize: 9.5 },
  'no-trondheim': { label: 'AtB', bg: '#78BE20', fg: '#141413', fontSize: 10 },
  'no-stavanger': { label: 'KOL', bg: '#6CC24A', fg: '#141413', fontSize: 9.5 },
  'no-oslo': { label: 'OSL', bg: '#262627', fg: '#FFFFFF', fontSize: 9.5 },
};

export function OperatorBadge({ regionId, operator }: OperatorBadgeProps) {
  const logoSrc = LOGOS[regionId];
  if (logoSrc) {
    return (
      <span className="operator-logo-frame" aria-hidden="true">
        <img src={logoSrc} alt="" className="operator-logo-img" />
      </span>
    );
  }

  const preset = REGION_BADGES[regionId];
  const fallbackLabel = (operator ?? regionId.split('-')[1] ?? 'TR')
    .replace(/[^a-zA-Z0-9]/g, '')
    .slice(0, 3)
    .toUpperCase();

  const label = preset?.label ?? (fallbackLabel || 'TR');
  const bg = preset?.bg ?? '#262627';
  const fg = preset?.fg ?? '#FFFFFF';
  const fontSize = preset?.fontSize ?? 9.5;

  return (
    <span
      className="operator-monogram-badge"
      aria-hidden="true"
      style={{ background: bg, color: fg, fontSize }}
    >
      {label}
    </span>
  );
}
