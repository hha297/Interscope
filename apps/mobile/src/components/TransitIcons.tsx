import type { TransportMode } from '@interscope/shared-types';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

interface IconProps {
  size?: number;
  color?: string;
}

/**
 * 1:1 vector icon port of apps/web/src/components/TransitIcons.tsx using react-native-svg
 * so mobile controls match the web editorial design system at every pixel density.
 */
export function ModeIcon({
  mode,
  size = 16,
  color = 'currentColor',
}: { mode: TransportMode } & IconProps) {
  switch (mode) {
    case 'bus':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Rect x="4" y="3" width="16" height="14" rx="3.5" stroke={color} strokeWidth={2} />
          <Path d="M4 11h16" stroke={color} strokeWidth={1.8} />
          <Circle cx="8" cy="14" r="1.2" fill={color} />
          <Circle cx="16" cy="14" r="1.2" fill={color} />
          <Path d="M7 17v3M17 17v3" stroke={color} strokeWidth={2} strokeLinecap="round" />
        </Svg>
      );
    case 'tram':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path d="M8 2h8M12 2v3" stroke={color} strokeWidth={2} strokeLinecap="round" />
          <Rect x="5" y="5" width="14" height="12" rx="3" stroke={color} strokeWidth={2} />
          <Path d="M5 11.5h14" stroke={color} strokeWidth={1.8} />
          <Circle cx="8.5" cy="14.2" r="1.1" fill={color} />
          <Circle cx="15.5" cy="14.2" r="1.1" fill={color} />
          <Path d="M8 17l-2 4M16 17l2 4" stroke={color} strokeWidth={2} strokeLinecap="round" />
        </Svg>
      );
    case 'metro':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path
            d="M5 19V6l7 8 7-8v13"
            stroke={color}
            strokeWidth={2.4}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
      );
    case 'train':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Rect x="5" y="3" width="14" height="14" rx="5" stroke={color} strokeWidth={2} />
          <Path d="M5 10.5h14" stroke={color} strokeWidth={1.8} />
          <Circle cx="8.5" cy="13.8" r="1.1" fill={color} />
          <Circle cx="15.5" cy="13.8" r="1.1" fill={color} />
          <Path
            d="M8.5 17L6 21M15.5 17L18 21M7 20h10"
            stroke={color}
            strokeWidth={1.9}
            strokeLinecap="round"
          />
        </Svg>
      );
    case 'ferry':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path
            d="M8 10V6.5A1.5 1.5 0 0 1 9.5 5h5A1.5 1.5 0 0 1 16 6.5V10"
            stroke={color}
            strokeWidth={2}
          />
          <Path
            d="M3.5 11.5h17l-2.2 5.5H5.7l-2.2-5.5Z"
            stroke={color}
            strokeWidth={2}
            strokeLinejoin="round"
          />
          <Path
            d="M3 20c2-1.4 4-1.4 6 0s4 1.4 6 0 4-1.4 6 0"
            stroke={color}
            strokeWidth={1.9}
            strokeLinecap="round"
          />
        </Svg>
      );
  }
}

export function SearchIcon({ size = 18, color = '#696969' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx="11" cy="11" r="7" stroke={color} strokeWidth={2} />
      <Path d="M20 20l-3.8-3.8" stroke={color} strokeWidth={2} strokeLinecap="round" />
    </Svg>
  );
}

export function LayersIcon({ size = 20, color = '#141413' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M12 3L3 8l9 5 9-5-9-5Z"
        stroke={color}
        strokeWidth={1.9}
        strokeLinejoin="round"
      />
      <Path
        d="M3 13l9 5 9-5"
        stroke={color}
        strokeWidth={1.9}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M3 17.5l9 4.5 9-4.5"
        stroke={color}
        strokeWidth={1.9}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function LocateIcon({ size = 20, color = '#007AC9' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M3 11.2 20.5 3.5l-7.7 17.5-2.3-7.5L3 11.2Z"
        stroke={color}
        strokeWidth={2}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </Svg>
  );
}

export function RecenterIcon({ size = 20, color = '#141413' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx="12" cy="12" r="5" stroke={color} strokeWidth={1.9} />
      <Circle cx="12" cy="12" r="1.6" fill={color} />
      <Path
        d="M12 2v3M12 19v3M2 12h3M19 12h3"
        stroke={color}
        strokeWidth={1.9}
        strokeLinecap="round"
      />
    </Svg>
  );
}

export function CloseIcon({ size = 15, color = '#141413' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d="M6 6l12 12M18 6L6 18" stroke={color} strokeWidth={2.2} strokeLinecap="round" />
    </Svg>
  );
}

export function StarIcon({ size = 14, color = '#141413', filled = false }: IconProps & { filled?: boolean }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill={filled ? color : 'none'}>
      <Path
        d="M12 3.2l2.6 5.4 6 .9-4.3 4.2 1 6-5.3-2.8-5.3 2.8 1-6L3.4 9.5l6-.9L12 3.2Z"
        stroke={color}
        strokeWidth={1.9}
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function ChevronDownIcon({ size = 12, color = '#696969' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M6 9l6 6 6-6"
        stroke={color}
        strokeWidth={2.3}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function SunIcon({ size = 18, color = '#141413' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx="12" cy="12" r="4.2" stroke={color} strokeWidth={2} />
      <Path
        d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M18.7 5.3l-1.6 1.6M6.9 17.1l-1.6 1.6"
        stroke={color}
        strokeWidth={1.9}
        strokeLinecap="round"
      />
    </Svg>
  );
}

export function MoonIcon({ size = 17, color = '#141413' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M20 14.2A8 8 0 0 1 9.8 4a8.2 8.2 0 1 0 10.2 10.2Z"
        stroke={color}
        strokeWidth={2}
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function ArrowUpRightIcon({ size = 14, color = '#007AC9' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M7 17L17 7M9 7h8v8"
        stroke={color}
        strokeWidth={2.2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function MapIcon({ size = 20, color = '#141413' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M3 6.5L9 4l6 2.5L21 4v13.5L15 20l-6-2.5L3 20V6.5Z"
        stroke={color}
        strokeWidth={1.9}
        strokeLinejoin="round"
      />
      <Path d="M9 4v13.5M15 6.5V20" stroke={color} strokeWidth={1.8} />
    </Svg>
  );
}

export function GlobeIcon({ size = 18, color = '#141413' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx="12" cy="12" r="9" stroke={color} strokeWidth={1.9} />
      <Path d="M3 12h18" stroke={color} strokeWidth={1.7} />
      <Path
        d="M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"
        stroke={color}
        strokeWidth={1.7}
      />
    </Svg>
  );
}

export function TrashIcon({ size = 16, color = '#cf4500' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" stroke={color} strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}
