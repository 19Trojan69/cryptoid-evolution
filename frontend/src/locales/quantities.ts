import type { Locale } from '../i18n.ts';

const lifeLabels: Record<Locale, Partial<Record<Intl.LDMLPluralRule, string>> & { other: string }> = {
  en: { one: 'life', other: 'lives' }, de: { other: 'Leben' },
  es: { one: 'vida', other: 'vidas' }, fr: { one: 'vie', other: 'vies' },
  pt: { one: 'vida', other: 'vidas' }, it: { one: 'vita', other: 'vite' },
  pl: { one: 'życie', few: 'życia', other: 'żyć' }, tr: { other: 'can' },
  ru: { one: 'жизнь', few: 'жизни', other: 'жизней' },
  hr: { one: 'život', few: 'života', other: 'života' },
  cs: { one: 'život', few: 'životy', other: 'životů' },
  sk: { one: 'život', few: 'životy', other: 'životov' },
  hu: { other: 'élet' }, ro: { one: 'viață', few: 'vieți', other: 'de vieți' },
  sr: { one: 'живот', few: 'живота', other: 'живота' },
  uk: { one: 'життя', few: 'життя', other: 'життів' }, th: { other: 'ชีวิต' },
  zh: { other: '条生命' }, vi: { other: 'mạng' }, id: { other: 'nyawa' },
  ko: { other: '목숨' }, ja: { other: 'ライフ' }, hi: { other: 'जीवन' }, bn: { other: 'জীবন' },
  ar: { one: 'حياة', two: 'حياتان', few: 'حيوات', other: 'حياة' },
  ur: { other: 'جان' }, fa: { other: 'جان' }, fil: { other: 'buhay' }, sw: { other: 'maisha' },
};
const rules = new Map<Locale, Intl.PluralRules>();
const numbers = new Map<Locale, Intl.NumberFormat>();
export const formatLives = (locale: Locale, count: number) => {
  if (!rules.has(locale)) rules.set(locale, new Intl.PluralRules(locale));
  if (!numbers.has(locale)) numbers.set(locale, new Intl.NumberFormat(locale));
  const category = rules.get(locale)!.select(count);
  const labels = lifeLabels[locale];
  return `${numbers.get(locale)!.format(count)} ${labels[category] ?? labels.other}`;
};
