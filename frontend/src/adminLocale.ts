import { useCallback } from "react";
import { translate, useLocale, type Locale, type TranslationParams } from "./i18n.ts";

const adminLabels: Record<string, string> = {
  "Advanced": "Fortgeschritten", "Overdrive": "Leistungsboost", "Rapid": "Schnellfeuer",
  "Start Overdrive": "Start-Leistungsboost", "Home-Musik": "Startseitenmusik",
};

// Retain German-authored source labels while honoring the same language choice as the game.
// The optional default preserves callers of this standalone formatter; UI callers bind locale.
export const adminText = (source: string, params: TranslationParams = {}, locale: Locale = "de") => {
  if (locale !== "de") return translate(locale, source, params);
  const text = (adminLabels[source] ?? translate("de", source))
    .replace(/\bAdvanced\b/g, "Fortgeschritten");
  return text.replace(/\{(\w+)\}/g, (placeholder, name: string) =>
    Object.hasOwn(params, name) ? String(params[name]) : placeholder);
};

export const useAdminLocale = () => {
  const selected = useLocale();
  const { locale } = selected;
  // Owner checks depend on this translator. A render during a pending check
  // must not invalidate the request and immediately start another one.
  const t = useCallback((source: string, params?: TranslationParams) => adminText(source, params, locale), [locale]);
  return { ...selected, t };
};
