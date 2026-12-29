import type { TFunction } from 'i18next';

function slugifyArea(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function translateCountryName(
  t: TFunction,
  countryCode: string,
  fallback: string,
): string {
  const key = `catalog.countries.${countryCode.toUpperCase()}`;
  return t(key, { defaultValue: fallback });
}

export function translateRegionName(
  t: TFunction,
  regionId: string,
  fallback: string,
): string {
  const key = `catalog.regions.${regionId}`;
  return t(key, { defaultValue: fallback });
}

export function translateAdminArea(
  t: TFunction,
  adminArea: string,
  fallback?: string,
): string {
  const key = `catalog.areas.${slugifyArea(adminArea)}`;
  return t(key, { defaultValue: fallback ?? adminArea });
}

export function translateCoverageNote(
  t: TFunction,
  regionId: string,
  fallback: string | null | undefined,
): string | null {
  if (!fallback) return null;
  const key = `catalog.coverageNotes.${regionId}`;
  return t(key, { defaultValue: fallback });
}

export function translateCityName(
  t: TFunction,
  cityId: string,
  regionId: string,
  fallback: string,
): string {
  if (cityId.endsWith(':all')) {
    return translateRegionName(t, regionId, fallback);
  }
  const key = `catalog.cities.${cityId}`;
  return t(key, { defaultValue: fallback });
}
