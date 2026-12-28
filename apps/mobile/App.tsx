import { useCallback, useEffect, useRef, useState, type ComponentType } from 'react';
import {
  Linking,
  Modal,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import {
  BRIDGE_CONTRACT_VERSION,
  parseWebToRNMessage,
  serializeBridgeMessage,
  type RNToWebMessage,
} from '@interscope/bridge-contract';
import type { CityInfo, RegionInfo, TransportMode } from '@interscope/shared-types';
import { useTransitStore } from './src/stores/transitStore';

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

// In production, load the bundled local WebView build of @interscope/transit-3d.
const LOCAL_WEBVIEW_SOURCE_URI =
  ((globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env
    ?.EXPO_PUBLIC_VIEWER_URL) ?? 'http://localhost:3000/fi/helsinki';

// React 19 JSX types mismatch with react-native-webview@13 class component signature.
const TypedWebView = WebView as unknown as ComponentType<{
  ref?: React.Ref<WebView | null>;
  source: { uri: string };
  style?: object;
  onMessage?: (event: WebViewMessageEvent) => void;
  javaScriptEnabled?: boolean;
  domStorageEnabled?: boolean;
}>;

export default function App() {
  const webViewRef = useRef<WebView | null>(null);
  const {
    region,
    cityName,
    country,
    hasChosenCity,
    theme,
    activeModes,
    selectedVehicle,
    followingVehicleId,
    streamConnected,
    vehicleCount,
    setLocation,
    setMapReady,
    setStreamStatus,
    selectMode,
    selectAllModes,
    setSelectedVehicle,
    setFollowingVehicleId,
    toggleTheme,
  } = useTransitStore();

  const [cityPickerOpen, setCityPickerOpen] = useState(!hasChosenCity);
  const [regions, setRegions] = useState<RegionInfo[]>([]);
  const [cityQuery, setCityQuery] = useState('');

  useEffect(() => {
    let active = true;
    fetch(`${API_BASE_URL}/api/v1/regions`)
      .then((res) => res.json())
      .then((data: { regions?: RegionInfo[] }) => {
        if (active && Array.isArray(data.regions)) setRegions(data.regions);
      })
      .catch(() => {
        // Keep picker empty until backend is reachable
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSelectCity = useCallback(
    (nextRegion: RegionInfo, city: CityInfo) => {
      setLocation(nextRegion.id, city.name, nextRegion.country);
      setCityPickerOpen(false);
      webViewRef.current?.postMessage(
        serializeBridgeMessage({
          version: BRIDGE_CONTRACT_VERSION,
          type: 'MAP_SET_REGION',
          payload: {
            region: nextRegion.id,
            lat: city.center.lat,
            lon: city.center.lon,
            zoom: city.zoom,
            pitch: 50,
          },
        }),
      );
    },
    [setLocation],
  );

  const filteredRegions = regions.filter((r) => {
    const q = cityQuery.trim().toLowerCase();
    if (!q) return true;
    return [r.countryName, r.adminArea, r.name, ...r.cities.map((c) => c.name)]
      .join(' ')
      .toLowerCase()
      .includes(q);
  });

  const sendCommand = useCallback((msg: RNToWebMessage) => {
    webViewRef.current?.postMessage(serializeBridgeMessage(msg));
  }, []);

  useEffect(() => {
    sendCommand({
      version: BRIDGE_CONTRACT_VERSION,
      type: 'MAP_SET_FILTERS',
      payload: { modes: activeModes },
    });
  }, [activeModes, sendCommand]);

  useEffect(() => {
    sendCommand({
      version: BRIDGE_CONTRACT_VERSION,
      type: 'MAP_SET_THEME',
      payload: { theme },
    });
  }, [theme, sendCommand]);

  const handleMessage = useCallback(
    (event: WebViewMessageEvent) => {
      const msg = parseWebToRNMessage(event.nativeEvent.data);
      if (!msg) return;

      switch (msg.type) {
        case 'MAP_READY':
          setMapReady(true);
          break;
        case 'STREAM_STATUS':
          setStreamStatus(msg.payload.connected, msg.payload.vehicleCount);
          break;
        case 'VEHICLE_SELECTED':
          if (msg.payload.snapshot) {
            setSelectedVehicle(msg.payload.snapshot);
          }
          break;
        case 'VEHICLE_DESELECTED':
          setSelectedVehicle(null);
          break;
        case 'FOLLOW_RELEASED':
          if (followingVehicleId === msg.payload.vehicleId) {
            setFollowingVehicleId(null);
          }
          break;
        default:
          break;
      }
    },
    [followingVehicleId, setFollowingVehicleId, setMapReady, setSelectedVehicle, setStreamStatus],
  );

  const handleToggleFollow = () => {
    if (!selectedVehicle) return;
    const nextId = followingVehicleId === selectedVehicle.id ? null : selectedVehicle.id;
    setFollowingVehicleId(nextId);
    sendCommand({
      version: BRIDGE_CONTRACT_VERSION,
      type: 'MAP_FOLLOW_VEHICLE',
      payload: { vehicleId: nextId },
    });
  };

  return (
    <SafeAreaView style={styles.root}>
      <TypedWebView
        ref={webViewRef}
        source={{ uri: LOCAL_WEBVIEW_SOURCE_URI }}
        style={styles.map}
        onMessage={handleMessage}
        javaScriptEnabled
        domStorageEnabled
      />

      {/* Top Overlay: Connection Status + Mode Filters */}
      <View style={styles.topOverlay}>
        <View style={styles.statusRow}>
          <View style={styles.pill}>
            <View
              style={[
                styles.dot,
                { backgroundColor: streamConnected ? '#16a34a' : '#dc2626' },
              ]}
            />
            <Text style={styles.pillText}>
              {streamConnected ? `Live · ${vehicleCount}` : 'Offline'}
            </Text>
          </View>
          <Pressable style={styles.pill} onPress={() => setCityPickerOpen(true)}>
            <Text style={styles.pillText}>
              {FLAGS[country] ?? '🌍'} {cityName}
            </Text>
          </Pressable>
          <Pressable style={styles.pill} onPress={toggleTheme}>
            <Text style={styles.pillText}>
              {theme === 'light' ? 'Street' : theme === 'dark' ? 'Dark' : 'Satellite'}
            </Text>
          </Pressable>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
          <Pressable
            onPress={selectAllModes}
            style={[
              styles.filterPill,
              activeModes.length === ALL_MODES.length && styles.filterPillActive,
            ]}
          >
            <Text
              style={[
                styles.filterText,
                activeModes.length === ALL_MODES.length && styles.filterTextActive,
              ]}
            >
              ALL
            </Text>
          </Pressable>
          {ALL_MODES.map((mode) => {
            const active = activeModes.length === 1 && activeModes[0] === mode;
            return (
              <Pressable
                key={mode}
                onPress={() => selectMode(mode)}
                style={[styles.filterPill, active && styles.filterPillActive]}
              >
                <Text style={[styles.filterText, active && styles.filterTextActive]}>
                  {mode.toUpperCase()}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {/* Native Vehicle Inspector Sheet */}
      {selectedVehicle ? (
        <View style={styles.sheet}>
          <View style={styles.sheetHeader}>
            <View>
              <Text style={styles.sheetTitle}>
                {selectedVehicle.operator} {selectedVehicle.mode.toUpperCase()}{' '}
                {selectedVehicle.route ?? ''}
              </Text>
              <Text style={styles.sheetSubtitle}>
                {selectedVehicle.headsign ? `Toward ${selectedVehicle.headsign}` : selectedVehicle.city}
              </Text>
            </View>
            <Pressable style={styles.followBtn} onPress={handleToggleFollow}>
              <Text style={styles.followBtnText}>
                {followingVehicleId === selectedVehicle.id ? 'Unfollow' : 'Follow'}
              </Text>
            </Pressable>
          </View>

          <Text style={styles.metaText}>
            Speed:{' '}
            {selectedVehicle.position.speedMs !== null
              ? `${Math.round(selectedVehicle.position.speedMs * 3.6)} km/h`
              : 'N/A'}{' '}
            · Delay:{' '}
            {selectedVehicle.delaySeconds !== null ? `${selectedVehicle.delaySeconds}s` : 'N/A'}
          </Text>

          <Text style={styles.attribution}>
            Source: {selectedVehicle.attribution.source} ({selectedVehicle.attribution.license})
          </Text>

          <Pressable
            style={styles.ticketLink}
            onPress={() => {
              const url =
                selectedVehicle.operator === 'VR'
                  ? 'https://www.vr.fi/en/tickets'
                  : 'https://www.hsl.fi/en/tickets-and-fares';
              void Linking.openURL(url);
            }}
          >
            <Text style={styles.ticketLinkText}>Buy Official Tickets Externally ↗</Text>
          </Pressable>
        </View>
      ) : null}

      <Modal visible={cityPickerOpen} animationType="slide" transparent>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Choose your city</Text>
            <TextInput
              style={styles.modalSearch}
              placeholder="Search country, region, or city…"
              value={cityQuery}
              onChangeText={setCityQuery}
            />
            <ScrollView style={{ maxHeight: 380 }}>
              {filteredRegions.map((r) => (
                <View key={r.id} style={styles.regionItem}>
                  <Text style={styles.regionName}>
                    {FLAGS[r.country] ?? '🌍'} {r.name}
                  </Text>
                  <Text style={styles.regionMeta}>
                    {r.countryName} · {r.adminArea}
                  </Text>
                  <View style={styles.cityRow}>
                    {r.cities.map((c) => (
                      <Pressable
                        key={c.id}
                        style={[
                          styles.cityChip,
                          region === r.id && cityName === c.name && styles.cityChipActive,
                        ]}
                        onPress={() => handleSelectCity(r, c)}
                      >
                        <Text
                          style={[
                            styles.cityChipText,
                            region === r.id && cityName === c.name && styles.cityChipTextActive,
                          ]}
                        >
                          {c.name}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </View>
              ))}
            </ScrollView>
            {hasChosenCity ? (
              <Pressable style={styles.closeBtn} onPress={() => setCityPickerOpen(false)}>
                <Text style={styles.closeBtnText}>Close</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#141413' },
  map: { flex: 1 },
  topOverlay: { position: 'absolute', top: 12, left: 12, right: 12, gap: 8 },
  statusRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.95)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  pillText: { fontSize: 12, fontWeight: '600', color: '#141413' },
  filterRow: { gap: 8 },
  filterPill: {
    backgroundColor: 'rgba(255,255,255,0.92)',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
  },
  filterPillActive: { backgroundColor: '#141413' },
  filterText: { fontSize: 12, fontWeight: '600', color: '#141413' },
  filterTextActive: { color: '#f3f0ee' },
  sheet: {
    position: 'absolute',
    left: 12,
    right: 12,
    bottom: 16,
    backgroundColor: '#fcfbfa',
    borderRadius: 24,
    padding: 18,
    gap: 8,
  },
  sheetHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sheetTitle: { fontSize: 18, fontWeight: '700', color: '#141413' },
  sheetSubtitle: { fontSize: 13, color: '#565656' },
  followBtn: {
    backgroundColor: '#141413',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 999,
  },
  followBtnText: { color: '#f3f0ee', fontSize: 13, fontWeight: '600' },
  metaText: { fontSize: 13, color: '#141413' },
  attribution: { fontSize: 11, color: '#696969' },
  ticketLink: { marginTop: 4 },
  ticketLinkText: { fontSize: 13, fontWeight: '600', color: '#007AC9' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(20,20,19,0.5)',
    justifyContent: 'center',
    padding: 16,
  },
  modalCard: {
    backgroundColor: '#fcfbfa',
    borderRadius: 28,
    padding: 20,
    gap: 12,
  },
  modalTitle: { fontSize: 22, fontWeight: '700', color: '#141413' },
  modalSearch: {
    height: 44,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: 'rgba(20,20,19,0.2)',
    backgroundColor: '#ffffff',
    paddingHorizontal: 16,
    fontSize: 14,
  },
  regionItem: {
    backgroundColor: '#f3f0ee',
    borderRadius: 18,
    padding: 12,
    marginBottom: 8,
    gap: 4,
  },
  regionName: { fontSize: 15, fontWeight: '600', color: '#141413' },
  regionMeta: { fontSize: 12, color: '#565656' },
  cityRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 },
  cityChip: {
    backgroundColor: '#ffffff',
    borderWidth: 1.2,
    borderColor: '#141413',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  cityChipActive: { backgroundColor: '#141413' },
  cityChipText: { fontSize: 12, fontWeight: '600', color: '#141413' },
  cityChipTextActive: { color: '#f3f0ee' },
  closeBtn: {
    alignSelf: 'center',
    paddingHorizontal: 20,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#141413',
  },
  closeBtnText: { fontSize: 13, fontWeight: '600', color: '#141413' },
});
