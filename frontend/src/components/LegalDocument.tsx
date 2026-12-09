import { useEffect, useState } from 'react';
import { reportLocalizationFailure, useLocale } from '../i18n';
import { legalDocumentLanguage, loadLegalDocument, type LegalParagraph } from '../locales/legal';
import { shipSaveNetwork } from '../pages/shipFleet';

export default function LegalDocument({ kind }: { kind: 'privacy' | 'terms' }) {
  const { locale, t } = useLocale();
  const [attempt, retry] = useState(0);
  const identity = `${locale}:${kind}:${shipSaveNetwork}:${attempt}`;
  const [result, setResult] = useState<{ identity: string; paragraphs?: LegalParagraph[]; error?: boolean }>();
  useEffect(() => {
    let current = true;
    void loadLegalDocument(locale, kind, shipSaveNetwork).then(paragraphs => {
      if (current) setResult({ identity, paragraphs });
    }).catch(() => {
      if (!current) return;
      reportLocalizationFailure(locale, `legal:${kind}`, 'missing');
      setResult({ identity, error: true });
    });
    return () => { current = false; };
  }, [locale, kind, identity]);
  const document = result?.identity === identity ? result : undefined;
  if (!document) return <p role="status">{t('Loading…')}</p>;
  if (document.error) return <div role="alert"><p>{t('Content unavailable. Please retry.')}</p><button type="button" onClick={() => retry(value => value + 1)}>{t('Retry')}</button></div>;
  return <>
    <div className="legal-document-content" lang={legalDocumentLanguage(locale)} role="document" tabIndex={0} aria-label={t(kind === 'privacy' ? 'Privacy policy' : 'Terms of service')}>
      {document.paragraphs?.map(({ id, heading, text }) => {
        if (heading === 1) return <h2 key={id}>{text}</h2>;
        if (heading > 1) return <h3 key={id}>{text}</h3>;
        return <p key={id}>{text.split(/\*\*([^*]+)\*\*/).map((part, i) => i % 2 ? <strong key={i}>{part}</strong> : part)}</p>;
      })}
    </div>
  </>;
}
