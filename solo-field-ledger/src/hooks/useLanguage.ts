import { useCallback, useEffect, useState } from 'react';
import { AppLanguage, translate, TranslationDictionary } from '../i18n/translations';

const LANG_STORAGE_KEY = 'gmao_ui_language_v1';

/**
 * Layout-Locked Bilingual Hook (FR primary, AR text-only overlay).
 * Strictly keeps document.documentElement.dir = 'ltr' so icons, bars,
 * grids, and muscle memory NEVER flip when translating text to Arabic.
 */
export function useLanguage() {
  const [language, setLanguage] = useState<AppLanguage>(() => {
    try {
      const saved = localStorage.getItem(LANG_STORAGE_KEY);
      if (saved === 'ar' || saved === 'fr') return saved;
    } catch {
      // ignore storage restrictions
    }
    return 'fr';
  });

  useEffect(() => {
    // Strictly lock LTR layout regardless of text translation language
    document.documentElement.setAttribute('dir', 'ltr');
    document.documentElement.setAttribute('data-lang', language);
    try {
      localStorage.setItem(LANG_STORAGE_KEY, language);
    } catch {
      // ignore
    }
  }, [language]);

  const toggleLanguage = useCallback(() => {
    setLanguage((prev) => (prev === 'fr' ? 'ar' : 'fr'));
  }, []);

  const t = useCallback(
    (key: keyof TranslationDictionary) => translate(language, key),
    [language]
  );

  return { language, setLanguage, toggleLanguage, t };
}
