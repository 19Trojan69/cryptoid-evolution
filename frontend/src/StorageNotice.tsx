import { useSyncExternalStore } from 'react';
import { useLocale } from './i18n';
import { dismissStorageWarning, hasStorageWarning, watchStorage } from './lib/browserStorage';
import { shipStorageReady } from './pages/shipFleet';

export function StorageNotice() {
  const { t } = useLocale();
  const warning = useSyncExternalStore(watchStorage, hasStorageWarning);
  if (!shipStorageReady) return <main className="admin-shell"><section className="admin-panel" role="alert">
    <h1>{t("This page could not be loaded.")}</h1>
    <p>{t("Local saving is limited. Allow site storage or free up space without deleting game data.")}</p>
    <button className="admin-button" type="button" onClick={() => window.location.reload()}>{t("Reload page")}</button>
  </section></main>;
  if (!warning) return null;
  return <aside role="alert" style={{position:"fixed", pointerEvents:"none", zIndex:2147483640, top:"max(8px, env(safe-area-inset-top))", left:"50%", transform:"translateX(-50%)", width:"min(95vw, 32rem)", maxHeight:"45dvh", overflow:"auto", display:"flex", alignItems:"center", gap:8, padding:"8px 12px", borderRadius:12, border:"1px solid #ffc867", background:"#16142c", color:"white", fontSize:14, lineHeight:1.35}}>
    <span>{t("Local saving is limited. Allow site storage or free up space without deleting game data.")}</span>
    <button type="button" aria-label={t("Close")} onClick={dismissStorageWarning} style={{pointerEvents:"auto", minWidth:44, minHeight:44, fontSize:20, color:"white", background:"transparent", border:"none"}}>×</button>
  </aside>;
}
