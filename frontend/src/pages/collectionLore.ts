import { supportedLocaleCodes, type Locale } from '../locales/config.ts';
import collectionLoreContract from '../locales/collectionLoreContract.json' with { type: 'json' };

export type CollectionLore = {
  locale: Locale;
  sourceHash: string;
  bosses: Record<number, [title: string, origin: string, current: string]>;
  ships: Record<string, [origin: string, capture: string, advanced: string, elite: string]>;
};

// The other five languages already have complete card stories in their catalogs.
export const supplementalCollectionLocales = new Set<Locale>(
  supportedLocaleCodes.filter(locale => !['en', 'de', 'es', 'zh', 'vi'].includes(locale)),
);

export { collectionLoreContract };

/** Reject partial or stale downloads before a card can read its translated story. */
export function isValidCollectionLore(locale: Locale, value: unknown): value is CollectionLore {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const pack = value as Partial<CollectionLore>;
  if (pack.locale !== locale || pack.sourceHash !== collectionLoreContract.sourceHash) return false;
  for (const category of ['bosses', 'ships'] as const) {
    const cards = pack[category];
    const expected = collectionLoreContract[category];
    if (!cards || typeof cards !== 'object' || Array.isArray(cards)
      || Object.keys(cards).length !== Object.keys(expected).length) return false;
    for (const [id, count] of Object.entries(expected)) {
      const lines = (cards as Record<string, unknown>)[id];
      if (!Array.isArray(lines) || lines.length !== count
        || lines.some(line => typeof line !== 'string' || !line.trim() || /[<>\n]|\{\{/.test(line))) return false;
    }
  }
  return new Set(Object.values(pack.bosses!).map(([title]) => title)).size === Object.keys(collectionLoreContract.bosses).length;
}
