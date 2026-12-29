import { useEffect, useRef } from 'react';
import {
  Animated,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, Polygon, Rect, Stop } from 'react-native-svg';
import { MOBILE_LANGUAGES, getMobileStrings, type MobileLang } from '../i18n';
import { FONT, PALETTE, getSurfaceTokens, type MapTheme } from '../theme';
import type { QualityTier, UiTheme, VehicleRenderMode } from '../stores/transitStore';
import { CloseIcon, GlobeIcon, MoonIcon, SunIcon } from './TransitIcons';

interface LayersModalProps {
  visible: boolean;
  uiTheme: UiTheme;
  language: MobileLang;
  theme: MapTheme;
  bottomInset: number;
  cityName: string;
  regionLabel: string;
  quality: QualityTier;
  vehicleRenderMode: VehicleRenderMode;
  show3DModels: boolean;
  showMarkers: boolean;
  showUnderground: boolean;
  is3DTilt: boolean;
  onClose: () => void;
  onOpenCityPicker: () => void;
  onSelectUiTheme: (uiTheme: UiTheme) => void;
  onSelectLanguage: (language: MobileLang) => void;
  onSelectTheme: (theme: MapTheme) => void;
  onSelectQuality: (quality: QualityTier) => void;
  onSelectVehicleMode: (mode: VehicleRenderMode) => void;
  onToggleMarkers: () => void;
  onToggleUnderground: () => void;
  onToggleTilt: () => void;
}

/** 1:1 SVG port of apps/web's 6-mode MapStylePreview thumbnails. */
function MapStylePreview({ id }: { id: MapTheme }) {
  if (id === 'open-dark') {
    return (
      <Svg width="100%" height="100%" viewBox="0 0 88 88">
        <Rect width={88} height={88} fill="#17191c" />
        <Path d="M0 54 C18 46, 30 62, 46 58 C62 54, 72 68, 88 64 L88 88 L0 88 Z" fill="#102133" />
        <Rect x={8} y={10} width={22} height={18} rx={3} fill="#202429" />
        <Rect x={38} y={8} width={20} height={22} rx={3} fill="#22272c" />
        <Rect x={64} y={12} width={16} height={18} rx={3} fill="#1f2328" />
        <Path d="M0 32 L88 26" stroke="#3c434d" strokeWidth={3.5} fill="none" />
        <Path d="M34 0 L30 88" stroke="#535c69" strokeWidth={4} fill="none" />
        <Circle cx={32} cy={30} r={4} fill="#38bdf8" stroke="#17191c" strokeWidth={1.5} />
        <Circle cx={61} cy={28} r={3.5} fill="#f37338" stroke="#17191c" strokeWidth={1.5} />
      </Svg>
    );
  }
  if (id === 'mapbox-3d') {
    return (
      <Svg width="100%" height="100%" viewBox="0 0 88 88">
        <Rect width={88} height={88} fill="#ebe7e0" />
        <Path d="M0 58 C24 52, 48 64, 88 58 L88 88 L0 88 Z" fill="#9bc2eb" />
        <Polygon points="10,34 26,26 42,34 26,42" fill="#d8cfc3" />
        <Polygon points="10,34 26,42 26,56 10,48" fill="#bdb3a4" />
        <Polygon points="26,42 42,34 42,48 26,56" fill="#cfc5b8" />
        <Polygon points="44,18 62,10 78,18 60,26" fill="#e2d9cd" />
        <Polygon points="44,18 60,26 60,46 44,38" fill="#b7ada0" />
        <Polygon points="60,26 78,18 78,38 60,46" fill="#cbc1b3" />
        <Circle cx={28} cy={60} r={4} fill="#007AC9" stroke="#ffffff" strokeWidth={1.5} />
      </Svg>
    );
  }
  if (id === 'osm-standard') {
    return (
      <Svg width="100%" height="100%" viewBox="0 0 88 88">
        <Rect width={88} height={88} fill="#f2efe9" />
        <Path d="M0 58 C24 52, 48 64, 88 58 L88 88 L0 88 Z" fill="#aad3df" />
        <Rect x={8} y={34} width={22} height={14} rx={4} fill="#cdebb0" />
        <Rect x={62} y={32} width={18} height={16} rx={4} fill="#cdebb0" />
        <Path d="M0 28 L88 22" stroke="#ffffff" strokeWidth={5} fill="none" />
        <Path d="M0 28 L88 22" stroke="#fcd6a4" strokeWidth={2.4} fill="none" />
        <Path d="M36 0 L30 88" stroke="#ffffff" strokeWidth={5.5} fill="none" />
        <Path d="M36 0 L30 88" stroke="#f9b29c" strokeWidth={2.6} fill="none" />
        <Circle cx={34} cy={26} r={4} fill="#7ebc6f" stroke="#ffffff" strokeWidth={1.6} />
        <Circle cx={62} cy={40} r={3.6} fill="#007AC9" stroke="#ffffff" strokeWidth={1.4} />
      </Svg>
    );
  }
  if (id === 'mapbox-2d-overlay') {
    return (
      <Svg width="100%" height="100%" viewBox="0 0 88 88">
        <Rect width={88} height={88} fill="#f6f6f4" />
        <Path d="M0 64 C24 58, 56 70, 88 62 L88 88 L0 88 Z" fill="#d9e7f4" />
        <Path d="M0 28 L88 22" stroke="#e2e2de" strokeWidth={3.2} fill="none" />
        <Path d="M30 0 L28 88" stroke="#e2e2de" strokeWidth={3.5} fill="none" />
        <Path d="M10 48 C28 32, 50 42, 78 20" stroke="#007AC9" strokeWidth={3.2} fill="none" />
        <Path d="M16 14 C36 28, 48 54, 72 62" stroke="#008151" strokeWidth={2.8} fill="none" />
        <Circle cx={44} cy={37} r={4} fill="#007AC9" stroke="#ffffff" strokeWidth={1.5} />
      </Svg>
    );
  }
  if (id === 'google-satellite') {
    return (
      <Svg width="100%" height="100%" viewBox="0 0 88 88">
        <Defs>
          <LinearGradient id="mobSatLand" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0%" stopColor="#3f5236" />
            <Stop offset="50%" stopColor="#4f5f40" />
            <Stop offset="100%" stopColor="#2f3f2c" />
          </LinearGradient>
          <LinearGradient id="mobSatWater" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0%" stopColor="#1d3b4d" />
            <Stop offset="100%" stopColor="#112736" />
          </LinearGradient>
        </Defs>
        <Rect width={88} height={88} fill="url(#mobSatLand)" />
        <Path
          d="M0 56 C20 48, 34 62, 52 56 C68 50, 76 64, 88 60 L88 88 L0 88 Z"
          fill="url(#mobSatWater)"
        />
        <Polygon points="6,8 28,6 26,28 4,26" fill="#6b7263" opacity={0.7} />
        <Polygon points="36,10 56,12 52,32 34,30" fill="#828275" opacity={0.6} />
        <Polygon points="64,6 82,8 80,28 62,26" fill="#5b6652" opacity={0.75} />
        <Polygon points="10,34 30,36 28,46 8,44" fill="#2d4429" opacity={0.85} />
        <Path d="M0 32 L88 26" stroke="#c7c2b6" strokeWidth={2.4} opacity={0.65} fill="none" />
        <Path d="M32 0 L28 58" stroke="#d4cfc4" strokeWidth={2.6} opacity={0.7} fill="none" />
        <Circle cx={30} cy={29} r={4} fill="#007AC9" stroke="#ffffff" strokeWidth={1.5} />
        <Circle cx={62} cy={26} r={3.5} fill="#008151" stroke="#ffffff" strokeWidth={1.4} />
      </Svg>
    );
  }
  return (
    <Svg width="100%" height="100%" viewBox="0 0 88 88">
      <Rect width={88} height={88} fill="#f3f0ea" />
      <Path d="M0 54 C18 46, 30 62, 46 58 C62 54, 72 68, 88 64 L88 88 L0 88 Z" fill="#a8cbf2" />
      <Rect x={8} y={34} width={20} height={14} rx={4} fill="#cfe5bc" />
      <Rect x={64} y={34} width={18} height={16} rx={4} fill="#d5e8c4" />
      <Rect x={8} y={10} width={20} height={16} rx={3} fill="#e2ddd4" />
      <Rect x={38} y={8} width={18} height={18} rx={3} fill="#e2ddd4" />
      <Rect x={64} y={10} width={16} height={16} rx={3} fill="#e2ddd4" />
      <Path d="M0 31 L88 25" stroke="#ffffff" strokeWidth={5} fill="none" />
      <Path d="M0 31 L88 25" stroke="#f6cf78" strokeWidth={2.4} fill="none" />
      <Path d="M33 0 L29 88" stroke="#ffffff" strokeWidth={5.5} fill="none" />
      <Path d="M33 0 L29 88" stroke="#f4c563" strokeWidth={2.6} fill="none" />
      <Path d="M60 0 L62 66" stroke="#ffffff" strokeWidth={3.2} fill="none" />
      <Circle cx={31} cy={29} r={4} fill="#007AC9" stroke="#ffffff" strokeWidth={1.5} />
      <Circle cx={61} cy={27} r={3.5} fill="#008151" stroke="#ffffff" strokeWidth={1.4} />
    </Svg>
  );
}

/** Custom 1:1 port of web's `.editorial-switch` (replaces ugly native OS Switch). */
function EditorialSwitch({
  checked,
  uiTheme,
  label,
  description,
  onToggle,
}: {
  checked: boolean;
  uiTheme: UiTheme;
  label: string;
  description: string;
  onToggle: () => void;
}) {
  const s = getSurfaceTokens(uiTheme);
  const tx = useRef(new Animated.Value(checked ? 20 : 0)).current;

  useEffect(() => {
    Animated.spring(tx, {
      toValue: checked ? 20 : 0,
      useNativeDriver: true,
      damping: 22,
      stiffness: 280,
      mass: 0.7,
    }).start();
  }, [checked, tx]);

  const activeTrackColor =
    uiTheme === 'dark' ? PALETTE.lightSignalOrange : PALETTE.inkBlack;

  return (
    <Pressable
      onPress={onToggle}
      style={styles.switchRow}
      accessibilityRole="switch"
      accessibilityState={{ checked }}
      accessibilityLabel={label}
    >
      <View style={styles.switchCopy}>
        <Text style={[styles.switchTitle, { color: s.textPrimary }]}>{label}</Text>
        <Text style={[styles.switchDesc, { color: s.textMuted }]}>{description}</Text>
      </View>
      <View
        style={[
          styles.track,
          {
            backgroundColor: checked ? activeTrackColor : s.subtleBg,
            borderColor: checked ? activeTrackColor : s.borderStrong,
          },
        ]}
      >
        <Animated.View
          style={[
            styles.thumb,
            { transform: [{ translateX: tx }] },
          ]}
        />
      </View>
    </Pressable>
  );
}

const STYLE_META: Array<{ id: MapTheme; label: string; provider: string }> = [
  { id: 'mapbox-3d', label: '3D Base', provider: 'Mapbox' },
  { id: 'mapbox-2d-overlay', label: '2D Overlay', provider: 'Mapbox' },
  { id: 'google-satellite', label: 'Satellite', provider: 'Google' },
  { id: 'open-bright', label: 'Bright', provider: 'OpenFreeMap' },
  { id: 'open-dark', label: 'Dark', provider: 'OpenFreeMap' },
  { id: 'osm-standard', label: 'OSM', provider: 'OpenStreetMap' },
];

const VEHICLE_MODES: Array<{ id: VehicleRenderMode; label: string }> = [
  { id: 'auto', label: 'Auto' },
  { id: '3d', label: '3D' },
  { id: 'icon2d', label: '2D Icon' },
  { id: 'illustration2d', label: '2D' },
];

const QUALITY_TIERS: Array<{ id: QualityTier; label: string }> = [
  { id: 'high', label: 'High' },
  { id: 'balanced', label: 'Balanced' },
  { id: 'battery_saver', label: 'Battery' },
];

export function LayersModal({
  visible,
  uiTheme,
  language,
  theme,
  bottomInset,
  cityName,
  regionLabel,
  quality,
  vehicleRenderMode,
  showMarkers,
  showUnderground,
  is3DTilt,
  onClose,
  onOpenCityPicker,
  onSelectUiTheme,
  onSelectLanguage,
  onSelectTheme,
  onSelectQuality,
  onSelectVehicleMode,
  onToggleMarkers,
  onToggleUnderground,
  onToggleTilt,
}: LayersModalProps) {
  const s = getSurfaceTokens(uiTheme);
  const t = getMobileStrings(language);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable
          style={[
            styles.card,
            {
              backgroundColor: s.cardBg,
              borderColor: s.border,
              paddingBottom: bottomInset + 20,
            },
          ]}
          onPress={(e) => e.stopPropagation()}
        >
          <View style={styles.handleWrap}>
            <View style={[styles.handle, { backgroundColor: s.borderStrong }]} />
          </View>

          <View style={styles.header}>
            <View style={styles.eyebrowRow}>
              <View style={styles.eyebrowDot} />
              <Text style={[styles.eyebrow, { color: s.textMuted }]}>{t.settingsEyebrow}</Text>
            </View>
            <Pressable
              onPress={onClose}
              style={[styles.closeBtn, { borderColor: s.border }]}
              accessibilityLabel="Close display panel"
            >
              <CloseIcon size={14} color={s.textSecondary} />
            </Pressable>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.body}>
            {/* Map Style SVG Preview Cards (1:1 web mirror) */}
            <View style={styles.section}>
              <Text style={[styles.sectionLabel, { color: s.textMuted }]}>{t.mapStyle}</Text>
              <View style={[styles.styleRow, { flexWrap: 'wrap' }]}>
                {STYLE_META.map((item) => {
                  const active = theme === item.id;
                  return (
                    <Pressable
                      key={item.id}
                      onPress={() => onSelectTheme(item.id)}
                      style={[
                        styles.styleCard,
                        {
                          width: '31%',
                          flexGrow: 0,
                          backgroundColor: s.subtleBg,
                          borderColor: active ? PALETTE.lightSignalOrange : s.border,
                        },
                      ]}
                    >
                      <View style={[styles.thumbWrap, { borderColor: s.border }]}>
                        <MapStylePreview id={item.id} />
                      </View>
                      <Text
                        style={[
                          styles.styleCardLabel,
                          { color: active ? s.textPrimary : s.textSecondary },
                        ]}
                        numberOfLines={1}
                      >
                        {item.label}
                      </Text>
                      <Text
                        style={{
                          fontFamily: FONT.regular,
                          fontSize: 9.5,
                          color: s.textMuted,
                          marginTop: -2,
                        }}
                        numberOfLines={1}
                      >
                        {item.provider}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              {theme === 'google-satellite' ? (
                <View
                  style={[
                    styles.satNote,
                    { backgroundColor: s.subtleBg, borderColor: s.border },
                  ]}
                >
                  <Text style={[styles.satNoteText, { color: s.textMuted }]}>
                    {t.archivedSatelliteLong}
                  </Text>
                </View>
              ) : null}
            </View>

            {/* Vehicle Style Pills */}
            <View style={styles.section}>
              <Text style={[styles.sectionLabel, { color: s.textMuted }]}>{t.vehicleStyle}</Text>
              <View style={styles.pillGrid}>
                {VEHICLE_MODES.map((m) => {
                  const active = vehicleRenderMode === m.id;
                  return (
                    <Pressable
                      key={m.id}
                      onPress={() => onSelectVehicleMode(m.id)}
                      style={[
                        styles.segPill,
                        {
                          backgroundColor: active ? s.activeBg : s.subtleBg,
                          borderColor: active ? s.activeBg : s.borderStrong,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.segPillText,
                          { color: active ? s.activeText : s.textPrimary },
                        ]}
                      >
                        {m.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* Custom Editorial Switches */}
            <View style={styles.switchList}>
              <EditorialSwitch
                checked={showMarkers}
                uiTheme={uiTheme}
                label={t.routeBadges}
                description={t.routeBadgesDesc}
                onToggle={onToggleMarkers}
              />
              <EditorialSwitch
                checked={showUnderground}
                uiTheme={uiTheme}
                label={t.undergroundLines}
                description={t.undergroundLinesDesc}
                onToggle={onToggleUnderground}
              />
              <EditorialSwitch
                checked={is3DTilt}
                uiTheme={uiTheme}
                label={t.perspective3d}
                description={t.perspective3dDesc}
                onToggle={onToggleTilt}
              />
            </View>

            {/* Divider */}
            <View style={[styles.divider, { backgroundColor: s.border }]} />

            {/* App Appearance (Light / Dark) — decoupled from basemap */}
            <View style={styles.section}>
              <Text style={[styles.sectionLabel, { color: s.textMuted }]}>{t.appearance}</Text>
              <View style={styles.pillGrid}>
                <Pressable
                  onPress={() => onSelectUiTheme('light')}
                  style={[
                    styles.segPillWide,
                    {
                      backgroundColor: uiTheme === 'light' ? s.activeBg : s.subtleBg,
                      borderColor: uiTheme === 'light' ? s.activeBg : s.borderStrong,
                    },
                  ]}
                >
                  <SunIcon
                    size={15}
                    color={uiTheme === 'light' ? s.activeText : s.textPrimary}
                  />
                  <Text
                    style={[
                      styles.segPillText,
                      { color: uiTheme === 'light' ? s.activeText : s.textPrimary },
                    ]}
                  >
                    {t.light}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => onSelectUiTheme('dark')}
                  style={[
                    styles.segPillWide,
                    {
                      backgroundColor: uiTheme === 'dark' ? s.activeBg : s.subtleBg,
                      borderColor: uiTheme === 'dark' ? s.activeBg : s.borderStrong,
                    },
                  ]}
                >
                  <MoonIcon
                    size={14}
                    color={uiTheme === 'dark' ? s.activeText : s.textPrimary}
                  />
                  <Text
                    style={[
                      styles.segPillText,
                      { color: uiTheme === 'dark' ? s.activeText : s.textPrimary },
                    ]}
                  >
                    {t.dark}
                  </Text>
                </Pressable>
              </View>
            </View>

            {/* Language Selector */}
            <View style={styles.section}>
              <Text style={[styles.sectionLabel, { color: s.textMuted }]}>{t.language}</Text>
              <View style={styles.langGrid}>
                {MOBILE_LANGUAGES.map((lang) => {
                  const active = language === lang.code;
                  return (
                    <Pressable
                      key={lang.code}
                      onPress={() => onSelectLanguage(lang.code)}
                      style={[
                        styles.langPill,
                        {
                          backgroundColor: active ? s.activeBg : s.subtleBg,
                          borderColor: active ? s.activeBg : s.borderStrong,
                        },
                      ]}
                    >
                      <Text style={styles.langFlag}>{lang.flag}</Text>
                      <Text
                        style={[
                          styles.segPillText,
                          { color: active ? s.activeText : s.textPrimary },
                        ]}
                      >
                        {lang.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* Rendering Quality */}
            <View style={styles.section}>
              <Text style={[styles.sectionLabel, { color: s.textMuted }]}>{t.quality}</Text>
              <View style={styles.pillGrid}>
                {QUALITY_TIERS.map((q) => {
                  const active = quality === q.id;
                  return (
                    <Pressable
                      key={q.id}
                      onPress={() => onSelectQuality(q.id)}
                      style={[
                        styles.segPill,
                        {
                          backgroundColor: active ? s.activeBg : s.subtleBg,
                          borderColor: active ? s.activeBg : s.borderStrong,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.segPillText,
                          { color: active ? s.activeText : s.textPrimary },
                        ]}
                      >
                        {q.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* Region / City Switcher */}
            <View style={styles.section}>
              <Text style={[styles.sectionLabel, { color: s.textMuted }]}>{t.regionCity}</Text>
              <Pressable
                onPress={() => {
                  onClose();
                  onOpenCityPicker();
                }}
                style={[styles.regionRow, { backgroundColor: s.subtleBg, borderColor: s.border }]}
              >
                <GlobeIcon size={18} color={PALETTE.infoBlue} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.switchTitle, { color: s.textPrimary }]}>{cityName}</Text>
                  <Text style={[styles.switchDesc, { color: s.textMuted }]} numberOfLines={1}>
                    {regionLabel}
                  </Text>
                </View>
                <Text style={[styles.changeLink, { color: PALETTE.lightSignalOrange }]}>
                  {t.change}
                </Text>
              </Pressable>
            </View>

            {/* Attribution Footer */}
            <View style={[styles.footerNote, { borderTopColor: s.border }]}>
              <Text style={[styles.attributionText, { color: s.textMuted }]}>
                {t.dataSources}: HSL / Digitransit · Fintraffic · Nysse · Föli (CC BY 4.0) · Entur
                (NLOD) · OpenFreeMap / © OpenStreetMap · Esri
              </Text>
              <Text style={[styles.attributionText, { color: s.textMuted }]}>{t.vizOnly}</Text>
            </View>
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(14, 14, 13, 0.48)',
    justifyContent: 'flex-end',
  },
  card: {
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    borderWidth: 1,
    borderBottomWidth: 0,
    paddingHorizontal: 22,
    paddingTop: 6,
    maxHeight: '86%',
  },
  handleWrap: { alignItems: 'center', paddingVertical: 6 },
  handle: { width: 36, height: 4, borderRadius: 2 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  eyebrowRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  eyebrowDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: PALETTE.lightSignalOrange,
  },
  eyebrow: {
    fontFamily: FONT.bold,
    fontSize: 11,
    letterSpacing: 0.7,
    textTransform: 'uppercase',
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { gap: 16, paddingBottom: 10 },
  section: { gap: 8 },
  sectionLabel: {
    fontFamily: FONT.bold,
    fontSize: 10.5,
    letterSpacing: 0.7,
    textTransform: 'uppercase',
  },
  styleRow: { flexDirection: 'row', gap: 10 },
  styleCard: {
    flex: 1,
    borderRadius: 18,
    borderWidth: 1.5,
    padding: 6,
    gap: 6,
    alignItems: 'center',
  },
  thumbWrap: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: 1,
  },
  styleCardLabel: {
    fontFamily: FONT.semiBold,
    fontSize: 11.5,
    lineHeight: 14,
  },
  satNote: {
    paddingVertical: 8,
    paddingHorizontal: 11,
    borderRadius: 12,
    borderWidth: 1,
  },
  satNoteText: {
    fontFamily: FONT.regular,
    fontSize: 11,
    lineHeight: 15,
  },
  pillGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  segPill: {
    height: 34,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segPillWide: {
    flex: 1,
    height: 36,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  segPillText: {
    fontFamily: FONT.semiBold,
    fontSize: 12.5,
  },
  langGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  langPill: {
    width: '48.8%',
    height: 38,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  langFlag: { fontSize: 15 },
  switchList: { gap: 13 },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  switchCopy: { flex: 1, gap: 1 },
  switchTitle: { fontFamily: FONT.medium, fontSize: 14.5, letterSpacing: -0.1 },
  switchDesc: { fontFamily: FONT.regular, fontSize: 11.5, lineHeight: 15 },
  track: {
    width: 46,
    height: 26,
    borderRadius: 13,
    borderWidth: 1.5,
    padding: 2,
    justifyContent: 'center',
  },
  thumb: {
    width: 19,
    height: 19,
    borderRadius: 9.5,
    backgroundColor: '#ffffff',
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
  divider: { height: 1 },
  regionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  changeLink: { fontFamily: FONT.bold, fontSize: 12.5 },
  footerNote: {
    borderTopWidth: 1,
    paddingTop: 12,
    gap: 4,
  },
  attributionText: {
    fontFamily: FONT.regular,
    fontSize: 11,
    lineHeight: 15,
  },
});
