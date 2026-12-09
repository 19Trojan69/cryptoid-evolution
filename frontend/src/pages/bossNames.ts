import { BOSS_NAMES } from "../../../backend/src/bossNames.ts";
import { translate, type Locale } from "../i18n.ts";
export { BOSS_NAMES };

/** Stable callsigns are proper names. Unknown IDs retain a localized descriptive label. */
export const bossName = (id: number, locale: Locale = "en"): string =>
  BOSS_NAMES[id - 1] || `${translate(locale, "Boss")} ${id}`;
