import { useEffect, useRef } from 'react';
import {
  Animated,
  Linking,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { UnifiedVehicle } from '@interscope/shared-types';
import { getMobileStrings, type MobileLang } from '../i18n';
import type { UiTheme } from '../stores/transitStore';
import {
  FONT,
  MODEL_LABELS,
  MODE_META,
  PALETTE,
  getSurfaceTokens,
  resolveVehicleAccentColor,
} from '../theme';
import { formatDelayDelta, getOperatorTicketUrl } from '../utils/tickets';
import { ArrowUpRightIcon, CloseIcon, ModeIcon } from './TransitIcons';

export const INSPECTOR_SNAP_HEIGHTS = [70, 292, 344] as const;
const SNAP_HEIGHTS = INSPECTOR_SNAP_HEIGHTS;

interface BottomInspectorSheetProps {
  uiTheme: UiTheme;
  language: MobileLang;
  bottomOffset: number;
  cityName: string;
  streamConnected: boolean;
  vehicleCount: number;
  mapReady: boolean;
  snap: 0 | 1 | 2;
  selectedVehicle: UnifiedVehicle | null;
  followingVehicleId: string | null;
  onSnapChange: (snap: 0 | 1 | 2) => void;
  onToggleFollow: () => void;
  onClearVehicle: () => void;
}

/**
 * 1:1 mobile mirror of apps/web's `.vehicle-inspector-card` design system:
 * - Livery-colored outer border (e.g. #FF6319 orange for HSL trunk buses)
 * - Eyebrow dot + 44×44 circular mode avatar + 2×2 rounded-16 telemetry grid
 * - Pill-shaped Follow & Official Tickets ↗ actions matching globals.css tokens
 */
export function BottomInspectorSheet({
  uiTheme,
  language,
  bottomOffset,
  cityName,
  streamConnected,
  vehicleCount,
  mapReady,
  snap,
  selectedVehicle,
  followingVehicleId,
  onSnapChange,
  onToggleFollow,
  onClearVehicle,
}: BottomInspectorSheetProps) {
  const s = getSurfaceTokens(uiTheme);
  const t = getMobileStrings(language);
  const animatedHeight = useRef(new Animated.Value(SNAP_HEIGHTS[snap])).current;
  const startHeightRef = useRef<number>(SNAP_HEIGHTS[snap]);

  useEffect(() => {
    Animated.spring(animatedHeight, {
      toValue: SNAP_HEIGHTS[snap],
      useNativeDriver: false,
      damping: 26,
      stiffness: 240,
      mass: 0.85,
    }).start();
  }, [snap, animatedHeight]);

  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_evt, g) => Math.abs(g.dy) > 8,
      onPanResponderGrant: () => {
        animatedHeight.stopAnimation((val) => {
          startHeightRef.current = val;
        });
      },
      onPanResponderMove: (_evt, g) => {
        const next = Math.max(
          SNAP_HEIGHTS[0] - 10,
          Math.min(SNAP_HEIGHTS[2] + 18, startHeightRef.current - g.dy),
        );
        animatedHeight.setValue(next);
      },
      onPanResponderRelease: (_evt, g) => {
        const current = startHeightRef.current - g.dy;
        let target: 0 | 1 | 2 = 0;
        if (g.vy < -0.5) target = current > SNAP_HEIGHTS[1] - 40 ? 2 : 1;
        else if (g.vy > 0.5) target = current < SNAP_HEIGHTS[1] + 40 ? 0 : 1;
        else {
          const d0 = Math.abs(current - SNAP_HEIGHTS[0]);
          const d1 = Math.abs(current - SNAP_HEIGHTS[1]);
          const d2 = Math.abs(current - SNAP_HEIGHTS[2]);
          target = d2 <= d1 && d2 <= d0 ? 2 : d1 <= d0 ? 1 : 0;
        }
        onSnapChange(target);
      },
    }),
  ).current;

  const meta = selectedVehicle ? MODE_META[selectedVehicle.mode] : null;
  const modeLabel = selectedVehicle ? t.modes[selectedVehicle.mode] : '';
  const delay = selectedVehicle ? formatDelayDelta(selectedVehicle.delaySeconds) : null;
  const isFollowing = Boolean(selectedVehicle && followingVehicleId === selectedVehicle.id);
  const accentColor = selectedVehicle
    ? resolveVehicleAccentColor(selectedVehicle.asset.liveryId, selectedVehicle.mode)
    : PALETTE.lightSignalOrange;
  const titleText = selectedVehicle
    ? selectedVehicle.route
      ? `${modeLabel} ${selectedVehicle.route}`
      : modeLabel
    : '';

  return (
    <Animated.View
      style={[
        styles.sheet,
        {
          height: animatedHeight,
          bottom: bottomOffset,
          backgroundColor: s.cardBg,
          borderColor: selectedVehicle && meta ? accentColor : s.border,
          borderWidth: selectedVehicle ? 1.5 : 1,
        },
      ]}
    >
      {/* Drag Handle */}
      <View {...panResponder.panHandlers} style={styles.handleWrap}>
        <View style={[styles.handle, { backgroundColor: s.borderStrong }]} />

        {!selectedVehicle ? (
          <View style={styles.peekRow}>
            <View
              style={[
                styles.liveDot,
                {
                  backgroundColor: streamConnected ? PALETTE.liveGreen : PALETTE.signalOrange,
                },
              ]}
            />
            <View style={styles.peekCopy}>
              <Text style={[styles.peekTitle, { color: s.textPrimary }]} numberOfLines={1}>
                {streamConnected
                  ? t.liveIn(vehicleCount, cityName)
                  : mapReady
                    ? t.reconnecting
                    : t.loadingMap}
              </Text>
              <Text style={[styles.peekSub, { color: s.textMuted }]} numberOfLines={1}>
                {t.tapVehicleHint}
              </Text>
            </View>
          </View>
        ) : (
          <View style={styles.selectedHeaderWrap}>
            <View style={styles.eyebrowRow}>
              <View style={[styles.eyebrowDot, { backgroundColor: accentColor }]} />
              <Text style={[styles.eyebrowText, { color: s.textMuted }]}>
                {selectedVehicle.operator} · {selectedVehicle.status.toUpperCase()}
              </Text>
              {selectedVehicle.position.level === 'underground' ? (
                <View style={[styles.levelBadge, { backgroundColor: s.subtleBg }]}>
                  <Text style={[styles.levelBadgeText, { color: s.textSecondary }]}>
                    {t.underground}
                  </Text>
                </View>
              ) : null}
            </View>

            <View style={styles.inspectorHeader}>
              <View style={styles.inspectorIdentity}>
                <View style={[styles.modeAvatar, { backgroundColor: accentColor }]}>
                  <ModeIcon mode={selectedVehicle.mode} size={22} color="#ffffff" />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[styles.inspectorTitle, { color: s.textPrimary }]} numberOfLines={1}>
                    {titleText}
                  </Text>
                  <Text
                    style={[styles.inspectorHeadsign, { color: s.textSecondary }]}
                    numberOfLines={1}
                  >
                    {selectedVehicle.headsign
                      ? t.toward(selectedVehicle.headsign)
                      : selectedVehicle.city}
                  </Text>
                </View>
              </View>

              <Pressable
                onPress={onClearVehicle}
                style={[styles.closeCircle, { borderColor: s.border }]}
                accessibilityLabel="Close vehicle details"
              >
                <CloseIcon size={15} color={s.textSecondary} />
              </Pressable>
            </View>
          </View>
        )}
      </View>

      {selectedVehicle && meta && snap >= 1 ? (
        <ScrollView
          style={styles.scrollBody}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.telemetryGrid}>
            <View style={[styles.telemetryCell, { backgroundColor: s.subtleBg }]}>
              <Text style={[styles.telemetryLabel, { color: s.textMuted }]}>{t.speed}</Text>
              <Text style={[styles.telemetryValue, { color: s.textPrimary }]}>
                {selectedVehicle.position.speedMs !== null
                  ? `${Math.round(selectedVehicle.position.speedMs * 3.6)} km/h`
                  : 'N/A'}
              </Text>
            </View>
            <View style={[styles.telemetryCell, { backgroundColor: s.subtleBg }]}>
              <Text style={[styles.telemetryLabel, { color: s.textMuted }]}>{t.schedule}</Text>
              <Text
                style={[
                  styles.telemetryValue,
                  {
                    color: delay?.delayed
                      ? PALETTE.signalOrange
                      : delay?.early
                        ? PALETTE.liveGreen
                        : s.textPrimary,
                  },
                ]}
              >
                {delay?.text ?? 'N/A'}
              </Text>
            </View>
            <View style={[styles.telemetryCell, { backgroundColor: s.subtleBg }]}>
              <Text style={[styles.telemetryLabel, { color: s.textMuted }]}>{t.heading}</Text>
              <Text style={[styles.telemetryValue, { color: s.textPrimary }]}>
                {selectedVehicle.position.bearing !== null
                  ? `${Math.round(selectedVehicle.position.bearing)}°`
                  : 'N/A'}
              </Text>
            </View>
            <View style={[styles.telemetryCell, { backgroundColor: s.subtleBg }]}>
              <Text style={[styles.telemetryLabel, { color: s.textMuted }]}>{t.vehicle}</Text>
              <Text
                style={[styles.telemetryValue, { color: s.textPrimary, fontSize: 13 }]}
                numberOfLines={1}
              >
                {MODEL_LABELS[selectedVehicle.asset.modelType] ?? modeLabel}
              </Text>
            </View>
          </View>

          <View style={styles.actionsRow}>
            <Pressable
              onPress={onToggleFollow}
              style={[
                styles.primaryBtn,
                {
                  backgroundColor: isFollowing ? accentColor : s.activeBg,
                  borderColor: isFollowing ? accentColor : s.activeBg,
                },
              ]}
            >
              <Text
                style={[
                  styles.primaryBtnText,
                  { color: isFollowing ? '#ffffff' : s.activeText },
                ]}
              >
                {isFollowing ? t.following : t.follow}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => {
                const url = getOperatorTicketUrl(
                  selectedVehicle.region,
                  selectedVehicle.operator,
                );
                void Linking.openURL(url);
              }}
              style={[styles.secondaryBtn, { borderColor: s.borderStrong }]}
            >
              <Text style={[styles.secondaryBtnText, { color: s.textPrimary }]}>
                {t.officialTickets}
              </Text>
              <ArrowUpRightIcon size={14} color={s.textPrimary} />
            </Pressable>
          </View>

          <Text style={[styles.attribution, { color: s.textMuted }]}>
            {t.sourcePrefix}: {selectedVehicle.attribution.source} ({selectedVehicle.attribution.license})
          </Text>
        </ScrollView>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  sheet: {
    position: 'absolute',
    left: 12,
    right: 12,
    borderRadius: 28,
    paddingHorizontal: 18,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.16,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 8 },
    elevation: 10,
  },
  handleWrap: { paddingTop: 8, paddingBottom: 10, gap: 8 },
  handle: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2 },
  peekRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  liveDot: { width: 9, height: 9, borderRadius: 4.5 },
  peekCopy: { flex: 1, minWidth: 0 },
  peekTitle: { fontFamily: FONT.bold, fontSize: 14.5, letterSpacing: -0.2 },
  peekSub: { fontFamily: FONT.regular, fontSize: 11.5, marginTop: 1 },
  selectedHeaderWrap: { gap: 6 },
  eyebrowRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  eyebrowDot: { width: 7, height: 7, borderRadius: 3.5 },
  eyebrowText: { fontFamily: FONT.bold, fontSize: 10.5, letterSpacing: 0.7 },
  levelBadge: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999 },
  levelBadgeText: { fontFamily: FONT.bold, fontSize: 9.5, letterSpacing: 0.5 },
  inspectorHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  inspectorIdentity: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1, minWidth: 0 },
  modeAvatar: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  inspectorTitle: { fontFamily: FONT.semiBold, fontSize: 22, letterSpacing: -0.4, lineHeight: 25 },
  inspectorHeadsign: { fontFamily: FONT.regular, fontSize: 13.5, marginTop: 1 },
  closeCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollBody: { flex: 1 },
  scrollContent: { gap: 12, paddingBottom: 16 },
  telemetryGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  telemetryCell: {
    width: '48.6%',
    borderRadius: 16,
    paddingVertical: 10,
    paddingHorizontal: 12,
    gap: 2,
  },
  telemetryLabel: { fontFamily: FONT.bold, fontSize: 10.5, letterSpacing: 0.6, textTransform: 'uppercase' },
  telemetryValue: { fontFamily: FONT.semiBold, fontSize: 15, letterSpacing: -0.2 },
  actionsRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  primaryBtn: {
    flex: 1,
    height: 42,
    paddingHorizontal: 18,
    borderRadius: 21,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: { fontFamily: FONT.semiBold, fontSize: 14, letterSpacing: -0.2 },
  secondaryBtn: {
    height: 42,
    paddingHorizontal: 16,
    borderRadius: 21,
    borderWidth: 1.5,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  secondaryBtnText: { fontFamily: FONT.semiBold, fontSize: 13.5, letterSpacing: -0.2 },
  followSubRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  followSubPill: {
    flex: 1,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  followSubText: { fontFamily: FONT.semiBold, fontSize: 12, letterSpacing: -0.1 },
  attribution: { fontFamily: FONT.regular, fontSize: 11, lineHeight: 15 },
});
