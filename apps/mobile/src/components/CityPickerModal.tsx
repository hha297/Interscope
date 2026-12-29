import { useEffect, useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { CityInfo, RegionInfo } from '@interscope/shared-types';
import { getMobileStrings, type MobileLang } from '../i18n';
import type { UiTheme } from '../stores/transitStore';
import { FONT, PALETTE, getSurfaceTokens } from '../theme';
import { ChevronDownIcon, CloseIcon, LocateIcon, SearchIcon } from './TransitIcons';

const FLAGS: Record<string, string> = {
  FI: '🇫🇮',
  EE: '🇪🇪',
  NO: '🇳🇴',
  SE: '🇸🇪',
  DK: '🇩🇰',
};

interface OptionItem {
  value: string;
  label: string;
  sublabel?: string;
  flag?: string;
  badge?: { text: string; tone: 'live' | 'partial' };
  searchText: string;
}

interface DropdownFieldProps {
  label: string;
  placeholder: string;
  searchPlaceholder: string;
  noResultsText: string;
  disabled?: boolean;
  open: boolean;
  selectedValue: string | null;
  options: OptionItem[];
  uiTheme: UiTheme;
  onToggle: () => void;
  onSelect: (value: string) => void;
}

function CascadingField({
  label,
  placeholder,
  searchPlaceholder,
  noResultsText,
  disabled = false,
  open,
  selectedValue,
  options,
  uiTheme,
  onToggle,
  onSelect,
}: DropdownFieldProps) {
  const s = getSurfaceTokens(uiTheme);
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (open) setQuery('');
  }, [open]);

  const selected = useMemo(
    () => options.find((o) => o.value === selectedValue) ?? null,
    [options, selectedValue],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) => o.searchText.toLowerCase().includes(q));
  }, [options, query]);

  return (
    <View style={styles.fieldWrap}>
      <Text style={[styles.fieldLabel, { color: s.textSecondary }]}>{label}</Text>
      <Pressable
        disabled={disabled}
        onPress={onToggle}
        style={[
          styles.trigger,
          {
            backgroundColor: s.subtleBg,
            borderColor: open ? PALETTE.lightSignalOrange : s.borderStrong,
            opacity: disabled ? 0.45 : 1,
          },
        ]}
      >
        <View style={styles.triggerLeft}>
          {selected?.flag ? <Text style={styles.flag}>{selected.flag}</Text> : null}
          <Text
            style={[
              styles.triggerText,
              { color: selected ? s.textPrimary : s.textMuted },
            ]}
            numberOfLines={1}
          >
            {selected ? selected.label : placeholder}
          </Text>
          {selected?.badge ? (
            <View
              style={[
                styles.chip,
                {
                  backgroundColor:
                    selected.badge.tone === 'live'
                      ? 'rgba(22, 163, 74, 0.14)'
                      : 'rgba(243, 115, 56, 0.16)',
                },
              ]}
            >
              <Text
                style={[
                  styles.chipText,
                  {
                    color:
                      selected.badge.tone === 'live' ? '#15803d' : PALETTE.signalOrange,
                  },
                ]}
              >
                {selected.badge.text}
              </Text>
            </View>
          ) : null}
        </View>
        <ChevronDownIcon size={14} color={s.textMuted} />
      </Pressable>

      {open && !disabled ? (
        <View style={[styles.dropdown, { backgroundColor: s.cardBg, borderColor: s.borderStrong }]}>
          <View style={[styles.searchRow, { borderColor: s.border, backgroundColor: s.subtleBg }]}>
            <SearchIcon size={15} color={s.textMuted} />
            <TextInput
              style={[styles.searchInput, { color: s.textPrimary }]}
              placeholder={searchPlaceholder}
              placeholderTextColor={s.textMuted}
              value={query}
              onChangeText={setQuery}
              autoCorrect={false}
            />
            {query ? (
              <Pressable onPress={() => setQuery('')} accessibilityLabel="Clear">
                <CloseIcon size={12} color={s.textMuted} />
              </Pressable>
            ) : null}
          </View>

          <ScrollView style={styles.optionsList} nestedScrollEnabled keyboardShouldPersistTaps="handled">
            {filtered.length === 0 ? (
              <Text style={[styles.emptyText, { color: s.textMuted }]}>{noResultsText}</Text>
            ) : (
              filtered.map((opt) => {
                const isSelected = opt.value === selectedValue;
                return (
                  <Pressable
                    key={opt.value}
                    onPress={() => onSelect(opt.value)}
                    style={[
                      styles.optionRow,
                      isSelected && { backgroundColor: s.activeBg },
                    ]}
                  >
                    {opt.flag ? <Text style={styles.flag}>{opt.flag}</Text> : null}
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text
                        style={[
                          styles.optionTitle,
                          { color: isSelected ? s.activeText : s.textPrimary },
                        ]}
                        numberOfLines={1}
                      >
                        {opt.label}
                      </Text>
                      {opt.sublabel ? (
                        <Text
                          style={[
                            styles.optionSub,
                            { color: isSelected ? s.activeText : s.textMuted, opacity: isSelected ? 0.78 : 1 },
                          ]}
                          numberOfLines={1}
                        >
                          {opt.sublabel}
                        </Text>
                      ) : null}
                    </View>
                    {opt.badge ? (
                      <View
                        style={[
                          styles.chip,
                          {
                            backgroundColor: isSelected
                              ? 'rgba(255,255,255,0.18)'
                              : opt.badge.tone === 'live'
                                ? 'rgba(22, 163, 74, 0.14)'
                                : 'rgba(243, 115, 56, 0.16)',
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.chipText,
                            {
                              color: isSelected
                                ? s.activeText
                                : opt.badge.tone === 'live'
                                  ? '#15803d'
                                  : PALETTE.signalOrange,
                            },
                          ]}
                        >
                          {opt.badge.text}
                        </Text>
                      </View>
                    ) : null}
                  </Pressable>
                );
              })
            )}
          </ScrollView>
        </View>
      ) : null}
    </View>
  );
}

interface CityPickerModalProps {
  visible: boolean;
  uiTheme: UiTheme;
  language: MobileLang;
  bottomInset: number;
  regions: RegionInfo[];
  activeRegionId: string;
  activeCityName: string;
  onClose: () => void;
  onSelect: (region: RegionInfo, city: CityInfo) => void;
  onUseCurrentLocation: () => void;
}

/**
 * 1:1 mobile port of apps/web/src/components/CityPickerModal.tsx:
 * Cascading searchable Country → Region (Alue) → City/Town (optional, with All in region).
 */
export function CityPickerModal({
  visible,
  uiTheme,
  language,
  bottomInset,
  regions,
  activeRegionId,
  activeCityName,
  onClose,
  onSelect,
  onUseCurrentLocation,
}: CityPickerModalProps) {
  const s = getSurfaceTokens(uiTheme);
  const t = getMobileStrings(language);
  const [countryCode, setCountryCode] = useState<string | null>(null);
  const [regionId, setRegionId] = useState<string | null>(null);
  const [cityId, setCityId] = useState<string | null>(null);
  const [openField, setOpenField] = useState<'country' | 'region' | 'city' | null>(null);

  useEffect(() => {
    if (!visible) return;
    setOpenField(null);
    const activeReg = regions.find((r) => r.id === activeRegionId);
    if (activeReg) {
      setCountryCode(activeReg.country);
      setRegionId(activeReg.id);
      const matchedCity = activeReg.cities.find((c) => c.name === activeCityName);
      setCityId(matchedCity ? matchedCity.id : activeReg.cities.length > 1 ? `${activeReg.id}:all` : null);
      return;
    }
    setCountryCode(null);
    setRegionId(null);
    setCityId(null);
  }, [visible, activeRegionId, activeCityName, regions]);

  const countryOptions = useMemo<OptionItem[]>(() => {
    const map = new Map<string, { code: string; name: string; count: number }>();
    for (const r of regions) {
      const prev = map.get(r.country);
      if (prev) prev.count++;
      else map.set(r.country, { code: r.country, name: r.countryName, count: 1 });
    }
    return Array.from(map.values())
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((c) => ({
        value: c.code,
        label: c.name,
        flag: FLAGS[c.code] ?? '🌍',
        searchText: c.name,
      }));
  }, [regions]);

  const regionOptions = useMemo<OptionItem[]>(() => {
    if (!countryCode) return [];
    return regions
      .filter((r) => r.country === countryCode)
      .map((r) => ({
        value: r.id,
        label: r.name,
        sublabel: `${r.adminArea}${r.operators.length > 0 ? ` · ${r.operators.join(', ')}` : ''}`,
        badge: r.simulated
          ? { text: t.simulated, tone: 'partial' as const }
          : r.coverage === 'partial'
            ? { text: t.partial, tone: 'partial' as const }
            : { text: t.live, tone: 'live' as const },
        searchText: `${r.name} ${r.adminArea} ${r.operators.join(' ')} ${r.cities.map((c) => c.name).join(' ')}`,
      }));
  }, [regions, countryCode, t]);

  const selectedRegion = useMemo(
    () => regions.find((r) => r.id === regionId) ?? null,
    [regions, regionId],
  );

  const cityOptions = useMemo<OptionItem[]>(() => {
    if (!selectedRegion) return [];
    const items: OptionItem[] = [];
    if (selectedRegion.cities.length > 1) {
      items.push({
        value: `${selectedRegion.id}:all`,
        label: t.allInRegion,
        sublabel: `${selectedRegion.name} · ${selectedRegion.adminArea}`,
        searchText: `${t.allInRegion} all ${selectedRegion.name}`,
      });
    }
    for (const c of selectedRegion.cities) {
      items.push({
        value: c.id,
        label: c.name,
        sublabel: `${selectedRegion.adminArea}, ${selectedRegion.countryName}`,
        searchText: c.name,
      });
    }
    return items;
  }, [selectedRegion, t]);

  const handleConfirm = () => {
    if (!selectedRegion) return;
    const isAll = !cityId || cityId.endsWith(':all');
    const chosenCity: CityInfo = isAll
      ? {
          id: `${selectedRegion.id}:all`,
          name: selectedRegion.name,
          center: selectedRegion.center,
          zoom:
            selectedRegion.cities.length > 1
              ? Math.min(selectedRegion.defaultZoom, 11.4)
              : selectedRegion.defaultZoom,
        }
      : selectedRegion.cities.find((c) => c.id === cityId) ?? {
          id: `${selectedRegion.id}:all`,
          name: selectedRegion.name,
          center: selectedRegion.center,
          zoom: selectedRegion.defaultZoom,
        };
    onSelect(selectedRegion, chosenCity);
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable
          style={[
            styles.card,
            {
              backgroundColor: s.cardBg,
              borderColor: s.border,
              paddingBottom: bottomInset + 18,
            },
          ]}
          onPress={(e) => e.stopPropagation()}
        >
          <View style={styles.handleWrap}>
            <View style={[styles.handle, { backgroundColor: s.borderStrong }]} />
          </View>

          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <View style={styles.eyebrowRow}>
                <View style={styles.eyebrowDot} />
                <Text style={[styles.eyebrow, { color: s.textMuted }]}>
                  {t.chooseCityEyebrow}
                </Text>
              </View>
              <Text style={[styles.title, { color: s.textPrimary }]}>{t.chooseCity}</Text>
              <Text style={[styles.subtitle, { color: s.textSecondary }]}>
                {t.chooseCitySub}
              </Text>
            </View>
            <Pressable
              onPress={onClose}
              style={[styles.closeBtn, { backgroundColor: s.subtleBg, borderColor: s.border }]}
              accessibilityLabel="Close"
            >
              <CloseIcon size={15} color={s.textPrimary} />
            </Pressable>
          </View>

          <ScrollView
            style={styles.bodyScroll}
            contentContainerStyle={styles.body}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            <CascadingField
              label={t.country}
              placeholder={t.selectCountry}
              searchPlaceholder={t.searchCountry}
              noResultsText={t.noResults}
              open={openField === 'country'}
              selectedValue={countryCode}
              options={countryOptions}
              uiTheme={uiTheme}
              onToggle={() => setOpenField((f) => (f === 'country' ? null : 'country'))}
              onSelect={(code) => {
                setCountryCode(code);
                setRegionId(null);
                setCityId(null);
                setOpenField(null);
              }}
            />

            <CascadingField
              label={t.region}
              placeholder={countryCode ? t.selectRegion : t.countryFirst}
              searchPlaceholder={t.searchRegion}
              noResultsText={t.noResults}
              disabled={!countryCode}
              open={openField === 'region'}
              selectedValue={regionId}
              options={regionOptions}
              uiTheme={uiTheme}
              onToggle={() => setOpenField((f) => (f === 'region' ? null : 'region'))}
              onSelect={(rid) => {
                setRegionId(rid);
                setCityId(null);
                setOpenField(null);
              }}
            />

            <CascadingField
              label={t.city}
              placeholder={regionId ? t.allCitiesOptional : t.regionFirst}
              searchPlaceholder={t.searchCityOnly}
              noResultsText={t.noResults}
              disabled={!regionId}
              open={openField === 'city'}
              selectedValue={cityId}
              options={cityOptions}
              uiTheme={uiTheme}
              onToggle={() => setOpenField((f) => (f === 'city' ? null : 'city'))}
              onSelect={(cid) => {
                setCityId(cid);
                setOpenField(null);
              }}
            />

            {selectedRegion?.coverageNote ? (
              <Text style={styles.coverageNote}>{selectedRegion.coverageNote}</Text>
            ) : null}
          </ScrollView>

          <View style={styles.footer}>
            <Pressable
              onPress={() => {
                onClose();
                onUseCurrentLocation();
              }}
              style={[styles.locBtn, { borderColor: s.borderStrong, backgroundColor: s.subtleBg }]}
            >
              <LocateIcon size={15} color={PALETTE.infoBlue} />
              <Text style={[styles.locBtnText, { color: s.textPrimary }]} numberOfLines={1}>
                {t.useMyLocation}
              </Text>
            </Pressable>

            <View style={styles.footerRight}>
              <Pressable
                onPress={onClose}
                style={[styles.skipBtn, { borderColor: s.borderStrong }]}
              >
                <Text style={[styles.skipBtnText, { color: s.textPrimary }]}>{t.skip}</Text>
              </Pressable>
              <Pressable
                disabled={!selectedRegion}
                onPress={handleConfirm}
                style={[
                  styles.submitBtn,
                  {
                    backgroundColor: s.activeBg,
                    borderColor: s.activeBg,
                    opacity: selectedRegion ? 1 : 0.42,
                  },
                ]}
              >
                <Text style={[styles.submitBtnText, { color: s.activeText }]}>
                  {t.showLiveTransit}
                </Text>
              </Pressable>
            </View>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(14, 14, 13, 0.54)',
    justifyContent: 'flex-end',
  },
  card: {
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    borderWidth: 1,
    borderBottomWidth: 0,
    paddingHorizontal: 20,
    paddingTop: 6,
    maxHeight: '88%',
    gap: 12,
  },
  handleWrap: { alignItems: 'center', paddingVertical: 6 },
  handle: { width: 38, height: 4, borderRadius: 2 },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  eyebrowRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  eyebrowDot: { width: 7, height: 7, borderRadius: 3.5, backgroundColor: PALETTE.lightSignalOrange },
  eyebrow: { fontFamily: FONT.bold, fontSize: 10.5, letterSpacing: 0.8 },
  title: { fontFamily: FONT.semiBold, fontSize: 23, letterSpacing: -0.4, marginTop: 3 },
  subtitle: { fontFamily: FONT.regular, fontSize: 13.5, lineHeight: 19, marginTop: 2 },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bodyScroll: { maxHeight: 420 },
  body: { gap: 12, paddingVertical: 2 },
  fieldWrap: { gap: 6 },
  fieldLabel: { fontFamily: FONT.semiBold, fontSize: 12.5, letterSpacing: 0.1 },
  trigger: {
    minHeight: 46,
    borderRadius: 16,
    borderWidth: 1.5,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  triggerLeft: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, minWidth: 0 },
  flag: { fontSize: 16 },
  triggerText: { fontFamily: FONT.medium, fontSize: 14.5, flexShrink: 1 },
  dropdown: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 8,
    gap: 6,
  },
  searchRow: {
    height: 38,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  searchInput: { flex: 1, fontFamily: FONT.regular, fontSize: 13.5, paddingVertical: 0 },
  optionsList: { maxHeight: 170 },
  emptyText: { fontFamily: FONT.regular, fontSize: 13, paddingVertical: 14, textAlign: 'center' },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  optionTitle: { fontFamily: FONT.semiBold, fontSize: 14 },
  optionSub: { fontFamily: FONT.regular, fontSize: 11.5, marginTop: 1 },
  chip: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  chipText: { fontFamily: FONT.bold, fontSize: 10 },
  coverageNote: { fontFamily: FONT.medium, fontSize: 12, color: PALETTE.lightSignalOrange, lineHeight: 17 },
  footer: { gap: 10, paddingTop: 4 },
  locBtn: {
    height: 40,
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  locBtnText: { fontFamily: FONT.semiBold, fontSize: 13.5 },
  footerRight: { flexDirection: 'row', gap: 8 },
  skipBtn: {
    height: 42,
    paddingHorizontal: 18,
    borderRadius: 999,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  skipBtnText: { fontFamily: FONT.semiBold, fontSize: 13.5 },
  submitBtn: {
    flex: 1,
    height: 42,
    paddingHorizontal: 18,
    borderRadius: 999,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitBtnText: { fontFamily: FONT.semiBold, fontSize: 14 },
});
