'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import '@/i18n/config';
import type { CityInfo, RegionInfo } from '@interscope/shared-types';
import {
  translateAdminArea,
  translateCityName,
  translateCountryName,
  translateCoverageNote,
  translateRegionName,
} from '@/lib/catalogI18n';
import { CountryFlag } from './CountryFlag';
import { OperatorBadge } from './OperatorBadge';
import { CloseIcon, SearchIcon } from './TransitIcons';

export interface SelectedLocation {
  region: RegionInfo;
  city: CityInfo;
}

interface SelectOption<T> {
  value: string;
  label: string;
  sublabel?: string;
  searchText: string;
  leading?: ReactNode;
  badge?: { text: string; tone: 'live' | 'partial' };
  data: T;
}

interface SearchableSelectProps<T> {
  id: string;
  label: string;
  placeholder: string;
  searchPlaceholder: string;
  disabled?: boolean;
  emptyText: string;
  options: SelectOption<T>[];
  selectedValue: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelect: (option: SelectOption<T>) => void;
}

function SearchableSelect<T>({
  id,
  label,
  placeholder,
  searchPlaceholder,
  disabled = false,
  emptyText,
  options,
  selectedValue,
  open,
  onOpenChange,
  onSelect,
}: SearchableSelectProps<T>) {
  const [query, setQuery] = useState('');
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const selected = useMemo(
    () => options.find((o) => o.value === selectedValue) ?? null,
    [options, selectedValue],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) => o.searchText.toLowerCase().includes(q));
  }, [options, query]);

  useEffect(() => {
    if (open) {
      setQuery('');
      const timer = window.setTimeout(() => inputRef.current?.focus(), 20);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const handleOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        onOpenChange(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open, onOpenChange]);

  return (
    <div className="cascade-field" ref={wrapperRef}>
      <label htmlFor={id} className="cascade-label">
        {label}
      </label>

      <button
        id={id}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={`cascade-trigger ${open ? 'open' : ''}`}
        onClick={() => onOpenChange(!open)}
      >
        <span className="cascade-trigger-content">
          {selected ? (
            <>
              {selected.leading}
              <span className="cascade-trigger-text">{selected.label}</span>
              {selected.badge ? (
                <span className={`coverage-chip ${selected.badge.tone}`}>
                  {selected.badge.text}
                </span>
              ) : null}
            </>
          ) : (
            <span className="cascade-placeholder">{placeholder}</span>
          )}
        </span>
        <span className={`cascade-chevron ${open ? 'up' : ''}`} aria-hidden="true">
          ▾
        </span>
      </button>

      {open && !disabled ? (
        <div className="cascade-dropdown" role="listbox" aria-label={label}>
          <div className="cascade-search-row">
            <SearchIcon size={15} />
            <input
              ref={inputRef}
              type="text"
              className="search-input"
              placeholder={searchPlaceholder}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {query ? (
              <button
                type="button"
                className="search-clear-btn"
                aria-label="Clear search"
                onClick={() => setQuery('')}
              >
                <CloseIcon size={11} />
              </button>
            ) : null}
          </div>

          <div className="cascade-options">
            {filtered.length === 0 ? (
              <div className="cascade-empty">{emptyText}</div>
            ) : (
              filtered.map((opt) => {
                const isSelected = opt.value === selectedValue;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    className={`cascade-option ${isSelected ? 'selected' : ''}`}
                    onClick={() => {
                      onSelect(opt);
                      onOpenChange(false);
                    }}
                  >
                    <span className="cascade-option-left">
                      {opt.leading}
                      <span className="cascade-option-labels">
                        <span className="cascade-option-title">{opt.label}</span>
                        {opt.sublabel ? (
                          <span className="cascade-option-sub">{opt.sublabel}</span>
                        ) : null}
                      </span>
                    </span>
                    {opt.badge ? (
                      <span className={`coverage-chip ${opt.badge.tone}`}>
                        {opt.badge.text}
                      </span>
                    ) : null}
                  </button>
                );
              })
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}

interface CityPickerModalProps {
  open: boolean;
  regions: RegionInfo[];
  loading: boolean;
  error: string | null;
  activeRegionId: string | null;
  activeCityId: string | null;
  onClose: () => void;
  onSelect: (selection: SelectedLocation) => void;
  onUseCurrentLocation?: () => void;
}

export function CityPickerModal({
  open,
  regions,
  loading,
  error,
  activeRegionId,
  activeCityId,
  onClose,
  onSelect,
  onUseCurrentLocation,
}: CityPickerModalProps) {
  const { t } = useTranslation();
  const [countryCode, setCountryCode] = useState<string | null>(null);
  const [regionId, setRegionId] = useState<string | null>(activeRegionId);
  const [cityId, setCityId] = useState<string | null>(activeCityId);
  const [openField, setOpenField] = useState<'country' | 'region' | 'city' | null>(null);

  // Sync draft selection when modal opens
  useEffect(() => {
    if (!open) return;
    setOpenField(null);
    if (activeRegionId) {
      const reg = regions.find((r) => r.id === activeRegionId);
      if (reg) {
        setCountryCode(reg.country);
        setRegionId(reg.id);
        setCityId(activeCityId);
        return;
      }
    }
    setCountryCode(null);
    setRegionId(null);
    setCityId(null);
  }, [open, activeRegionId, activeCityId, regions]);

  const countryOptions = useMemo<SelectOption<{ code: string; name: string }>[]>(() => {
    const map = new Map<string, { code: string; name: string; regionCount: number }>();
    for (const r of regions) {
      const existing = map.get(r.country);
      if (existing) {
        existing.regionCount++;
      } else {
        map.set(r.country, { code: r.country, name: r.countryName, regionCount: 1 });
      }
    }
    return Array.from(map.values())
      .map((c) => {
        const displayName = translateCountryName(t, c.code, c.name);
        return {
          value: c.code,
          label: displayName,
          sublabel: t('cityPicker.regionsAvailable', { count: c.regionCount }),
          searchText: `${displayName} ${c.name}`,
          leading: <CountryFlag country={c.code} width={22} height={15} />,
          data: { code: c.code, name: c.name },
        };
      })
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [regions, t]);

  const regionOptions = useMemo<SelectOption<RegionInfo>[]>(() => {
    if (!countryCode) return [];
    return regions
      .filter((r) => r.country === countryCode)
      .map((r) => {
        const displayName = translateRegionName(t, r.id, r.name);
        const displayArea = translateAdminArea(t, r.adminArea);
        return {
          value: r.id,
          label: displayName,
          sublabel: `${displayArea}${r.vehicleCount > 0 ? ` · ${t('cityPicker.activeShort', { count: r.vehicleCount })}` : ''}`,
          searchText: `${displayName} ${r.name} ${displayArea} ${r.adminArea} ${r.cities.map((c) => `${translateCityName(t, c.id, r.id, c.name)} ${c.name}`).join(' ')} ${r.operators.join(' ')}`,
          leading: <OperatorBadge regionId={r.id} operator={r.operators[0]} />,
          badge: r.simulated
            ? { text: t('cityPicker.simulated'), tone: 'partial' as const }
            : r.coverage === 'partial'
              ? { text: t('cityPicker.partial'), tone: 'partial' as const }
              : { text: t('cityPicker.live'), tone: 'live' as const },
          data: r,
        };
      });
  }, [regions, countryCode, t]);

  const selectedRegion = useMemo(
    () => regions.find((r) => r.id === regionId) ?? null,
    [regions, regionId],
  );

  const cityOptions = useMemo<SelectOption<CityInfo>[]>(() => {
    if (!selectedRegion) return [];
    const displayRegion = translateRegionName(t, selectedRegion.id, selectedRegion.name);
    const displayArea = translateAdminArea(t, selectedRegion.adminArea);
    const displayCountry = translateCountryName(
      t,
      selectedRegion.country,
      selectedRegion.countryName,
    );
    const items: SelectOption<CityInfo>[] = [];
    if (selectedRegion.cities.length > 1) {
      const allId = `${selectedRegion.id}:all`;
      const allLabel = t('countryDir.allInRegion');
      items.push({
        value: allId,
        label: allLabel,
        sublabel: `${displayRegion} · ${displayArea}`,
        searchText: `${allLabel} all region ${displayRegion} ${selectedRegion.name}`,
        data: {
          id: allId,
          name: selectedRegion.name,
          center: selectedRegion.center,
          zoom: Math.min(selectedRegion.defaultZoom, 11.4),
        },
      });
    }
    for (const c of selectedRegion.cities) {
      const displayCity = translateCityName(t, c.id, selectedRegion.id, c.name);
      items.push({
        value: c.id,
        label: displayCity,
        sublabel: `${displayArea}, ${displayCountry}`,
        searchText: `${displayCity} ${c.name}`,
        data: c,
      });
    }
    return items;
  }, [selectedRegion, t]);

  const selectedCity = useMemo(() => {
    if (!selectedRegion || !cityId) return null;
    if (cityId.endsWith(':all')) {
      return {
        id: `${selectedRegion.id}:all`,
        name: selectedRegion.name,
        center: selectedRegion.center,
        zoom: Math.min(selectedRegion.defaultZoom, 11.4),
      };
    }
    return selectedRegion.cities.find((c) => c.id === cityId) ?? null;
  }, [selectedRegion, cityId]);

  if (!open) return null;

  return (
    <div
      className="city-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Choose your city"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="city-modal-card">
        <div className="city-modal-header">
          <div>
            <span className="eyebrow">
              <span className="eyebrow-dot" />
              {t('cityPicker.eyebrow')}
            </span>
            <h2 className="city-modal-title">{t('cityPicker.title')}</h2>
            <p className="city-modal-subtitle">{t('cityPicker.subtitle')}</p>
          </div>
          <button
            type="button"
            className="inspector-close-btn"
            aria-label="Close city selector"
            onClick={onClose}
          >
            <CloseIcon size={16} />
          </button>
        </div>

        {loading && regions.length === 0 ? (
          <div className="city-empty-state">{t('cityPicker.loading')}</div>
        ) : error && regions.length === 0 ? (
          <div className="city-empty-state" style={{ color: '#CF4500' }}>
            {t('cityPicker.errorPrefix')}: {error}
          </div>
        ) : (
          <div className="cascade-stack">
            <SearchableSelect
              id="city-picker-country"
              label={t('cityPicker.country')}
              placeholder={t('cityPicker.selectCountry')}
              searchPlaceholder={t('cityPicker.searchCountry')}
              emptyText={t('cityPicker.noCountry')}
              options={countryOptions}
              selectedValue={countryCode}
              open={openField === 'country'}
              onOpenChange={(isOpen) => setOpenField(isOpen ? 'country' : null)}
              onSelect={(opt) => {
                setCountryCode(opt.value);
                setRegionId(null);
                setCityId(null);
                const matchingRegions = regions.filter((r) => r.country === opt.value);
                if (matchingRegions.length === 1) {
                  const only = matchingRegions[0]!;
                  setRegionId(only.id);
                  if (only.cities.length === 1) {
                    setCityId(only.cities[0]!.id);
                  }
                }
              }}
            />

            <SearchableSelect
              id="city-picker-region"
              label={t('cityPicker.region')}
              placeholder={countryCode ? t('cityPicker.selectRegion') : t('cityPicker.countryFirst')}
              searchPlaceholder={t('cityPicker.searchRegion')}
              emptyText={t('cityPicker.noRegion')}
              disabled={!countryCode}
              options={regionOptions}
              selectedValue={regionId}
              open={openField === 'region'}
              onOpenChange={(isOpen) => setOpenField(isOpen ? 'region' : null)}
              onSelect={(opt) => {
                setRegionId(opt.value);
                setCityId(null);
                if (opt.data.cities.length === 1) {
                  setCityId(opt.data.cities[0]!.id);
                }
              }}
            />

            <SearchableSelect
              id="city-picker-city"
              label={t('cityPicker.city')}
              placeholder={regionId ? t('cityPicker.allCitiesOptional') : t('cityPicker.regionFirst')}
              searchPlaceholder={t('cityPicker.searchCity')}
              emptyText={t('cityPicker.noCity')}
              disabled={!regionId}
              options={cityOptions}
              selectedValue={cityId}
              open={openField === 'city'}
              onOpenChange={(isOpen) => setOpenField(isOpen ? 'city' : null)}
              onSelect={(opt) => {
                setCityId(opt.value);
              }}
            />

            {selectedRegion?.coverageNote ? (
              <p className="coverage-note">
                {translateCoverageNote(t, selectedRegion.id, selectedRegion.coverageNote)}
              </p>
            ) : null}
          </div>
        )}

        <div className="city-modal-footer">
          {onUseCurrentLocation ? (
            <button
              type="button"
              className="pill-btn-secondary"
              style={{ height: 42 }}
              onClick={onUseCurrentLocation}
            >
              {t('cityPicker.useMyLocation')}
            </button>
          ) : (
            <span />
          )}

          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className="pill-btn-secondary"
              style={{ height: 42 }}
              onClick={onClose}
            >
              {t('cityPicker.skip')}
            </button>
            <button
              type="button"
              className="pill-btn-primary"
              style={{ flex: 'none', height: 42, padding: '0 22px', opacity: selectedRegion ? 1 : 0.45 }}
              disabled={!selectedRegion}
              onClick={() => {
                if (!selectedRegion) return;
                // City/Town is optional: fall back to the entire region with no municipal bbox
                const fallbackCity: CityInfo = selectedCity ?? {
                  id: `${selectedRegion.id}:all`,
                  name: selectedRegion.name,
                  center: selectedRegion.center,
                  zoom:
                    selectedRegion.cities.length > 1
                      ? Math.min(selectedRegion.defaultZoom, 11.4)
                      : selectedRegion.defaultZoom,
                };
                onSelect({ region: selectedRegion, city: fallbackCity });
              }}
            >
              {t('cityPicker.showLiveTransit')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
