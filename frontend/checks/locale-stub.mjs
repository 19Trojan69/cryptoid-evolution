export const translate=(_locale,s,p)=>p?Object.entries(p).reduce((a,[k,v])=>a.replaceAll('{'+k+'}',String(v)),s):s;
export const useLocale=()=>({locale:'de',t:(s,p)=>translate('de',s,p),lives:n=>n+' lives',choose:()=>{},automatic:true});
export const languages=[];
export const reportLocalizationFailure=details=>{throw new Error('Unexpected localization failure in engine host: '+JSON.stringify(details));};
// This gameplay host has no translated catalog; a requested localized dossier must fail explicitly.
export const hasTranslation=()=>false;
