interface CountryFlagProps {
  country: string;
  width?: number;
  height?: number;
  className?: string;
}

/**
 * Crisp inline SVG flags so countries render identically on Windows, macOS, Linux,
 * iOS, and Android (Windows Chrome renders Unicode flag emojis as "FI"/"EE"/"NO" letters).
 */
export function CountryFlag({
  country,
  width = 22,
  height = 15,
  className,
}: CountryFlagProps) {
  const code = country.toUpperCase();

  switch (code) {
    case 'FI': // Finland
      return (
        <svg
          width={width}
          height={height}
          viewBox="0 0 18 11"
          className={className}
          aria-hidden="true"
          style={{ borderRadius: 2.5, display: 'block', flexShrink: 0, boxShadow: '0 0 0 0.5px rgba(20,20,19,0.16)' }}
        >
          <rect width="18" height="11" fill="#FFFFFF" />
          <rect x="5" width="3" height="11" fill="#003580" />
          <rect y="4" width="18" height="3" fill="#003580" />
        </svg>
      );
    case 'EE': // Estonia
      return (
        <svg
          width={width}
          height={height}
          viewBox="0 0 18 12"
          className={className}
          aria-hidden="true"
          style={{ borderRadius: 2.5, display: 'block', flexShrink: 0, boxShadow: '0 0 0 0.5px rgba(20,20,19,0.16)' }}
        >
          <rect width="18" height="4" fill="#0072CE" />
          <rect y="4" width="18" height="4" fill="#000000" />
          <rect y="8" width="18" height="4" fill="#FFFFFF" />
        </svg>
      );
    case 'NO': // Norway
      return (
        <svg
          width={width}
          height={height}
          viewBox="0 0 22 16"
          className={className}
          aria-hidden="true"
          style={{ borderRadius: 2.5, display: 'block', flexShrink: 0, boxShadow: '0 0 0 0.5px rgba(20,20,19,0.16)' }}
        >
          <rect width="22" height="16" fill="#BA0C2F" />
          <rect x="6" width="4" height="16" fill="#FFFFFF" />
          <rect y="6" width="22" height="4" fill="#FFFFFF" />
          <rect x="7" width="2" height="16" fill="#00205B" />
          <rect y="7" width="22" height="2" fill="#00205B" />
        </svg>
      );
    case 'SE': // Sweden
      return (
        <svg
          width={width}
          height={height}
          viewBox="0 0 16 10"
          className={className}
          aria-hidden="true"
          style={{ borderRadius: 2.5, display: 'block', flexShrink: 0, boxShadow: '0 0 0 0.5px rgba(20,20,19,0.16)' }}
        >
          <rect width="16" height="10" fill="#006AA7" />
          <rect x="5" width="2" height="10" fill="#FECC00" />
          <rect y="4" width="16" height="2" fill="#FECC00" />
        </svg>
      );
    case 'DK': // Denmark
      return (
        <svg
          width={width}
          height={height}
          viewBox="0 0 18 13"
          className={className}
          aria-hidden="true"
          style={{ borderRadius: 2.5, display: 'block', flexShrink: 0, boxShadow: '0 0 0 0.5px rgba(20,20,19,0.16)' }}
        >
          <rect width="18" height="13" fill="#C60C30" />
          <rect x="5.5" width="2" height="13" fill="#FFFFFF" />
          <rect y="5.5" width="18" height="2" fill="#FFFFFF" />
        </svg>
      );
    case 'GB': // United Kingdom (English)
      return (
        <svg
          width={width}
          height={height}
          viewBox="0 0 24 16"
          className={className}
          aria-hidden="true"
          style={{ borderRadius: 2.5, display: 'block', flexShrink: 0, boxShadow: '0 0 0 0.5px rgba(20,20,19,0.16)' }}
        >
          <rect width="24" height="16" fill="#012169" />
          <path d="M0 0L24 16M24 0L0 16" stroke="#FFFFFF" strokeWidth="3.2" />
          <path d="M0 0L24 16M24 0L0 16" stroke="#C8102E" strokeWidth="1.6" />
          <rect x="10" width="4" height="16" fill="#FFFFFF" />
          <rect y="6" width="24" height="4" fill="#FFFFFF" />
          <rect x="10.8" width="2.4" height="16" fill="#C8102E" />
          <rect y="6.8" width="24" height="2.4" fill="#C8102E" />
        </svg>
      );
    case 'VN': // Vietnam
      return (
        <svg
          width={width}
          height={height}
          viewBox="0 0 18 12"
          className={className}
          aria-hidden="true"
          style={{ borderRadius: 2.5, display: 'block', flexShrink: 0, boxShadow: '0 0 0 0.5px rgba(20,20,19,0.16)' }}
        >
          <rect width="18" height="12" fill="#DA251D" />
          <polygon
            points="9,2.4 10.05,5.6 13.4,5.6 10.7,7.55 11.75,10.7 9,8.75 6.25,10.7 7.3,7.55 4.6,5.6 7.95,5.6"
            fill="#FFFF00"
          />
        </svg>
      );
    default:
      return (
        <svg
          width={width}
          height={height}
          viewBox="0 0 18 12"
          className={className}
          aria-hidden="true"
          style={{ borderRadius: 2.5, display: 'block', flexShrink: 0 }}
        >
          <rect width="18" height="12" fill="#D1CDC7" />
          <circle cx="9" cy="6" r="3.5" fill="none" stroke="#565656" strokeWidth="1.1" />
        </svg>
      );
  }
}
