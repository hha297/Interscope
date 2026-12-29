import { useCallback, useEffect, useRef, useState, type ComponentType } from 'react';
import {
  ActivityIndicator,
  AppState,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  ChakraPetch_400Regular,
  ChakraPetch_500Medium,
  ChakraPetch_600SemiBold,
  ChakraPetch_700Bold,
  useFonts,
} from '@expo-google-fonts/chakra-petch';
import * as Location from 'expo-location';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import {
  BRIDGE_CONTRACT_VERSION,
  parseWebToRNMessage,
  serializeBridgeMessage,
  type RNToWebMessage,
} from '@interscope/bridge-contract';
import {
  haversineDistanceMeters,
  type CityInfo,
  type RegionInfo,
  type TransportMode,
} from '@interscope/shared-types';
import {
  BottomInspectorSheet,
  INSPECTOR_SNAP_HEIGHTS,
} from './src/components/BottomInspectorSheet';
import { CityPickerModal } from './src/components/CityPickerModal';
import { LayersModal } from './src/components/LayersModal';
import {
  ChevronDownIcon,
  CloseIcon,
  LayersIcon,
  LocateIcon,
  ModeIcon,
  MoonIcon,
  RecenterIcon,
  SearchIcon,
  SunIcon,
} from './src/components/TransitIcons';
import { getMobileStrings } from './src/i18n';
import { useTransitStore } from './src/stores/transitStore';
import { FONT, MODE_META, PALETTE, getSurfaceTokens } from './src/theme';

const ALL_MODES: TransportMode[] = ['bus', 'tram', 'metro', 'train', 'ferry'];

const FLAGS: Record<string, string> = {
  FI: '🇫🇮',
  EE: '🇪🇪',
  NO: '🇳🇴',
  SE: '🇸🇪',
  DK: '🇩🇰',
};

const API_BASE_URL =
  ((globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env
    ?.EXPO_PUBLIC_API_URL) ?? 'http://localhost:8080';

// Points to the zero-chrome pure map canvas route so native UI never overlaps web HUD.
const VIEWER_SOURCE_URI =
  ((globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env
    ?.EXPO_PUBLIC_VIEWER_URL) ?? 'http://localhost:3000/embed/map?region=fi-hsl';

// React 19 JSX types mismatch with react-native-webview class component signature.
const TypedWebView = WebView as unknown as ComponentType<{
  ref?: React.Ref<WebView | null>;
  source: { uri: string };
  style?: object;
  onMessage?: (event: WebViewMessageEvent) => void;
  onError?: () => void;
  javaScriptEnabled?: boolean;
  domStorageEnabled?: boolean;
  allowsInlineMediaPlayback?: boolean;
  geolocationEnabled?: boolean;
  scalesPageToFit?: boolean;
  setBuiltInZoomControls?: boolean;
  overScrollMode?: 'always' | 'content' | 'never';
  bounces?: boolean;
  scrollEnabled?: boolean;
}>;

export default function App() {
  useFonts({
    ChakraPetch_400Regular,
    ChakraPetch_500Medium,
    ChakraPetch_600SemiBold,
    ChakraPetch_700Bold,
  });
  const webViewRef = useRef<WebView | null>(null);
  const {
    region,
    cityName,
    country,
    theme,
    uiTheme,
    language,
    quality,
    vehicleRenderMode,
    showMarkers,
    showUnderground,
    is3DTilt,
    activeModes,
    selectedVehicle,
    followingVehicleId,
    followCameraMode,
    followSatelliteUnderlay,
    streamConnected,
    vehicleCount,
    mapReady,
    bridgeError,
    searchQuery,
    layersOpen,
    sheetSnap,
    setLocation,
    setMapReady,
    setBridgeError,
    setStreamStatus,
    selectMode,
    selectAllModes,
    setSelectedVehicle,
    setFollowingVehicleId,
    setFollowCameraMode,
    setFollowSatelliteUnderlay,
    setTheme,
    setUiTheme,
    toggleUiTheme,
    setLanguage,
    setQuality,
    setVehicleRenderMode,
    setShowMarkers,
    setShowUnderground,
    setIs3DTilt,
    setLayersOpen,
    setSheetSnap,
    setSearchQuery,
  } = useTransitStore();

  const [cityPickerOpen, setCityPickerOpen] = useState(false);
  const [regions, setRegions] = useState<RegionInfo[]>([]);
  const [locating, setLocating] = useState(false);
  const [userLocActive, setUserLocActive] = useState(false);
  const autoLocatedRef = useRef(false);

  const s = getSurfaceTokens(uiTheme);
  const t = getMobileStrings(language);
  const topInset = Platform.OS === 'android' ? (StatusBar.currentHeight ?? 28) : 50;
  const bottomInset = Platform.OS === 'android' ? 16 : 24;
  const sheetBottomOffset = bottomInset;

  // Keep the right-side circular map buttons cleanly anchored above the bottom sheet
  const activeSheetHeight = selectedVehicle ? INSPECTOR_SNAP_HEIGHTS[sheetSnap] : INSPECTOR_SNAP_HEIGHTS[0];
  const railBottom = sheetBottomOffset + activeSheetHeight + 12;

  const sendCommand = useCallback((msg: RNToWebMessage) => {
    webViewRef.current?.postMessage(serializeBridgeMessage(msg));
  }, []);

  useEffect(() => {
    let active = true;
    fetch(`${API_BASE_URL}/api/v1/regions`)
      .then((res) => res.json())
      .then((data: { regions?: RegionInfo[] }) => {
        if (active && Array.isArray(data.regions)) setRegions(data.regions);
      })
      .catch(() => {
        if (active) setBridgeError('Unable to reach transit API server.');
      });
    return () => {
      active = false;
    };
  }, [setBridgeError]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      sendCommand({
        version: BRIDGE_CONTRACT_VERSION,
        type: 'MAP_SET_PAUSED',
        payload: { paused: nextState !== 'active' },
      });
    });
    return () => sub.remove();
  }, [sendCommand]);

  useEffect(() => {
    if (!mapReady) return;
    sendCommand({
      version: BRIDGE_CONTRACT_VERSION,
      type: 'MAP_SET_FILTERS',
      payload: { modes: activeModes, routeQuery: searchQuery },
    });
  }, [activeModes, searchQuery, mapReady, sendCommand]);

  useEffect(() => {
    if (!mapReady) return;
    sendCommand({
      version: BRIDGE_CONTRACT_VERSION,
      type: 'MAP_SET_BASEMAP',
      payload: { basemap: theme },
    });
  }, [theme, mapReady, sendCommand]);

  useEffect(() => {
    if (!mapReady) return;
    sendCommand({
      version: BRIDGE_CONTRACT_VERSION,
      type: 'MAP_SET_QUALITY',
      payload: { quality },
    });
  }, [quality, mapReady, sendCommand]);

  const handleSelectCity = useCallback(
    (nextRegion: RegionInfo, city: CityInfo) => {
      setLocation(nextRegion.id, city.name, nextRegion.country);
      setCityPickerOpen(false);
      sendCommand({
        version: BRIDGE_CONTRACT_VERSION,
        type: 'MAP_SET_REGION',
        payload: {
          region: nextRegion.id,
          lat: city.center.lat,
          lon: city.center.lon,
          zoom: city.zoom,
          pitch: is3DTilt ? 52 : 0,
        },
      });
    },
    [setLocation, sendCommand, is3DTilt],
  );

  const handleMessage = useCallback(
    (event: WebViewMessageEvent) => {
      const msg = parseWebToRNMessage(event.nativeEvent.data);
      if (!msg) return;

      switch (msg.type) {
        case 'MAP_READY':
          setMapReady(true);
          sendCommand({
            version: BRIDGE_CONTRACT_VERSION,
            type: 'MAP_SET_QUALITY',
            payload: { quality },
          });
          sendCommand({
            version: BRIDGE_CONTRACT_VERSION,
            type: 'MAP_SET_BASEMAP',
            payload: { basemap: theme },
          });
          break;
        case 'STREAM_STATUS':
          setStreamStatus(msg.payload.connected, msg.payload.vehicleCount);
          if (msg.payload.error) setBridgeError(msg.payload.error);
          break;
        case 'VEHICLE_SELECTED':
          if (msg.payload.snapshot) setSelectedVehicle(msg.payload.snapshot);
          break;
        case 'VEHICLE_DESELECTED':
          setSelectedVehicle(null);
          setFollowingVehicleId(null);
          break;
        case 'FOLLOW_RELEASED': {
          // Read live store state so rapid follow/release never drifts from stale closure values
          const activeFollow = useTransitStore.getState().followingVehicleId;
          if (!activeFollow || activeFollow === msg.payload.vehicleId) {
            setFollowingVehicleId(null);
          }
          break;
        }
        case 'BRIDGE_ERROR':
          setBridgeError(msg.payload.message);
          break;
        default:
          break;
      }
    },
    [
      quality,
      theme,
      sendCommand,
      setBridgeError,
      setFollowingVehicleId,
      setMapReady,
      setSelectedVehicle,
      setStreamStatus,
    ],
  );

  const handleToggleFollow = () => {
    if (!selectedVehicle) return;
    const nextId = followingVehicleId === selectedVehicle.id ? null : selectedVehicle.id;
    setFollowingVehicleId(nextId);
    sendCommand({
      version: BRIDGE_CONTRACT_VERSION,
      type: 'MAP_FOLLOW_VEHICLE',
      payload: { vehicleId: nextId, mode: followCameraMode },
    });
  };

  const handleSelectFollowMode = (mode: 'follow3d' | 'pov') => {
    if (!selectedVehicle) return;
    setFollowCameraMode(mode);
    setFollowingVehicleId(selectedVehicle.id);
    sendCommand({
      version: BRIDGE_CONTRACT_VERSION,
      type: 'MAP_FOLLOW_VEHICLE',
      payload: { vehicleId: selectedVehicle.id, mode },
    });
  };

  const handleToggleFollowSatellite = () => {
    const next = !followSatelliteUnderlay;
    setFollowSatelliteUnderlay(next);
    sendCommand({
      version: BRIDGE_CONTRACT_VERSION,
      type: 'MAP_SET_OPTIONS',
      payload: { followSatelliteUnderlay: next },
    });
  };

  const handleToggleTilt = () => {
    const next = !is3DTilt;
    setIs3DTilt(next);
    sendCommand({
      version: BRIDGE_CONTRACT_VERSION,
      type: 'MAP_SET_OPTIONS',
      payload: { pitch: next ? 52 : 0 },
    });
  };

  const handleToggleMarkers = () => {
    const next = !showMarkers;
    setShowMarkers(next);
    sendCommand({
      version: BRIDGE_CONTRACT_VERSION,
      type: 'MAP_SET_OPTIONS',
      payload: { showMarkers: next },
    });
  };

  const handleToggleUnderground = () => {
    const next = !showUnderground;
    setShowUnderground(next);
    sendCommand({
      version: BRIDGE_CONTRACT_VERSION,
      type: 'MAP_SET_OPTIONS',
      payload: { showUnderground: next },
    });
  };

  const handleSelectVehicleMode = (mode: typeof vehicleRenderMode) => {
    setVehicleRenderMode(mode);
    sendCommand({
      version: BRIDGE_CONTRACT_VERSION,
      type: 'MAP_SET_OPTIONS',
      payload: { vehicleRenderMode: mode },
    });
  };

  const handleRecenterCity = () => {
    const activeRegion = regions.find((r) => r.id === region);
    const activeCity =
      activeRegion?.cities.find((c) => c.name === cityName) ?? activeRegion?.cities[0];
    if (activeRegion && activeCity) {
      sendCommand({
        version: BRIDGE_CONTRACT_VERSION,
        type: 'MAP_SET_REGION',
        payload: {
          region: activeRegion.id,
          lat: activeCity.center.lat,
          lon: activeCity.center.lon,
          zoom: activeCity.zoom,
          pitch: is3DTilt ? 52 : 0,
        },
      });
    }
  };

  const locateUser = useCallback(
    async (silent: boolean) => {
      if (locating) return;
      if (!silent) setLocating(true);
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== 'granted') {
          if (!silent) {
            setBridgeError('Location permission denied. Enable it in device settings.');
          }
          return;
        }
        const pos = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        });
        const { latitude: lat, longitude: lon, accuracy } = pos.coords;
        setUserLocActive(true);

        // If user is inside/near a different supported transit region, switch feed automatically
        let bestRegion: RegionInfo | null = null;
        let bestCity: CityInfo | null = null;
        let bestDistKm = Infinity;
        for (const r of regions) {
          for (const c of r.cities) {
            const dKm = haversineDistanceMeters(lat, lon, c.center.lat, c.center.lon) / 1000;
            if (dKm < bestDistKm) {
              bestDistKm = dKm;
              bestRegion = r;
              bestCity = c;
            }
          }
        }

        if (bestRegion && bestCity && bestDistKm <= 80 && bestRegion.id !== region) {
          setLocation(bestRegion.id, bestCity.name, bestRegion.country);
          sendCommand({
            version: BRIDGE_CONTRACT_VERSION,
            type: 'MAP_SET_REGION',
            payload: {
              region: bestRegion.id,
              lat,
              lon,
              zoom: 15.2,
              pitch: is3DTilt ? 52 : 0,
            },
          });
          sendCommand({
            version: BRIDGE_CONTRACT_VERSION,
            type: 'MAP_SET_USER_LOCATION',
            payload: {
              lat,
              lon,
              accuracyMeters: accuracy ?? null,
              flyTo: false,
              zoom: 15.2,
            },
          });
          return;
        }

        sendCommand({
          version: BRIDGE_CONTRACT_VERSION,
          type: 'MAP_SET_USER_LOCATION',
          payload: {
            lat,
            lon,
            accuracyMeters: accuracy ?? null,
            flyTo: true,
            zoom: 15.2,
          },
        });
      } catch {
        if (!silent) {
          setBridgeError('Unable to read GPS location right now.');
        }
      } finally {
        if (!silent) setLocating(false);
      }
    },
    [locating, regions, region, is3DTilt, sendCommand, setBridgeError, setLocation],
  );

  const handleLocateMe = useCallback(() => {
    void locateUser(false);
  }, [locateUser]);

  // Automatically zoom to the user's current GPS position once the map is ready on launch
  useEffect(() => {
    if (!mapReady || autoLocatedRef.current) return;
    autoLocatedRef.current = true;
    void locateUser(true);
  }, [mapReady, locateUser]);

  const activeRegionMeta = regions.find((r) => r.id === region);
  const regionLabel = activeRegionMeta
    ? `${activeRegionMeta.name} · ${activeRegionMeta.countryName}`
    : region;

  const allModesActive = activeModes.length === ALL_MODES.length;

  return (
    <View style={[styles.root, { backgroundColor: s.isDark ? '#141413' : '#ece8e1' }]}>
      <StatusBar barStyle={s.isDark ? 'light-content' : 'dark-content'} />

      {/* Full-Screen Zero-Chrome 3D Map Engine */}
      <TypedWebView
        ref={webViewRef}
        source={{ uri: VIEWER_SOURCE_URI }}
        style={styles.map}
        onMessage={handleMessage}
        onError={() => setBridgeError('Unable to load 3D map engine.')}
        javaScriptEnabled
        domStorageEnabled
        allowsInlineMediaPlayback
        geolocationEnabled
        scalesPageToFit={false}
        setBuiltInZoomControls={false}
        overScrollMode="never"
        bounces={false}
        scrollEnabled={false}
      />

      {/* Minimal 2-Row Floating Top Chrome */}
      <View style={[styles.topOverlay, { top: topInset + 8 }]} pointerEvents="box-none">
        {/* Row 1: Unified Search + City Chip */}
        <View
          style={[
            styles.unifiedBar,
            {
              backgroundColor: s.floatBg,
              borderColor: s.border,
            },
          ]}
        >
          <SearchIcon size={18} color={s.textMuted} />
          <TextInput
            style={[styles.searchInput, { color: s.textPrimary }]}
            placeholder={t.searchPlaceholder}
            placeholderTextColor={s.textMuted}
            value={searchQuery}
            onChangeText={setSearchQuery}
            returnKeyType="search"
          />
          {searchQuery ? (
            <Pressable
              onPress={() => setSearchQuery('')}
              style={[styles.clearBtn, { backgroundColor: s.subtleBg }]}
              accessibilityLabel="Clear search"
            >
              <CloseIcon size={13} color={s.textSecondary} />
            </Pressable>
          ) : null}

          <View style={[styles.barDivider, { backgroundColor: s.borderStrong }]} />

          <Pressable
            onPress={() => setCityPickerOpen(true)}
            style={styles.cityChipTrigger}
            accessibilityLabel="Change city"
          >
            <Text style={styles.cityFlag}>{FLAGS[country] ?? '🌍'}</Text>
            <Text style={[styles.cityLabel, { color: s.textPrimary }]} numberOfLines={1}>
              {cityName}
            </Text>
            <ChevronDownIcon size={13} color={s.textMuted} />
          </Pressable>
        </View>

        {/* Row 2: Mode Filter Strip with Exact Web Vector Icons */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterStrip}
        >
          <Pressable
            onPress={selectAllModes}
            style={[
              styles.modeChip,
              {
                backgroundColor: allModesActive ? s.activeBg : s.floatBg,
                borderColor: allModesActive ? s.activeBg : s.border,
              },
            ]}
          >
            <Text
              style={[
                styles.modeChipText,
                { color: allModesActive ? s.activeText : s.textPrimary },
              ]}
            >
              {t.all}
            </Text>
          </Pressable>

          {ALL_MODES.map((mode) => {
            const active = activeModes.length === 1 && activeModes[0] === mode;
            const meta = MODE_META[mode];
            return (
              <Pressable
                key={mode}
                onPress={() => selectMode(mode)}
                style={[
                  styles.modeChip,
                  {
                    backgroundColor: active ? s.activeBg : s.floatBg,
                    borderColor: active ? meta.color : s.border,
                  },
                ]}
              >
                <ModeIcon
                  mode={mode}
                  size={16}
                  color={active ? s.activeText : meta.color}
                />
                <Text
                  style={[
                    styles.modeChipText,
                    { color: active ? s.activeText : s.textPrimary },
                  ]}
                >
                  {t.modes[mode]}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {theme === 'google-satellite' ? (
          <View
            style={[
              styles.satNotice,
              { backgroundColor: s.floatBg, borderColor: s.border },
            ]}
          >
            <Text style={[styles.satNoticeText, { color: s.textSecondary }]}>
              {t.archivedSatellite}
            </Text>
          </View>
        ) : null}

        {bridgeError ? (
          <Pressable style={styles.errorBanner} onPress={() => setBridgeError(null)}>
            <Text style={styles.errorBannerText} numberOfLines={2}>
              {bridgeError}
            </Text>
          </Pressable>
        ) : null}
      </View>

      {/* Floating Right-Edge Circular Map Action Rail (Exact Web Icon Set) */}
      {sheetSnap < 2 ? (
        <View style={[styles.actionRail, { bottom: railBottom }]} pointerEvents="box-none">
          <Pressable
            onPress={toggleUiTheme}
            style={[
              styles.fab,
              { backgroundColor: s.floatBg, borderColor: s.border },
            ]}
            accessibilityLabel={uiTheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          >
            {uiTheme === 'dark' ? (
              <SunIcon size={19} color={s.textPrimary} />
            ) : (
              <MoonIcon size={18} color={s.textPrimary} />
            )}
          </Pressable>

          <Pressable
            onPress={() => setLayersOpen(true)}
            style={[
              styles.fab,
              { backgroundColor: s.floatBg, borderColor: s.border },
            ]}
            accessibilityLabel="Map layers"
          >
            <LayersIcon size={20} color={s.textPrimary} />
          </Pressable>

          <Pressable
            onPress={handleToggleTilt}
            style={[
              styles.fab,
              {
                backgroundColor: is3DTilt ? s.activeBg : s.floatBg,
                borderColor: is3DTilt ? s.activeBg : s.border,
              },
            ]}
            accessibilityLabel="Toggle 2D or 3D tilt"
          >
            <Text
              style={[
                styles.fabText,
                { color: is3DTilt ? s.activeText : s.textPrimary, fontSize: 13 },
              ]}
            >
              {is3DTilt ? '3D' : '2D'}
            </Text>
          </Pressable>

          <Pressable
            onPress={handleRecenterCity}
            style={[
              styles.fab,
              { backgroundColor: s.floatBg, borderColor: s.border },
            ]}
            accessibilityLabel="Recenter on city"
          >
            <RecenterIcon size={20} color={s.textPrimary} />
          </Pressable>

          <Pressable
            onPress={() => void handleLocateMe()}
            style={[
              styles.fab,
              {
                backgroundColor: userLocActive ? PALETTE.infoBlue : s.floatBg,
                borderColor: userLocActive ? PALETTE.infoBlue : s.border,
              },
            ]}
            accessibilityLabel="Locate my current position"
          >
            {locating ? (
              <ActivityIndicator size="small" color={userLocActive ? '#ffffff' : PALETTE.infoBlue} />
            ) : (
              <LocateIcon size={19} color={userLocActive ? '#ffffff' : PALETTE.infoBlue} />
            )}
          </Pressable>
        </View>
      ) : null}

      {/* Web-Matching Vehicle Inspector & Compact Status Sheet */}
      <BottomInspectorSheet
        uiTheme={uiTheme}
        language={language}
        bottomOffset={sheetBottomOffset}
        cityName={cityName}
        streamConnected={streamConnected}
        vehicleCount={vehicleCount}
        mapReady={mapReady}
        snap={selectedVehicle ? sheetSnap : 0}
        selectedVehicle={selectedVehicle}
        followingVehicleId={followingVehicleId}
        onSnapChange={(next) => setSheetSnap(selectedVehicle ? next : 0)}
        onToggleFollow={handleToggleFollow}
        onClearVehicle={() => {
          setSelectedVehicle(null);
          setFollowingVehicleId(null);
          setSheetSnap(0);
          sendCommand({
            version: BRIDGE_CONTRACT_VERSION,
            type: 'MAP_SELECT_VEHICLE',
            payload: { vehicleId: null },
          });
        }}
      />

      {/* Display, Theme, Language & Layers Drawer */}
      <LayersModal
        visible={layersOpen}
        uiTheme={uiTheme}
        language={language}
        theme={theme}
        bottomInset={bottomInset}
        cityName={cityName}
        regionLabel={regionLabel}
        quality={quality}
        vehicleRenderMode={vehicleRenderMode}
        show3DModels
        showMarkers={showMarkers}
        showUnderground={showUnderground}
        is3DTilt={is3DTilt}
        onClose={() => setLayersOpen(false)}
        onOpenCityPicker={() => setCityPickerOpen(true)}
        onSelectUiTheme={setUiTheme}
        onSelectLanguage={setLanguage}
        onSelectTheme={setTheme}
        onSelectQuality={setQuality}
        onSelectVehicleMode={handleSelectVehicleMode}
        onToggleMarkers={handleToggleMarkers}
        onToggleUnderground={handleToggleUnderground}
        onToggleTilt={handleToggleTilt}
      />

      {/* Cascading Country → Region (Alue) → City/Town Picker (1:1 mirror of web) */}
      <CityPickerModal
        visible={cityPickerOpen}
        uiTheme={uiTheme}
        language={language}
        bottomInset={bottomInset}
        regions={regions}
        activeRegionId={region}
        activeCityName={cityName}
        onClose={() => setCityPickerOpen(false)}
        onSelect={handleSelectCity}
        onUseCurrentLocation={handleLocateMe}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  map: { flex: 1 },

  topOverlay: {
    position: 'absolute',
    left: 12,
    right: 12,
    gap: 8,
  },
  unifiedBar: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 50,
    paddingLeft: 16,
    paddingRight: 12,
    borderRadius: 999,
    borderWidth: 1,
    gap: 10,
    shadowColor: '#000',
    shadowOpacity: 0.14,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    fontFamily: FONT.regular,
    fontSize: 15,
    paddingVertical: 0,
  },
  clearBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  barDivider: {
    width: 1,
    height: 22,
  },
  cityChipTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 4,
    paddingVertical: 6,
    maxWidth: 138,
  },
  cityFlag: { fontSize: 15 },
  cityLabel: { fontFamily: FONT.bold, fontSize: 13.5, flexShrink: 1 },

  filterStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingRight: 14,
  },
  modeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 36,
    paddingHorizontal: 13,
    borderRadius: 999,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  modeChipText: {
    fontFamily: FONT.semiBold,
    fontSize: 13,
  },

  satNotice: {
    alignSelf: 'flex-start',
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderWidth: 1,
  },
  satNoticeText: {
    fontFamily: FONT.medium,
    fontSize: 11,
  },
  errorBanner: {
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: 'rgba(207, 69, 0, 0.92)',
  },
  errorBannerText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '600',
  },

  actionRail: {
    position: 'absolute',
    right: 12,
    gap: 10,
    alignItems: 'center',
  },
  fab: {
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.16,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  fabText: {
    fontWeight: '800',
  },

  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(14, 14, 13, 0.5)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: 1,
    borderBottomWidth: 0,
    paddingHorizontal: 18,
    paddingTop: 6,
    maxHeight: '82%',
    gap: 12,
  },
  modalHandleWrap: {
    alignItems: 'center',
    paddingVertical: 6,
  },
  modalHandle: {
    width: 38,
    height: 4,
    borderRadius: 2,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: '700',
  },
  modalCloseCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalSearch: {
    height: 44,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 16,
    fontSize: 14.5,
  },
  modalList: {
    maxHeight: 420,
  },
  regionCard: {
    borderRadius: 18,
    padding: 13,
    marginBottom: 10,
    gap: 3,
  },
  regionTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  regionSub: {
    fontSize: 12,
  },
  cityChipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
    marginTop: 8,
  },
  cityOptionChip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 13,
    paddingVertical: 7,
  },
  cityOptionText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
});
