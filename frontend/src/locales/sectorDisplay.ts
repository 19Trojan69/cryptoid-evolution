import { reportLocalizationFailure, translate, type Locale } from '../i18n.ts';
import { sectorName } from '../pages/sectorManager.ts';

const labels = ['GENESIS BELT', 'CRYSTAL CHAIN', 'MEME NEBULA', 'DARK LEDGER', 'MAINNET CORE', 'QUANTUM VAULT'] as const;

/** Translate the displayed title while retaining the canonical campaign-pass suffix byte for byte. */
export const localizedSectorName = (locale: Locale, sector: number): string => {
  const canonical = sectorName(sector);
  const source = labels.find(label => canonical === label || canonical.startsWith(`${label} `));
  if (!source) {
    reportLocalizationFailure(locale, canonical, 'missing');
    return translate(locale, 'Content unavailable. Please retry.');
  }
  return canonical.replace(source, translate(locale, source));
};
