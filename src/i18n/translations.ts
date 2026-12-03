import type { UiLanguage } from '@shared/types';

/**
 * Lightweight inline translator for DopEyes UI (EN / ES).
 * Note: UI language is independent from LLM reasoning language,
 * which defaults to concise English to save tokens.
 */
export function tr(lang: UiLanguage, es: string, en: string): string {
  return lang === 'en' ? en : es;
}
