'use client';

import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from './locales/en.json';
import fi from './locales/fi.json';
import sv from './locales/sv.json';
import vi from './locales/vi.json';

export type SupportedLang = 'en' | 'fi' | 'sv' | 'vi';

export const SUPPORTED_LANGUAGES: Array<{
  code: SupportedLang;
  label: string;
  country: string;
}> = [
  { code: 'fi', label: 'Suomi', country: 'FI' },
  { code: 'sv', label: 'Svenska', country: 'SE' },
  { code: 'en', label: 'English', country: 'GB' },
  { code: 'vi', label: 'Tiếng Việt', country: 'VN' },
];

const resources = {
  en: { translation: en },
  fi: { translation: fi },
  sv: { translation: sv },
  vi: { translation: vi },
};

if (!i18n.isInitialized) {
  void i18n.use(initReactI18next).init({
    resources,
    lng: 'en',
    fallbackLng: 'en',
    interpolation: {
      escapeValue: false,
    },
  });
} else {
  // Always refresh bundles on HMR / module re-evaluation so new JSON keys appear immediately
  for (const [lng, bundle] of Object.entries(resources)) {
    i18n.addResourceBundle(lng, 'translation', bundle.translation, true, true);
  }
}

export default i18n;
