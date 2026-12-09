import { documentLanguage, type Locale } from './config.ts';
import { reportLocalizationFailure, type TranslationParams } from '../i18n.ts';

export const blockAgeSource = 'Letzter gemeldeter Block vor {age} Sekunden. Das bestätigt die Erreichbarkeit, nicht die NFT-Freigabe.';
const blockAgePattern = /^Letzter gemeldeter Block vor (\d+) Sekunden\. Das bestätigt die Erreichbarkeit, nicht die NFT-Freigabe\.$/;

/** Compatibility with the existing read-only API response; no server/probe behavior changes. */
export function localizedIntegrationDetail(source: string, locale: Locale, t: (source: string, params?: TranslationParams) => string) {
  const match = blockAgePattern.exec(source);
  if (!match) return t(source);
  const age = Number(match[1]);
  if (!Number.isSafeInteger(age)) {
    reportLocalizationFailure(locale, blockAgeSource, 'invalid-type');
    return t('Content unavailable. Please retry.');
  }
  return t(blockAgeSource, { age: new Intl.NumberFormat(documentLanguage(locale), { maximumFractionDigits: 0 }).format(age) });
}
