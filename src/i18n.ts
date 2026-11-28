import { de } from './locales/de';
import { type Dictionary, en, type TranslationKey } from './locales/en';
import { es } from './locales/es';
import { fr } from './locales/fr';
import { it } from './locales/it';
import { pt } from './locales/pt';

export type { Dictionary, TranslationKey };

export const LOCALES = ['en', 'es', 'pt', 'fr', 'de', 'it'] as const;
export type Locale = (typeof LOCALES)[number];

const STORAGE_KEY = 'iu_lang';

export const TRANSLATIONS: Record<Locale, Dictionary> = { en, es, pt, fr, de, it };

export const isLocale = (value: unknown): value is Locale =>
  typeof value === 'string' && (LOCALES as readonly string[]).includes(value);

export const detectBrowserLocale = (lang?: string): Locale => {
  const raw = lang ?? (typeof navigator !== 'undefined' ? navigator.language : 'en');
  const code = raw.toLowerCase().slice(0, 2);
  return isLocale(code) ? code : 'en';
};

let activeLocale: Locale | null = null;

export const getLocale = (): Locale => {
  if (activeLocale) return activeLocale;
  try {
    const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
    if (isLocale(saved)) {
      activeLocale = saved;
      return saved;
    }
  } catch {
    // Ignore storage access errors
  }
  activeLocale = detectBrowserLocale();
  return activeLocale;
};

export const setLocale = (locale: Locale): void => {
  activeLocale = locale;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, locale);
    }
  } catch {
    // Ignore storage access errors
  }
};

export const resetLocaleCache = (): void => {
  activeLocale = null;
};

export const t = (key: TranslationKey, vars?: Record<string, string | number>): string => {
  const template = TRANSLATIONS[getLocale()][key];
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (_, name: string) =>
    Object.hasOwn(vars, name) ? String(vars[name]) : `{${name}}`
  );
};
