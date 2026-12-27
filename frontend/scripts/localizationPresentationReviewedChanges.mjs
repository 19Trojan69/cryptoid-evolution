import { restoreCareerDisplay } from './careerDisplayReviewedChanges.mjs';
// Exactly 11 localized presentation fragments. Every other controller byte stays pinned.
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
  },
  {
    "before": "import { ENTRY_GAP_MS, FORMATION_SETTLE_MS, SECTION_CLEAR_MS, SECTION_INTRO_MS, arrangeFormationBySize, campaignLevel, formationBelowHud, formationLayout, formationReady, formationSlotsForCount, sectionInSector, sectionPhase, sectorInChapter, sectorName, type SectorPhase } from \"./sectorManager\";",
    "after": "import { ENTRY_GAP_MS, FORMATION_SETTLE_MS, SECTION_CLEAR_MS, SECTION_INTRO_MS, arrangeFormationBySize, campaignLevel, formationBelowHud, formationLayout, formationReady, formationSlotsForCount, sectionInSector, sectionPhase, sectorInChapter, type SectorPhase } from \"./sectorManager\";\nimport { localizedSectorName } from \"../locales/sectorDisplay\";"
  },
  {
    "before": "      {displayedSummary && !rewardCards.length && !homePrompt && <LevelCompletion key={displayedSummary.stage} summary={displayedSummary} name={sectorName(game.sector)} headline={transitionHeadline}",
    "after": "      {displayedSummary && !rewardCards.length && !homePrompt && <LevelCompletion key={displayedSummary.stage} summary={displayedSummary} name={localizedSectorName(locale, game.sector)} headline={transitionHeadline}",
    // restoreStoryBriefingChanges has already removed displayedSummary in the
    // gameOverIdle consumer. Accept only its exact, already unlocalized block.
    "restoredStoryBefore": "      {bossSummary && !rewardCards.length && !homePrompt && <LevelCompletion key={bossSummary.stage} summary={bossSummary} name={sectorName(game.sector)} headline={transitionHeadline}\n        bonusHits={game.bonusHits} bonus={bonusReward(game.bonusHits, game.sector)} chainShards={bonusChainReward(game.chainBlocks, game.bonusHits, game.sector)}\n        bonusHeart={game.bonusResult.includes(' · +1 HEART')}\n        saveDestination={accountRun ? 'account' : adminRunRef.current ? 'test' : 'device'}\n        deviceSaved={guestCreditedShardsRef.current >= bossSummary.shards} prepared={bossSummaryPrepared}\n        saving={bossSummarySaving} failed={bossSummaryFailed} continuing={bossSummaryContinuing} failureMessage={bossSummaryFailure}\n        onRetry={() => { if (bossSummaryContinueFailed) void continueBossSummary(true); else void prepareBossSummary(true); }} onContinue={() => { void continueBossSummary(); }} />}"
  },
  {
    "before": "        <div className=\"game-label\">{adminRunRef.current && <strong>{t(\"Admin center\")} · </strong>}{t(\"LEVEL\")} {levelLabel} <span>· <strong className=\"game-region-name\">{sectorName(game.sector)}</strong> · {game.encounter === \"normal\" ? `${t(\"Block\")} ${sectorLabel}/${BLOCKS_PER_CHAIN}` : game.encounter === \"bonus\" ? t(\"BONUS CHALLENGE\") : t(\"CORE WARDEN\")}</span></div>",
    "after": "        <div className=\"game-label\">{adminRunRef.current && <strong>{t(\"Admin center\")} · </strong>}{t(\"LEVEL\")} {levelLabel} <span>· <strong className=\"game-region-name\">{localizedSectorName(locale, game.sector)}</strong> · {game.encounter === \"normal\" ? `${t(\"Block\")} ${sectorLabel}/${BLOCKS_PER_CHAIN}` : game.encounter === \"bonus\" ? t(\"BONUS CHALLENGE\") : t(\"CORE WARDEN\")}</span></div>"
  },
  {
    "before": "            {resumeOffer.mission && <><p className=\"desktop-menu-only\">{t(\"Resume at section {section} · {phase} · {lives} · {score} points.\", { section: resumeOffer.mission.sector, phase: t(resumeOffer.mission.phase === \"normal\" ? \"Block\" : resumeOffer.mission.phase === \"boss\" ? \"Boss\" : \"Bonus round\"), lives: lives(resumeOffer.mission.snapshot.hearts), score: resumeOffer.mission.snapshot.score })}</p><div className=\"mobile-menu-only mission-resume-summary\"><strong>{sectorName(resumeOffer.mission.sector)}</strong><p>{t(\"Level\")} {campaignLevel(resumeOffer.mission.sector)} · {resumeOffer.mission.phase === \"normal\" ? `${t(\"Block\")} ${sectorInChapter(resumeOffer.mission.sector)}/9` : resumeOffer.mission.phase === \"boss\" ? t(\"Boss\") : t(\"Bonus round\")} · {lives(resumeOffer.mission.snapshot.hearts)}</p><p>{resumeOffer.mission.snapshot.score} {t(\"Score\")} · {resumeOffer.mission.snapshot.shards} {t(\"Shards\")}</p></div></>}",
    "after": "            {resumeOffer.mission && <><p className=\"desktop-menu-only\">{t(\"Resume at section {section} · {phase} · {lives} · {score} points.\", { section: resumeOffer.mission.sector, phase: t(resumeOffer.mission.phase === \"normal\" ? \"Block\" : resumeOffer.mission.phase === \"boss\" ? \"Boss\" : \"Bonus round\"), lives: lives(resumeOffer.mission.snapshot.hearts), score: resumeOffer.mission.snapshot.score })}</p><div className=\"mobile-menu-only mission-resume-summary\"><strong>{localizedSectorName(locale, resumeOffer.mission.sector)}</strong><p>{t(\"Level\")} {campaignLevel(resumeOffer.mission.sector)} · {resumeOffer.mission.phase === \"normal\" ? `${t(\"Block\")} ${sectorInChapter(resumeOffer.mission.sector)}/9` : resumeOffer.mission.phase === \"boss\" ? t(\"Boss\") : t(\"Bonus round\")} · {lives(resumeOffer.mission.snapshot.hearts)}</p><p>{resumeOffer.mission.snapshot.score} {t(\"Score\")} · {resumeOffer.mission.snapshot.shards} {t(\"Shards\")}</p></div></>}"
  },
  {
    "before": "          <span>{levelComplete || levelIntro ? sectorName(game.sector) : game.encounter === \"bonus\" ? game.phase === \"SECTOR_CLEAR\" ? t(\"BONUS COMPLETE\") : `${t(\"LEVEL\")} ${levelLabel} · ${sectorName(game.sector)}` : game.encounter !== \"normal\" ? `${t(\"LEVEL\")} ${levelLabel} · ${sectorName(game.sector)}` : game.phase === \"SECTOR_CLEAR\" ? t(\"BLOCK LINKED\") : `${t(\"LEVEL\")} ${levelLabel} · ${sectorName(game.sector)}`}</span>",
    "after": "          <span>{levelComplete || levelIntro ? localizedSectorName(locale, game.sector) : game.encounter === \"bonus\" ? game.phase === \"SECTOR_CLEAR\" ? t(\"BONUS COMPLETE\") : `${t(\"LEVEL\")} ${levelLabel} · ${localizedSectorName(locale, game.sector)}` : game.encounter !== \"normal\" ? `${t(\"LEVEL\")} ${levelLabel} · ${localizedSectorName(locale, game.sector)}` : game.phase === \"SECTOR_CLEAR\" ? t(\"BLOCK LINKED\") : `${t(\"LEVEL\")} ${levelLabel} · ${localizedSectorName(locale, game.sector)}`}</span>"
  },
  {
    "before": "          {game.encounter === 'boss-intro' && <small className=\"boss-callsign\">{bossName(Math.ceil(game.sector / 10))}</small>}",
    "after": "          {game.encounter === 'boss-intro' && <small className=\"boss-callsign\">{bossName(Math.ceil(game.sector / 10), locale)}</small>}"
  },
  {
    "before": "            <p className=\"mission-pause-sector\">{sectorName(game.sector)} <span>· {t(\"Level\")} {levelLabel} · {game.encounter === \"normal\" ? `${t(\"Block\")} ${sectorLabel}/${BLOCKS_PER_CHAIN}` : game.encounter === \"bonus\" ? t(\"Bonus round\") : t(\"Boss\")}</span></p>",
    "after": "            <p className=\"mission-pause-sector\">{localizedSectorName(locale, game.sector)} <span>· {t(\"Level\")} {levelLabel} · {game.encounter === \"normal\" ? `${t(\"Block\")} ${sectorLabel}/${BLOCKS_PER_CHAIN}` : game.encounter === \"bonus\" ? t(\"Bonus round\") : t(\"Boss\")}</span></p>"
  }
];

export function restoreLocalizationPresentationChanges(source) {
  source = restoreCareerDisplay(source);
  for (const {before, after, restoredStoryBefore} of localizationPresentationChanges) {
    if (restoredStoryBefore && source.includes(restoredStoryBefore)) {
      if (source.split(restoredStoryBefore).length !== 2 || source.includes(before) || source.includes(after)) {
        throw Error("Ambiguous localization story baseline");
      }
      continue;
    }
    if (source.includes(before)) {
      if (source.split(before).length !== 2) throw Error("Ambiguous localization baseline");
      continue;
    }
    if (source.split(after).length !== 2) throw Error("Expected one exact localization presentation change");
    source = source.replace(after, () => before);
  }
  return source;
}
