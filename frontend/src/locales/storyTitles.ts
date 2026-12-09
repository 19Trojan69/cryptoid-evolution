import { useEffect, useState } from 'react';
import { reportLocalizationFailure, translate } from '../i18n.ts';
import { documentLanguage, type Locale, type SupportedLocale } from './config.ts';
import sources from './storyTitles/sources.json' with { type: 'json' };
import english from './storyTitles/en.json' with { type: 'json' };

export type StoryTitlePack = { locale: string; sourceHash: string; entries: Record<string, string> };
const loaders: Record<SupportedLocale, () => Promise<{ default: StoryTitlePack }>> = {
  en: async () => ({ default: english }),
  de: () => import('./storyTitles/de.json'),
  es: () => import('./storyTitles/es.json'),
  fr: () => import('./storyTitles/fr.json'),
  pt: () => import('./storyTitles/pt.json'),
  it: () => import('./storyTitles/it.json'),
  pl: () => import('./storyTitles/pl.json'),
  tr: () => import('./storyTitles/tr.json'),
  ru: () => import('./storyTitles/ru.json'),
  hr: () => import('./storyTitles/hr.json'),
  cs: () => import('./storyTitles/cs.json'),
  sk: () => import('./storyTitles/sk.json'),
  hu: () => import('./storyTitles/hu.json'),
  ro: () => import('./storyTitles/ro.json'),
  sr: () => import('./storyTitles/sr.json'),
  uk: () => import('./storyTitles/uk.json'),
  th: () => import('./storyTitles/th.json'),
  zh: () => import('./storyTitles/zh.json'),
  vi: () => import('./storyTitles/vi.json'),
};
const sourceIds = new Map(sources.entries.map(entry => [entry.source, entry.id]));
const sceneTitles = new Map(sources.references.map(reference => [reference.scene, reference.source]));
export const storyTitleSources = sources;

export function isValidStoryTitlePack(locale: Locale, value: unknown): value is StoryTitlePack {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const pack = value as Partial<StoryTitlePack>;
  if (pack.locale !== locale || pack.sourceHash !== sources.sourceHash || !pack.entries || typeof pack.entries !== 'object'
    || Array.isArray(pack.entries) || Object.keys(pack.entries).length !== sources.entries.length) return false;
  return sources.entries.every(({ id, source }) => typeof pack.entries![id] === 'string' && pack.entries![id].trim()
    && (locale === 'en' ? pack.entries![id] === source : pack.entries![id] !== source));
}

export async function loadStoryTitles(locale: Locale): Promise<StoryTitlePack> {
  const load = loaders[locale as SupportedLocale];
  if (!load) throw new Error('Unsupported story-title locale');
  const pack = (await load()).default;
  if (!isValidStoryTitlePack(locale, pack)) throw new Error('Invalid story-title language chunk');
  return pack;
}

export function useStoryTitles(locale: Locale) {
  const [loaded, setLoaded] = useState<{ locale: Locale; pack: StoryTitlePack | null }>();
  useEffect(() => {
    if (locale === 'en' || loaded?.locale === locale) return;
    let active = true;
    void loadStoryTitles(locale).then(pack => { if (active) setLoaded({ locale, pack }); }, () => {
      if (!active) return;
      setLoaded({ locale, pack: null });
      reportLocalizationFailure(locale, 'story-titles', 'missing');
    });
    return () => { active = false; };
  }, [locale, loaded]);
  const result = loaded?.locale === locale ? loaded : undefined;
  return { pack: locale === 'en' ? english : result?.pack ?? undefined, pending: locale !== 'en' && !result,
    failed: locale !== 'en' && result?.pack === null, retry: () => setLoaded(undefined) };
}

/** Proper boss names stay unchanged; the surrounding scene labels use the same active locale. */
export function localizedStoryTitle(scene: string, locale: Locale, pack?: StoryTitlePack): string | undefined {
  const source = sceneTitles.get(scene);
  if (!source) {
    reportLocalizationFailure(locale, `story-title/${scene}`, 'missing');
    return undefined;
  }
  const template = /^(Intro|Outro) (.+)$/.exec(source);
  if (template) return `${translate(locale, template[1] === 'Intro' ? 'Boss-Intro' : 'Boss-Outro')} · ${template[2]}`;
  const id = sourceIds.get(source);
  if (locale === 'en') return source;
  return pack?.locale === locale && pack.sourceHash === sources.sourceHash && id ? pack.entries[id] : undefined;
}

export function localizedStoryHeading(scene: string, source: string, locale: Locale, pack?: StoryTitlePack): string {
  if (source === 'CRYPTOID EVOLUTION') return source;
  const level = /^LEVEL (\d+)$/.exec(source);
  if (level) return `${translate(locale, 'Level')} ${new Intl.NumberFormat(documentLanguage(locale), { minimumIntegerDigits: 2, useGrouping: false }).format(Number(level[1]))}`.toLocaleUpperCase(documentLanguage(locale));
  if (source === 'INCOMING TRANSMISSION') return translate(locale, 'Incoming transmission').toLocaleUpperCase(documentLanguage(locale));
  return (localizedStoryTitle(scene, locale, pack) ?? '').toLocaleUpperCase(documentLanguage(locale));
}
