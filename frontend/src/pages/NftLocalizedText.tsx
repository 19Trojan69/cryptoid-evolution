import { useEffect, useState } from 'react';
import { reportLocalizationFailure, useLocale } from '../i18n';
import { documentLanguage } from '../locales/config';
import { loadNftTextPack, nftText, type NftTextPack } from '../locales/nft';

export function useNftCopy() {
  const { locale } = useLocale();
  const [attempt, setAttempt] = useState(0);
  const identity = `${locale}:${attempt}`;
  const [result, setResult] = useState<{ identity: string; pack?: NftTextPack; failed?: boolean }>();
  useEffect(() => {
    let current = true;
    void loadNftTextPack(locale).then(pack => {
      if (current) setResult({ identity, pack });
    }).catch(() => {
      if (!current) return;
      reportLocalizationFailure(locale, 'nft:text-pack', 'missing');
      setResult({ identity, failed: true });
    });
    return () => { current = false; };
  }, [locale, identity]);
  const active = result?.identity === identity ? result : undefined;
  return { locale, pending: !active, failed: active?.failed === true,
    text: (source: string) => active?.pack ? nftText(active.pack, source) : undefined,
    retry: () => setAttempt(value => value + 1),
  };
}

/** Original artwork is preserved; its separate accessible description is localized. */
export default function NftLocalizedText({ source, retryable = true }: { source: string; retryable?: boolean }) {
  const { t } = useLocale();
  const copy = useNftCopy();
  const text = copy.text(source);
  useEffect(() => {
    if (!copy.pending && !copy.failed && text === undefined)
      reportLocalizationFailure(copy.locale, `nft:${source}`, 'missing');
  }, [copy.pending, copy.failed, copy.locale, source, text]);
  if (copy.pending) return <span role="status">{t('Loading…')}</span>;
  if (copy.failed || text === undefined) return <span role="alert">{t('Content unavailable. Please retry.')} {retryable && <button type="button" onClick={copy.retry}>{t('Retry')}</button>}</span>;
  return <span lang={documentLanguage(copy.locale)}>{text}</span>;
}
