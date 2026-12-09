import { createHash } from 'node:crypto';

const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

/** Stable aliases are tied to their resolved English source and authored language. */
export function translationRevisionState(entries, codes, readValue) {
  return {
    schemaVersion: 1,
    languages: [...codes],
    entries: Object.fromEntries(entries.map(entry => {
      const english = readValue('en', entry);
      return [entry.stableId, {
        source: entry.source,
        language: entry.language,
        sourceHash: hash({ source: entry.source, language: entry.language, english }),
        translations: Object.fromEntries(codes.map(locale => [locale, hash(readValue(locale, entry))])),
      }];
    })),
  };
}

export function checkTranslationRevisions(previous, current) {
  if (!previous) return [{ reason: 'missing-source-revisions', file: 'src/locales/translation-revisions.json' }];
  const errors = [];
  if (previous.schemaVersion !== current.schemaVersion || JSON.stringify(previous.languages) !== JSON.stringify(current.languages))
    errors.push({ reason: 'source-revision-contract', expected: current.languages, actual: previous.languages });
  for (const [id, entry] of Object.entries(current.entries)) {
    const stored = previous.entries?.[id];
    if (!stored || stored.sourceHash !== entry.sourceHash) {
      for (const locale of current.languages) errors.push({ reason: stored ? 'stale-source-revision' : 'unregistered-source-revision', id, locale, source: entry.source });
    } else {
      for (const locale of current.languages) if (stored.translations?.[locale] !== entry.translations[locale])
        errors.push({ reason: 'unrecorded-translation-revision', id, locale, source: entry.source });
    }
  }
  return errors;
}

/** Refuse to mark unchanged translations current after editing their original. */
export function assertRevisionUpdate(previous, current) {
  if (!previous) return;
  const stale = [];
  for (const [id, entry] of Object.entries(current.entries)) {
    const stored = previous.entries?.[id];
    if (!stored || stored.sourceHash === entry.sourceHash) continue;
    for (const locale of current.languages) {
      if (locale === entry.language || locale === 'en') continue;
      if (stored.translations?.[locale] === entry.translations[locale]) stale.push({ id, locale, source: entry.source });
    }
  }
  if (stale.length) throw new Error(`Source changes require updated translations; unchanged: ${JSON.stringify(stale)}`);
}
