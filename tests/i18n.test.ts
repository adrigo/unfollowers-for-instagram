import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  detectBrowserLocale,
  getLocale,
  LOCALES,
  resetLocaleCache,
  setLocale,
  TRANSLATIONS,
  type TranslationKey,
  t,
} from '../src/i18n';
import { formatCacheAge } from '../src/storage';

const extractPlaceholders = (text: string): string[] => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe('i18n', () => {
  afterEach(() => {
    resetLocaleCache();
    vi.unstubAllGlobals();
  });

  it('detects supported browser locales and falls back to en', () => {
    expect(detectBrowserLocale('es-ES')).toBe('es');
    expect(detectBrowserLocale('pt-BR')).toBe('pt');
    expect(detectBrowserLocale('fr-CA')).toBe('fr');
    expect(detectBrowserLocale('de-DE')).toBe('de');
    expect(detectBrowserLocale('it-IT')).toBe('it');
    expect(detectBrowserLocale('en-US')).toBe('en');
    expect(detectBrowserLocale('ja-JP')).toBe('en');
  });

  it('persists and reads locale from localStorage, ignoring invalid values', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
    });
    vi.stubGlobal('navigator', { language: 'fr-FR' });

    expect(getLocale()).toBe('fr');

    setLocale('es');
    resetLocaleCache();
    expect(getLocale()).toBe('es');

    store.set('iu_lang', 'xx');
    resetLocaleCache();
    expect(getLocale()).toBe('fr');
  });

  it('interpolates variables and switches output when locale changes', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
    });

    setLocale('en');
    expect(t('toast.whitelisted', { label: '@alice' })).toBe('@alice added to whitelist');

    setLocale('es');
    expect(t('toast.whitelisted', { label: '@alice' })).toBe('@alice añadido a la lista blanca');
  });

  it('formats relative cache ages in the active locale', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
    });

    const twoHoursAgo = Date.now() - 2 * 3_600_000;
    setLocale('es');
    expect(formatCacheAge(twoHoursAgo)).toBe('hace 2 horas');

    setLocale('fr');
    expect(formatCacheAge(twoHoursAgo)).toBe('il y a 2 heures');

    setLocale('it');
    expect(formatCacheAge(twoHoursAgo)).toBe('2 ore fa');
  });

  it('provides non-empty translations with matching placeholders for every locale', () => {
    const keys = Object.keys(TRANSLATIONS.en) as TranslationKey[];
    for (const locale of LOCALES) {
      for (const key of keys) {
        const value = TRANSLATIONS[locale][key];
        expect(value, `${locale}.${key} should be non-empty`).toBeTruthy();
        expect(extractPlaceholders(value), `${locale}.${key} placeholders`).toEqual(
          extractPlaceholders(TRANSLATIONS.en[key])
        );
      }
    }
  });
});
