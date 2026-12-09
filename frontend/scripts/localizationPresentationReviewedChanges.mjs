// Exactly four localized presentation fragments. Every other controller byte stays pinned.
export const localizationPresentationChanges = [
  {
    "before": "title={`${t(\"CORE WARDEN\")} · ${t(\"Sector\")} boss`}",
    "after": "title={`${t(\"CORE WARDEN\")} · ${t(\"Boss\")}`}"
  },
  {
    "before": "title={`${cryptoidDisplayName[asteroid.type]} · ${asteroid.shipClass} · ${asteroid.faction}`}",
    "after": "title={`${cryptoidDisplayName[asteroid.type]} · ${t(({ light: \"Light\", medium: \"Medium\", heavy: \"Heavy\", elite: \"Elite\" })[asteroid.shipClass])} · ${asteroid.faction}`}"
  },
  {
    "before": "${t(\"Tap to choose a weapon and pause. Resume follows a 3–2–1 countdown.\")}${shipStage > 1 ? ` ${t(\"Projectile hits left\")}: ${game.projectileGuard}` : \"\"}",
    "after": "${t(\"Tap to choose a weapon and pause. Resume follows a 3–2–1 countdown.\")}"
  },
  {
    "before": "${cryptoidMotionClass(asteroid)}`} title=",
    "after": "${cryptoidMotionClass(asteroid)}`} data-phase-label={asteroid.cloaked ? t(\"PHASED\") : undefined} title="
  }
];

export function restoreLocalizationPresentationChanges(source) {
  for (const {before, after} of localizationPresentationChanges) {
    if (source.includes(before)) {
      if (source.split(before).length !== 2) throw Error("Ambiguous localization baseline");
      continue;
    }
    if (source.split(after).length !== 2) throw Error("Expected one exact localization presentation change");
    source = source.replace(after, () => before);
  }
  return source;
}
