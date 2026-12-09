import identityExceptions from './identityExceptions.json' with { type: 'json' };
import sourceLanguages from './sourceLanguages.json' with { type: 'json' };

export type TranslationFailureReason = 'missing' | 'empty' | 'invalid-type' | 'untranslated-copy' | 'invalid-placeholders';
export type TranslationInspection = {
  valid: boolean;
  value?: string;
  reason?: TranslationFailureReason;
  sourceLanguage: string;
  exception?: string;
};
type Exception = { value: string; values?: Record<string, string>; locales: readonly string[]; reason: string };
const exceptions: Readonly<Record<string, Exception>> = identityExceptions;
const authoredLanguages: Readonly<Record<string, string>> = sourceLanguages;

/** German-authored legacy keys have explicit provenance; filenames never decide language. */
export const sourceLanguage = (source: string) => authoredLanguages[source] ?? 'en';
export const placeholderSignature = (text: string) =>
  [...text.matchAll(/\{(\w+)\}/gu)].map(match => match[1]).sort().join('|');
export const identityException = (locale: string, source: string, value: string) => {
  const exception = exceptions[source];
  return exception?.locales.includes(locale) && (exception.values?.[locale] ?? exception.value) === value && exception.reason.trim()
    ? exception.reason : undefined;
};

/** Pure validation shared by runtime, inventory and mutation tests. No fallback is supplied here. */
export const validateTranslationValue = ({ locale, source, value, english = source, authoredLanguage = sourceLanguage(source) }: {
  locale: string; source: string; value: unknown; english?: string; authoredLanguage?: string;
}): TranslationInspection => {
  const failure = (reason: TranslationFailureReason): TranslationInspection => ({ valid: false, reason, sourceLanguage: authoredLanguage });
  if (value === undefined) return failure('missing');
  if (typeof value !== 'string') return failure('invalid-type');
  if (!value.trim()) return failure('empty');
  if (placeholderSignature(value) !== placeholderSignature(source)) return failure('invalid-placeholders');
  const exception = identityException(locale, source, value);
  if (locale !== authoredLanguage && (value.trim() === source.trim() || (locale !== 'en' && value.trim() === english.trim())) && !exception)
    return failure('untranslated-copy');
  return { valid: true, value, sourceLanguage: authoredLanguage, ...(exception ? { exception } : {}) };
};
