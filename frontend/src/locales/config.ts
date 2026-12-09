// Locale codes are the source of truth for the picker, resolution and QA.
export const languageLabels = {
  en: 'English', de: 'Deutsch', es: 'Español', fr: 'Français', pt: 'Português',
  it: 'Italiano', pl: 'Polski', tr: 'Türkçe', ru: 'Русский', hr: 'Hrvatski',
  cs: 'Čeština', sk: 'Slovenčina', hu: 'Magyar', ro: 'Română', sr: 'Српски',
  uk: 'Українська', th: 'ไทย', zh: '简体中文', vi: 'Tiếng Việt', id: 'Bahasa Indonesia',
  ko: '한국어', ja: '日本語', hi: 'हिन्दी', bn: 'বাংলা', ar: 'العربية',
  ur: 'اردو', fa: 'فارسی', fil: 'Filipino', sw: 'Kiswahili',
} as const;
export type Locale = keyof typeof languageLabels;
/** The only active locale registry. Prepared catalogs outside this tuple stay dormant. */
export const supportedLocaleCodes = Object.freeze([
  'en', 'de', 'es', 'fr', 'pt', 'it', 'pl', 'tr', 'ru', 'hr', 'cs', 'sk', 'hu',
  'ro', 'sr', 'uk', 'th', 'zh', 'vi',
] as const);
export type SupportedLocale = typeof supportedLocaleCodes[number];
export const supportedLanguages: Readonly<Partial<Record<Locale, string>>> = Object.freeze(
  Object.fromEntries(supportedLocaleCodes.map(code => [code, languageLabels[code]])),
);
/** Compatibility alias only; completeness is established by the mandatory release audit. */
export const completeLanguages = supportedLocaleCodes;
export const isSupportedLocale = (locale: string): locale is SupportedLocale =>
  (supportedLocaleCodes as readonly string[]).includes(locale);
export const localeDirection = (locale: Locale): 'ltr' | 'rtl' => ['ar', 'ur', 'fa'].includes(locale) ? 'rtl' : 'ltr';
export const documentLanguage = (locale: Locale) => locale === 'zh' ? 'zh-Hans' : locale;
export const complexScript = (locale: Locale) => ['th', 'zh', 'ko', 'ja', 'hi', 'bn', 'ar', 'ur', 'fa'].includes(locale);

export const normalizeLocale = (tag: unknown): Locale | null => {
  if (typeof tag !== 'string') return null;
  const normalized = tag.trim().toLowerCase().replaceAll('_', '-');
  const [code, ...subtags] = normalized.split('-');
  // Explicit script wins over region; the Chinese catalog supports Simplified only.
  if (code === 'zh' && (subtags.includes('hant') || (!subtags.includes('hans') && ['tw', 'hk', 'mo'].some(region => subtags.includes(region))))) return null;
  return Object.hasOwn(supportedLanguages, code) ? code as Locale : null;
};
export const resolveLocale = (preferred: readonly string[], override?: string | null): Locale => {
  const selected = normalizeLocale(override);
  if (selected) return selected;
  for (const tag of preferred) {
    const candidate = normalizeLocale(tag);
    if (candidate) return candidate;
  }
  return 'en';
};
