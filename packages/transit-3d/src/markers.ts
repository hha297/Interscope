import type { TransportMode, UnifiedVehicle } from '@interscope/shared-types';
import { resolveLivery } from './livery.js';

export type MarkerVariant = 'full' | 'compact';
export type ModeLabelMap = Partial<Record<TransportMode, string>>;

export interface MarkerBadgeSpec {
  imageId: string;
  mode: TransportMode;
  label: string;
  accentColor: string;
  selected: boolean;
  delayed: boolean;
  stale: boolean;
  underground: boolean;
  theme: 'light' | 'dark';
  variant: MarkerVariant;
}

/**
 * Format a clear, recognizable transit route label from live vehicle metadata.
 * Examples:
 * - bus + "600"  -> "Bus 600"
 * - tram + "7"   -> "Tram 7"
 * - train + "IC24" -> "IC24"
 * - train + "P"  -> "Train P"
 * - metro + "M1" -> "Metro M1"
 * - ferry + "F1" -> "Ferry F1"
 */
export function formatVehicleMarkerLabel(
  mode: TransportMode,
  route: string | null,
  variant: MarkerVariant = 'full',
  modeLabels?: ModeLabelMap,
): string {
  const cleanRoute = route?.trim() ?? '';
  if (variant === 'compact') {
    if (cleanRoute) return cleanRoute.slice(0, 6);
    switch (mode) {
      case 'bus':
        return 'BUS';
      case 'tram':
        return 'TRM';
      case 'metro':
        return 'M';
      case 'train':
        return 'TRN';
      case 'ferry':
        return 'FRY';
    }
  }

  const prefix =
    modeLabels?.[mode]?.trim() ||
    (mode === 'bus'
      ? 'Bus'
      : mode === 'tram'
        ? 'Tram'
        : mode === 'metro'
          ? 'Metro'
          : mode === 'train'
            ? 'Train'
            : 'Ferry');

  if (mode === 'train') {
    if (!cleanRoute) return prefix;
    // Named services like IC24, S12, Pendolino stay clean without redundant prefix
    return /^[A-Za-z]{2,}\s*\d+/.test(cleanRoute) ? cleanRoute : `${prefix} ${cleanRoute}`;
  }
  return cleanRoute ? `${prefix} ${cleanRoute}` : prefix;
}

export function buildMarkerBadgeSpec(
  vehicle: UnifiedVehicle,
  selected: boolean,
  theme: 'light' | 'dark',
  variant: MarkerVariant,
  modeLabels?: ModeLabelMap,
): MarkerBadgeSpec {
  const livery = resolveLivery(vehicle.asset.liveryId, vehicle.mode);
  const label = formatVehicleMarkerLabel(vehicle.mode, vehicle.route, variant, modeLabels);
  const stale = vehicle.status === 'stale' || vehicle.status === 'offline';
  const underground = vehicle.position.level === 'underground';
  const delayed =
    !stale &&
    (vehicle.status === 'delayed' ||
      (vehicle.delaySeconds !== null && vehicle.delaySeconds >= 180));

  const accentColor = stale ? '#696969' : livery.primary;
  // Encode non-ASCII letters cleanly (e.g. Vietnamese / Finnish / Swedish prefixes)
  const safeLabelKey = Array.from(label)
    .map((ch) => (/[a-zA-Z0-9_-]/.test(ch) ? ch : `u${ch.codePointAt(0)?.toString(16) ?? '0'}`))
    .join('');
  const imageId = `mk:${variant}:${vehicle.mode}:${safeLabelKey}:${accentColor.slice(1)}:${selected ? 's' : 'u'}:${delayed ? 'd' : 'n'}:${stale ? 'x' : 'l'}:${underground ? 'g' : 'f'}:${theme}`;

  return {
    imageId,
    mode: vehicle.mode,
    label,
    accentColor,
    selected,
    delayed,
    stale,
    underground,
    theme,
    variant,
  };
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

/**
 * Draw crisp geometric mode glyph inside a circular badge center (cx, cy).
 */
function drawModeGlyph(
  ctx: CanvasRenderingContext2D,
  mode: TransportMode,
  cx: number,
  cy: number,
  size: number,
  color: string,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const s = size * 0.5;

  switch (mode) {
    case 'bus': {
      // Front bus silhouette with windshield & twin headlights
      drawRoundedRectPath(ctx, -s * 0.72, -s * 0.8, s * 1.44, s * 1.38, s * 0.28);
      ctx.fill();
      ctx.globalCompositeOperation = 'destination-out';
      drawRoundedRectPath(ctx, -s * 0.54, -s * 0.56, s * 1.08, s * 0.56, s * 0.12);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(-s * 0.36, s * 0.28, s * 0.12, 0, Math.PI * 2);
      ctx.arc(s * 0.36, s * 0.28, s * 0.12, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
      // Wheels
      ctx.fillRect(-s * 0.58, s * 0.52, s * 0.24, s * 0.28);
      ctx.fillRect(s * 0.34, s * 0.52, s * 0.24, s * 0.28);
      break;
    }
    case 'tram': {
      // Pantograph top bar + streetcar front
      ctx.lineWidth = Math.max(1.5, s * 0.18);
      ctx.beginPath();
      ctx.moveTo(-s * 0.45, -s * 0.88);
      ctx.lineTo(s * 0.45, -s * 0.88);
      ctx.moveTo(0, -s * 0.88);
      ctx.lineTo(0, -s * 0.62);
      ctx.stroke();

      drawRoundedRectPath(ctx, -s * 0.64, -s * 0.62, s * 1.28, s * 1.26, s * 0.26);
      ctx.fill();
      ctx.globalCompositeOperation = 'destination-out';
      drawRoundedRectPath(ctx, -s * 0.46, -s * 0.42, s * 0.92, s * 0.52, s * 0.1);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(-s * 0.3, s * 0.34, s * 0.11, 0, Math.PI * 2);
      ctx.arc(s * 0.3, s * 0.34, s * 0.11, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
      // Rail legs
      ctx.beginPath();
      ctx.moveTo(-s * 0.35, s * 0.64);
      ctx.lineTo(-s * 0.55, s * 0.88);
      ctx.moveTo(s * 0.35, s * 0.64);
      ctx.lineTo(s * 0.55, s * 0.88);
      ctx.stroke();
      break;
    }
    case 'metro': {
      // Crisp geometric "M" monogram
      ctx.lineWidth = Math.max(2, s * 0.3);
      ctx.beginPath();
      ctx.moveTo(-s * 0.62, s * 0.58);
      ctx.lineTo(-s * 0.62, -s * 0.54);
      ctx.lineTo(0, s * 0.16);
      ctx.lineTo(s * 0.62, -s * 0.54);
      ctx.lineTo(s * 0.62, s * 0.58);
      ctx.stroke();
      break;
    }
    case 'train': {
      // Aerodynamic locomotive front + diverging rails
      drawRoundedRectPath(ctx, -s * 0.66, -s * 0.82, s * 1.32, s * 1.34, s * 0.45);
      ctx.fill();
      ctx.globalCompositeOperation = 'destination-out';
      drawRoundedRectPath(ctx, -s * 0.46, -s * 0.56, s * 0.92, s * 0.48, s * 0.14);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(-s * 0.32, s * 0.24, s * 0.12, 0, Math.PI * 2);
      ctx.arc(s * 0.32, s * 0.24, s * 0.12, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
      ctx.lineWidth = Math.max(1.5, s * 0.18);
      ctx.beginPath();
      ctx.moveTo(-s * 0.36, s * 0.54);
      ctx.lineTo(-s * 0.62, s * 0.86);
      ctx.moveTo(s * 0.36, s * 0.54);
      ctx.lineTo(s * 0.62, s * 0.86);
      ctx.stroke();
      break;
    }
    case 'ferry': {
      // Boat cabin + hull + water wave
      ctx.beginPath();
      ctx.moveTo(-s * 0.42, -s * 0.12);
      ctx.lineTo(-s * 0.32, -s * 0.68);
      ctx.lineTo(s * 0.32, -s * 0.68);
      ctx.lineTo(s * 0.42, -s * 0.12);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(-s * 0.8, -s * 0.08);
      ctx.lineTo(s * 0.8, -s * 0.08);
      ctx.lineTo(s * 0.55, s * 0.48);
      ctx.lineTo(-s * 0.55, s * 0.48);
      ctx.closePath();
      ctx.fill();

      ctx.lineWidth = Math.max(1.5, s * 0.16);
      ctx.beginPath();
      ctx.moveTo(-s * 0.72, s * 0.72);
      ctx.quadraticCurveTo(-s * 0.36, s * 0.52, 0, s * 0.72);
      ctx.quadraticCurveTo(s * 0.36, s * 0.92, s * 0.72, s * 0.72);
      ctx.stroke();
      break;
    }
  }

  ctx.restore();
}

/**
 * Render a retina (2x) MapLibre marker badge ImageData matching the editorial pill design system.
 */
export function renderMarkerBadgeImage(spec: MarkerBadgeSpec): {
  width: number;
  height: number;
  data: Uint8Array;
} | null {
  if (typeof document === 'undefined') return null;

  const dpr = 2;
  const isCompact = spec.variant === 'compact';
  const fontSize = isCompact ? 11 : spec.selected ? 13 : 12;
  const pillH = isCompact ? 22 : spec.selected ? 30 : 26;
  const iconDiameter = isCompact ? 16 : spec.selected ? 22 : 19;
  const pointerH = isCompact ? 4 : 6;
  const pad = 6;
  const font = `${spec.selected ? 700 : 600} ${fontSize}px "Sofia Sans", Inter, -apple-system, sans-serif`;

  const measureCanvas = document.createElement('canvas');
  const measureCtx = measureCanvas.getContext('2d');
  if (!measureCtx) return null;
  measureCtx.font = font;
  const textWidth = Math.ceil(measureCtx.measureText(spec.label).width);

  const delayDotExtra = spec.delayed ? 10 : 0;
  const pillW = Math.max(
    isCompact ? 42 : 66,
    4 + iconDiameter + 6 + textWidth + 10 + delayDotExtra,
  );
  const logicalW = Math.ceil(pillW + pad * 2);
  const logicalH = Math.ceil(pillH + pointerH + pad * 2);

  const canvas = document.createElement('canvas');
  canvas.width = logicalW * dpr;
  canvas.height = logicalH * dpr;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.scale(dpr, dpr);
  ctx.globalAlpha = spec.stale ? 0.52 : spec.underground && !spec.selected ? 0.66 : 1.0;

  const px = pad;
  const py = pad;
  const cx = px + pillW / 2;
  const tipY = py + pillH + pointerH;

  // Soft atmospheric halo shadow
  ctx.save();
  ctx.shadowColor = spec.selected ? 'rgba(20, 20, 19, 0.28)' : 'rgba(20, 20, 19, 0.16)';
  ctx.shadowBlur = spec.selected ? 10 : 6;
  ctx.shadowOffsetY = 2;

  // Fill pill + bottom pointer triangle
  const fillBg = spec.selected
    ? '#141413'
    : spec.theme === 'dark'
      ? '#1E1E1D'
      : spec.underground
        ? '#F3F0EE'
        : '#FFFFFF';

  ctx.fillStyle = fillBg;
  drawRoundedRectPath(ctx, px, py, pillW, pillH, pillH / 2);
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(cx - 5, py + pillH - 1.5);
  ctx.lineTo(cx, tipY);
  ctx.lineTo(cx + 5, py + pillH - 1.5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Crisp pill border (matches vehicle livery color when selected, dashed when underground)
  ctx.save();
  ctx.lineWidth = spec.selected ? 2.4 : 1.35;
  ctx.strokeStyle = spec.selected
    ? spec.accentColor
    : spec.underground
      ? spec.accentColor
      : spec.theme === 'dark'
        ? 'rgba(243, 240, 238, 0.24)'
        : 'rgba(20, 20, 19, 0.18)';
  if (spec.underground && !spec.selected) {
    ctx.setLineDash([4, 3]);
  }
  drawRoundedRectPath(ctx, px, py, pillW, pillH, pillH / 2);
  ctx.stroke();
  ctx.restore();

  // Left circular mode icon disc
  const iconCx = px + 3.5 + iconDiameter / 2;
  const iconCy = py + pillH / 2;
  ctx.fillStyle = spec.accentColor;
  ctx.beginPath();
  ctx.arc(iconCx, iconCy, iconDiameter / 2, 0, Math.PI * 2);
  ctx.fill();

  drawModeGlyph(ctx, spec.mode, iconCx, iconCy, iconDiameter * 0.62, '#FFFFFF');

  // Route identifier label
  ctx.font = font;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = spec.selected
    ? '#F3F0EE'
    : spec.theme === 'dark'
      ? '#F3F0EE'
      : '#141413';
  ctx.fillText(spec.label, px + 3.5 + iconDiameter + 6, iconCy + 0.5);

  // Subtle Signal Orange delay indicator dot
  if (spec.delayed) {
    ctx.fillStyle = '#CF4500';
    ctx.beginPath();
    ctx.arc(px + pillW - 9, iconCy, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }

  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return {
    width: canvas.width,
    height: canvas.height,
    data: new Uint8Array(img.data.buffer),
  };
}

/**
 * Render a top-down realistic 2D vehicle illustration (facing UP / North = 0 deg)
 * painted with the operator's livery colors. Used in `illustration2d` mode and
 * honestly labeled as a vector illustration (not a live vehicle photograph).
 */
export function buildIllustrationImageId(
  modelType: string,
  liveryId: string,
  primary: string,
  underground: boolean,
  stale: boolean,
): string {
  return `ill:${modelType}:${liveryId}:${primary.slice(1)}:${underground ? 'g' : 'f'}:${stale ? 'x' : 'l'}`;
}

export function renderVehicleIllustrationImage(
  modelType: string,
  primary: string,
  accent: string,
  glass: string,
  underground: boolean,
  stale: boolean,
): { width: number; height: number; data: Uint8Array } | null {
  if (typeof document === 'undefined') return null;

  const dpr = 2;
  const logicalW = 36;
  const logicalH =
    modelType === 'ferry'
      ? 60
      : modelType === 'train_car' || modelType === 'tram_module' || modelType === 'metro_car'
        ? 58
        : modelType === 'bus_articulated'
          ? 52
          : 40;

  const canvas = document.createElement('canvas');
  canvas.width = logicalW * dpr;
  canvas.height = logicalH * dpr;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.scale(dpr, dpr);
  ctx.globalAlpha = stale ? 0.5 : underground ? 0.45 : 1.0;

  const cx = logicalW / 2;
  const cy = logicalH / 2;

  // Soft ground drop shadow
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.34)';
  ctx.shadowBlur = 5;
  ctx.shadowOffsetY = 1.5;

  if (modelType === 'ferry') {
    const hw = 10;
    const hl = 23;
    ctx.fillStyle = primary;
    ctx.beginPath();
    ctx.moveTo(cx, cy - hl);
    ctx.quadraticCurveTo(cx + hw, cy - hl * 0.45, cx + hw, cy + hl * 0.1);
    ctx.lineTo(cx + hw * 0.9, cy + hl);
    ctx.lineTo(cx - hw * 0.9, cy + hl);
    ctx.lineTo(cx - hw, cy + hl * 0.1);
    ctx.quadraticCurveTo(cx - hw, cy - hl * 0.45, cx, cy - hl);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Main passenger deck
    ctx.fillStyle = accent;
    drawRoundedRectPath(ctx, cx - 7, cy - 10, 14, 28, 3);
    ctx.fill();
    // Bridge windshield
    ctx.fillStyle = glass;
    drawRoundedRectPath(ctx, cx - 5.5, cy - 8, 11, 5, 1.5);
    ctx.fill();
    // Funnel
    ctx.fillStyle = primary;
    drawRoundedRectPath(ctx, cx - 2.5, cy + 4, 5, 7, 1.5);
    ctx.fill();
  } else if (modelType === 'tram_module') {
    const bw = 11;
    const segH = 14;
    const gap = 2.5;
    for (let i = -1; i <= 1; i++) {
      const sy = cy + i * (segH + gap) - segH / 2;
      ctx.fillStyle = primary;
      drawRoundedRectPath(ctx, cx - bw / 2, sy, bw, segH, i === -1 ? 4 : i === 1 ? 4 : 1.5);
      ctx.fill();
      ctx.fillStyle = accent;
      drawRoundedRectPath(ctx, cx - bw / 2 + 1.5, sy + 2, bw - 3, segH - 4, 1.5);
      ctx.fill();
      if (i !== 1) {
        ctx.fillStyle = '#1E2329';
        ctx.fillRect(cx - bw / 2 + 1, sy + segH, bw - 2, gap);
      }
    }
    ctx.restore();
    // Front & rear windshields
    ctx.fillStyle = glass;
    drawRoundedRectPath(ctx, cx - 4, cy - 22.5, 8, 3.2, 1);
    ctx.fill();
    drawRoundedRectPath(ctx, cx - 4, cy + 19.3, 8, 3.2, 1);
    ctx.fill();
    // Center pantograph diamond
    ctx.strokeStyle = '#1E2329';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(cx - 3.5, cy);
    ctx.lineTo(cx + 3.5, cy);
    ctx.moveTo(cx, cy - 4);
    ctx.lineTo(cx, cy + 4);
    ctx.stroke();
  } else if (modelType === 'train_car') {
    const bw = 12;
    const bh = 48;
    ctx.fillStyle = primary;
    drawRoundedRectPath(ctx, cx - bw / 2, cy - bh / 2, bw, bh, 5.5);
    ctx.fill();
    ctx.restore();
    // White roof body
    ctx.fillStyle = accent;
    drawRoundedRectPath(ctx, cx - bw / 2 + 1.5, cy - bh / 2 + 5, bw - 3, bh - 10, 2.5);
    ctx.fill();
    // Aerodynamic nose glass
    ctx.fillStyle = glass;
    drawRoundedRectPath(ctx, cx - 4.2, cy - bh / 2 + 2.2, 8.4, 3.5, 1.4);
    ctx.fill();
    drawRoundedRectPath(ctx, cx - 4.2, cy + bh / 2 - 5.7, 8.4, 3.5, 1.4);
    ctx.fill();
    // Roof equipment pod
    ctx.fillStyle = primary;
    drawRoundedRectPath(ctx, cx - 3, cy - 10, 6, 12, 1.5);
    ctx.fill();
  } else if (modelType === 'metro_car') {
    const bw = 13;
    const segH = 21;
    const gap = 2.5;
    for (const dir of [-1, 1]) {
      const sy = dir === -1 ? cy - segH - gap / 2 : cy + gap / 2;
      ctx.fillStyle = primary;
      drawRoundedRectPath(ctx, cx - bw / 2, sy, bw, segH, 3);
      ctx.fill();
      ctx.fillStyle = accent;
      ctx.fillRect(cx - bw / 2 + 1.5, sy + 4, bw - 3, 1.5);
      ctx.fillRect(cx - bw / 2 + 1.5, sy + segH - 5.5, bw - 3, 1.5);
    }
    ctx.restore();
    ctx.fillStyle = '#1E2329';
    ctx.fillRect(cx - bw / 2 + 1, cy - gap / 2, bw - 2, gap);
    ctx.fillStyle = glass;
    ctx.fillRect(cx - 4.5, cy - segH - gap / 2 + 1, 9, 3);
  } else if (modelType === 'bus_articulated') {
    const bw = 11.5;
    // Front section
    ctx.fillStyle = primary;
    drawRoundedRectPath(ctx, cx - bw / 2, cy - 20, bw, 22, 3);
    ctx.fill();
    // Rear section
    drawRoundedRectPath(ctx, cx - bw / 2, cy + 5, bw, 15, 3);
    ctx.fill();
    ctx.restore();
    // Articulation bellows
    ctx.fillStyle = '#1E2329';
    ctx.fillRect(cx - bw / 2 + 1, cy + 1.5, bw - 2, 4);
    // White roof AC pods
    ctx.fillStyle = accent;
    drawRoundedRectPath(ctx, cx - 3.6, cy - 12, 7.2, 10, 1.5);
    ctx.fill();
    drawRoundedRectPath(ctx, cx - 3.6, cy + 8, 7.2, 8, 1.5);
    ctx.fill();
    // Front windshield
    ctx.fillStyle = glass;
    drawRoundedRectPath(ctx, cx - 4.4, cy - 19, 8.8, 3.2, 1.2);
    ctx.fill();
  } else {
    // Standard / double-decker bus
    const bw = 11.5;
    const bh = 28;
    ctx.fillStyle = primary;
    drawRoundedRectPath(ctx, cx - bw / 2, cy - bh / 2, bw, bh, 3.2);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = accent;
    drawRoundedRectPath(ctx, cx - bw / 2 + 1.8, cy - bh / 2 + 4.5, bw - 3.6, bh - 7.5, 2);
    ctx.fill();
    ctx.fillStyle = glass;
    drawRoundedRectPath(ctx, cx - 4.4, cy - bh / 2 + 1.2, 8.8, 3.2, 1.2);
    ctx.fill();
  }

  // Headlight glow pips at front (top)
  ctx.fillStyle = '#FFF7D6';
  ctx.fillRect(cx - 4.2, cy - logicalH / 2 + 6, 2, 1.4);
  ctx.fillRect(cx + 2.2, cy - logicalH / 2 + 6, 2, 1.4);

  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return {
    width: canvas.width,
    height: canvas.height,
    data: new Uint8Array(img.data.buffer),
  };
}

/**
 * Render a crisp heading-rotated 2D chevron/disc marker for `icon2d` mode.
 */
export function buildHeadingIconId(color: string, selected: boolean, underground: boolean, stale: boolean): string {
  return `hd:${color.slice(1)}:${selected ? 's' : 'u'}:${underground ? 'g' : 'f'}:${stale ? 'x' : 'l'}`;
}

export function renderHeadingIconImage(
  color: string,
  selected: boolean,
  underground: boolean,
  stale: boolean,
): { width: number; height: number; data: Uint8Array } | null {
  if (typeof document === 'undefined') return null;
  const dpr = 2;
  const size = selected ? 34 : 28;
  const canvas = document.createElement('canvas');
  canvas.width = size * dpr;
  canvas.height = size * dpr;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.scale(dpr, dpr);
  ctx.globalAlpha = stale ? 0.5 : underground ? 0.58 : 1.0;

  const c = size / 2;
  const r = selected ? 11 : 9;

  // White outer ring + shadow
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.32)';
  ctx.shadowBlur = 4;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(c, c, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.lineWidth = selected ? 2.6 : 2;
  ctx.strokeStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(c, c, r, 0, Math.PI * 2);
  ctx.stroke();

  // Sharp forward-pointing arrow (North = 0 deg)
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.moveTo(c, c - r * 0.62);
  ctx.lineTo(c + r * 0.44, c + r * 0.36);
  ctx.lineTo(c, c + r * 0.1);
  ctx.lineTo(c - r * 0.44, c + r * 0.36);
  ctx.closePath();
  ctx.fill();

  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return {
    width: canvas.width,
    height: canvas.height,
    data: new Uint8Array(img.data.buffer),
  };
}
