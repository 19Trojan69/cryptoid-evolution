import sources from './nft/sources.json';
import { isSupportedLocale, type SupportedLocale } from './config';

export type NftTextPack = { locale: string; sourceHash: string; translations: Record<string, string> };
const modules = import.meta.glob<{ default: NftTextPack }>('./nft/*.json');
const cache = new Map<SupportedLocale, Promise<NftTextPack>>();
const sourceIds = new Map(sources.entries.map(entry => [entry.source, entry.id]));

export function validateNftTextPack(pack: NftTextPack, locale: SupportedLocale): NftTextPack {
  const ids = sources.entries.map(entry => entry.id).sort();
  if (!pack || pack.locale !== locale || pack.sourceHash !== sources.sourceHash
    || JSON.stringify(Object.keys(pack.translations ?? {}).sort()) !== JSON.stringify(ids)
    || ids.some(id => typeof pack.translations[id] !== 'string' || !pack.translations[id].trim()))
    throw new Error('Invalid NFT translation pack');
  return pack;
}

export async function loadNftTextPack(locale: string): Promise<NftTextPack> {
  if (!isSupportedLocale(locale)) throw new Error('Unsupported NFT locale');
  let promise = cache.get(locale);
  if (!promise) {
    const loader = modules[`./nft/${locale}.json`];
    if (!loader) throw new Error('Missing NFT translation module');
    promise = loader().then(module => validateNftTextPack(module.default, locale));
    cache.set(locale, promise);
    promise.catch(() => { cache.delete(locale); });
  }
  return promise;
}

/** Exact source matching also rejects new or changed database copy at runtime. */
export function nftText(pack: NftTextPack, source: string): string | undefined {
  const id = sourceIds.get(source);
  return id === undefined ? undefined : pack.translations[id];
}
