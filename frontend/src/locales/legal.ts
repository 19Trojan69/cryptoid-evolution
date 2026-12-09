import sources from './legal/sources.json';
import { documentLanguage, isSupportedLocale, type SupportedLocale } from './config';

export type LegalKind = 'privacy' | 'terms';
export type LegalParagraph = { id: string; heading: number; text: string };
type LegalPack = { locale: string; sourceHash: string; translations: Record<string, string> };
const modules = import.meta.glob<{ default: LegalPack }>('./legal/*.json');
const loaded = new Map<SupportedLocale, Promise<LegalPack>>();

/** Validate every paragraph before displaying any part of a legal document. */
export function validateLegalPack(pack: LegalPack, locale: SupportedLocale): LegalPack {
  const ids = sources.entries.map(entry => entry.id).sort();
  if (!pack || pack.locale !== locale || pack.sourceHash !== sources.sourceHash
    || JSON.stringify(Object.keys(pack.translations ?? {}).sort()) !== JSON.stringify(ids)
    || ids.some(id => typeof pack.translations[id] !== 'string' || !pack.translations[id].trim()))
    throw new Error('Invalid legal translation pack');
  return pack;
}

export async function loadLegalDocument(locale: string, kind: LegalKind, network: 'mainnet' | 'testnet'): Promise<LegalParagraph[]> {
  if (!isSupportedLocale(locale)) throw new Error('Unsupported legal locale');
  let promise = loaded.get(locale);
  if (!promise) {
    const loader = modules[`./legal/${locale}.json`];
    if (!loader) throw new Error('Missing legal translation module');
    promise = loader().then(module => validateLegalPack(module.default, locale));
    loaded.set(locale, promise);
    promise.catch(() => { loaded.delete(locale); });
  }
  const pack = await promise;
  const key = kind === 'privacy' ? 'privacy' : network === 'testnet' ? 'testnetTerms' : 'mainnetTerms';
  return sources.documents[key].map(({ id, heading }) => ({ id, heading, text: pack.translations[id] }));
}
export const legalDocumentLanguage = documentLanguage;
