import { readPreference, reportStorageFailure, savePreference, storageLimited } from "../lib/browserStorage.ts";
import { combatCryptoid, combatTiming, combatEntryStage, combatAttackPattern, createCombatVariety, readCombatVariety, type CombatVarietyRuntime } from './combatVariety';
import type { BonusRock, RockEffect } from './bonusRocks';
import {CanvasEffectLayer,CanvasImpact,canvasEffectResources,releaseIdleCanvasEffects} from './CanvasEffects';
import LevelCompletion from './LevelCompletion';
import { completionSaveFailure } from './completionSaveFailure';
import { advanceCompletionQuiet, LEVEL_COMPLETION_QUIET_MS } from './levelCompletionEntrance';
import type { BossSummary } from './bossSummaryTiming';
import './transitionNotices.css';
import { reinforcementIntroMs, releasedIntroClockMs, COMBAT_NOTICE_MS } from './transitionTiming';
import { useAuth } from '../hooks/useAuth';
import GameRoute from '../components/GameRoute';
import GameAccessGate from '../components/GameAccessGate';
import LoadingStripes from '../components/LoadingStripes';
import { enemyHealthClearance } from './enemyHealthClearance';
import { weaponResumeStepMs } from './weaponReloadTiming';
import WeaponSpentNotice from './WeaponSpentNotice';
import { createWeaponSpentNotice, updateWeaponReloadNotice, canShowWeaponSpentNotice, advanceWeaponSpentNotice, type SpentWeaponNotice } from './weaponSpentNotice';
import { enemyVisualDiameter } from './shipDisplayScale';
import { automaticStartWeapon, autoReloadKey, nextActiveWeapon, parseAutoReload, shouldAutoReload, type AutoReloadPreferences } from './weaponAutoReload';
import { shipSaveNetwork } from './shipFleet';
import { isTestnetWeaponPurchaseEnabled } from '../../../backend/src/paymentPolicy';
import { hangarCatalog, START_POWER_DURATION_MS } from '../../../backend/src/hangarCatalog';
import { bossCardAvailable } from './cardAvailability';
import { keepScreenAwake } from './screenWakeLock';
import CardReveal from './CardReveal';
import { availableShipCards, firstMissionStarterCards, type CardReward } from './cardRevealRules';
import { mergeCardReveals, rememberCard, hasSeenCard, syncCardReveals } from './cardRevealMemory';
import { primeCardSound, cardAudioAuditSnapshot, closeCardAudioForAudit } from './cardSound';
import { advanceBossCore } from './bossCore';
import { createBossBoundaryDiagnostics } from './bossBoundaryDiagnostics';
import { bossName } from './bossNames';
import { collectBossHeart, BOSS_HEART_POSITION, BOSS_EXTRA_LIFE_MS, type BossRewardState } from './bossReward';
import { activateBossExplosion, bossExplosionBudget, bossExplosionReady } from './bossExplosionBudget';
import './bossExplosionBudget.css';
import { BOSS_FULL_HEART_SHARDS, maxMissionHearts } from '../../../backend/src/lifeRules';
import './bossReward.css';
import { blockFlights, nextBlockFlight, GROUP_CLEAR_POINTS } from "./blockFlights";
import { COMBAT_STATE_KEYS, COMBAT_REF_KEYS, readCombatCheckpoint, type CombatCheckpoint } from "../../../backend/src/combatCheckpoint";
import BlockchainProgress from "./BlockchainProgress";
import { gameHaptics } from "./gameHaptics";
import { bindGameInput } from './gameInput';
import { startGuardedGameLoop, type GameInterruption } from './gameLoop';
import { isPiHostTimeout } from './guestPiTimeout';
import { simulationFrame } from './simulationFrame';
import { createProjectilePresentation } from './projectilePresentation';
import { requestGameFrame, cancelGameFrame } from '../lib/frameScheduler';
import { cssFramePacingStats } from '../lib/cssFramePacing';
import { recordGameDiagnostic, createGameSessionDiagnostics } from './gameDiagnostics';
import { createReloadGameMonitor, createResourceTrendMonitor, installReloadDiagnostics, recordReloadEvent, recordReloadSnapshot } from './reloadDiagnostics';
import { browserProbeRuntime, createPerformanceProbe, developerProbeEnabled } from './performanceDiagnostics';
import { createOwnerDiagnosticProbe } from './ownerFlightRecorder';
import { createOwnerAudioAudit, ownerAudioDisabled, noteAudioEvent } from './ownerAudioAudit';
import { renderWorkStats } from './renderWork';
import GameSceneBoundary from './GameSceneBoundary';
import PauseHistory, { PauseCode } from './PauseHistory';
import { advanceShipMotion, idleShipMotion, engineFlamePercent, explosionDiameter, fragmentFlight, hullIllumination, type ShipMotion } from "./shipRealism";
import { useLocale } from "../i18n";
import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { useNavigate } from "react-router-dom";
import { attackDuration, attackGroupSize, attackPosition, chooseAttackPattern, type AttackPattern } from "./attackPatterns";
import { entryPatternForSector, entryPosition, entryStartX, type EntryPattern } from "./entryPatterns";
import { ENTRY_GAP_MS, FORMATION_SETTLE_MS, SECTION_CLEAR_MS, SECTION_INTRO_MS, arrangeFormationBySize, campaignLevel, formationBelowHud, formationLayout, formationReady, formationSlotsForCount, sectionInSector, sectionPhase, sectorInChapter, type SectorPhase } from "./sectorManager";
import { localizedSectorName } from "../locales/sectorDisplay";
import { chooseCryptoid as originalCryptoid, cryptoidDisplayName, isGhostCloaked, type CryptoidClass, type CryptoidType, type FactionCode } from "./cryptoidRoster";
import { collectPowerUp as applyPowerUp, createPowerUpDrop, movePowerUps, powerUpDescriptions, powerUpNames, powerUpSymbols, POWER_UP_DURATION_MS, resolvePlayerDamage, type PowerUp, type PowerUpType } from "./powerUps";
import { readControlHand, readControlSensitivity, readControlZone, readShipStart, sensitivityMultiplier, shipStartHeight } from "./controlPreferences";
import { advanceShot, contactWithEnemy, enemyMotionVisible, MAX_PLAYER_SHOTS, movePlayer, PURCHASED_WEAPON_DURATION_MS, retainContactLatch, shipCollisionOutcome, shipContactPoint, shotHitsEnemy, type PlayerPosition, type PlayerShot } from "./playerCombat";
import { advanceEnemyShot, advanceEnemyFire, enemyVolleyKind, enemyAttackFireTime, enemyMuzzleOffsets, enemyShotHitsPlayer, enemyShotOutsideField, enemyShotLimit, type EnemyShot, type EnemyFireProgress } from "./enemyFire";
import { attackPressure, attackSlots } from "./attackPressure";
import SectorBackdrop from "./SectorBackdrop";
import Starfield from "./Starfield";
import { BONUS_FLIGHT_MS, BONUS_TARGET_COUNT, bonusEntryGap, bonusHeartReward, bonusPosition, bonusReward, bonusShowcaseShip, type BonusTarget } from "./bonusChallenge";
import { appendSectionBlock, bonusChainReward, BLOCKS_PER_CHAIN } from "./networkChain";
import { advanceAfterClear, BOSS_ENTRY_MS, BOSS_WARNING_MS, damageSectorBoss, bossVulnerable, createSectorBoss, moveSectorBoss, type SectorBoss } from "./sectorBoss";
import { playerSkins, enemyAppearance, selectedShip, shardBalance, ADMIN_MODE_KEY, ADMIN_TEST_CONFIG_KEY, ADMIN_SHIP_STAGE_KEY, ADMIN_START_SECTOR_KEY, SHARD_BALANCE_KEY, shipHullStyle, spriteStyle, spriteVisualOffset, type PlayerColorId } from "./shipFleet";
import PaintedShip from "./PaintedShip";
import GameShipVisual from "./GameShipVisual";
import GameHudStats from "./GameHudStats";
import { careerTotal, readCareerBase } from "./careerScore";
import { useInitialRef } from "./useInitialRef";
import { useShipVisualOffset, paintedShipResourceStats, useHullSourceReady } from "./paintedShip";
import { usePreparedGameHulls } from './usePreparedGameHulls';
import { sessionDiagnostic } from '../lib/sessionDiagnosticEvents';
import { contactWithBoss } from "./bossContact";
import { openingKillPickup } from "./pickupOrigin";
import { projectileGuardForStage, projectileImpact, powerUpPickupRadius, stageWeaponLevel, selectedShipStage, type ShipStage } from "./shipEvolution";
import { GameAudio, hasPrimedGameAudio, takePrimedGameAudio } from "./gameAudio";
import { EFFECTS_VOLUME_KEY, MUSIC_STORAGE_KEY, MUSIC_VOLUME_KEY, readEffectsVolume, readMusicVolume, resetAudioVolumeDefaults } from "./musicPreferences";
import { audioReturnCount, MusicPlayer, recoverMediaSession, takeHandoffGameMusic } from "./musicPlayback";
import SystemSettings from "./SystemSettings";
import { applySavedDisplaySettings } from './displaySettings';
import MissionWeaponShop from './MissionWeaponShop';
import MissionPowerDock from './MissionPowerDock';
import { useMissionPowers } from './useMissionPowers';
import type { MissionPower } from '../../../backend/src/missionPower';
import useModalNavigation from '../hooks/useModalNavigation';
import { BEST_SCORE_KEY, HIGHEST_SECTOR_KEY, TOTAL_DESTROYED_KEY } from "../lib/localRecordKeys";
import './weaponSelection.css';
import './equipmentEdge.css';
import { axiosClient } from "../lib/axiosClient";
import { accountSelection, createSaveQueue, loadAccountSave, localInventory, mutateAccountInventory, retrySave, snapshotOf, type AccountSave, type Snapshot } from "../lib/accountSave";
import axios from "axios";
import { makeShipVolley, shipFireInterval } from "./shipAttributes";
import { activateCollectedPower } from "./collectedPower";
import { leaveGameFullscreen } from "./gameFullscreen";
import StoryBriefing from "./story/StoryBriefing";
import { storyBriefingsEnabled } from "./story/storyPreferences";
import { bossOutroAtSector, bossStoryAtSector, levelStoryAtSector, storyScenes, type StoryScene } from "./story/storyScenes";
import { storyFadeMs } from "./story/storyFades";
import { levelDifficulty, MAX_DIFFICULTY_LEVEL } from "./levelDifficulty";
import { createDoubleKillCombo, creditComboDefeat, DOUBLE_KILL_SCORE, DOUBLE_KILL_SHARDS, type DoubleKillCombo } from "./doubleKillCombo";
import { missionShardBase, missionShardTotal, uncreditedGuestShards, BONUS_TARGET_SHARD_REWARD, bossPoints, bossShardReward, creditReward } from "./shardEarnings";
import { addPersistentHullFire, hullFireAtImpact, hullFireLimit, spriteFireSites, type HullFire } from "./hullFires";
import { bossExplosionSize, bossFallTargetY, bossFireSite } from "./bossCombat";
import { bossHitTarget } from "./bossHitTarget";
import { recordBossHullImpact } from './bossReactorTarget';
import BossWeaponsView from './BossWeaponsView';
import { preloadBossWeapons } from './bossWeaponTextures';
import { observeBossResources } from './bossResourceDiagnostics';
import BossHullView from './BossHullView';
import { BOSS_DEFEAT_MS } from './bossDefeatTiming';
import FinishedEffect from './FinishedEffect';
import { advanceBossTurrets, damageBossTurret, gunPosition } from './bossTurrets';
import { detonateBossBomb, disableEnemyWeapons } from './specialPowers';
import { bossWeapons } from './bossWeapons';
import { bossEscortAttackInterval, bossEscortCount, bossEscortReinforcements, bossEscortRosterIndex, bossEscortSlots, reactorEscortCount, advanceEscortReserve } from "./bossEscorts";
import { awardBlock, awardBonusMedal, awardBossSticker, awardChain, emptyRewardProgress, reachLevel, rewardRank, type RewardProgress } from "./rewardProgress";

const RETURN_DURATION_MS = 3_500;
const IMPACT_COOLDOWN_MS = 1_500;
const GAME_OVER_REVEAL_MS = 1_750;
const testnetMissionPowers = shipSaveNetwork === 'testnet';
const ENTRY_HUD_GAP_PX = 8;
const BOSS_VICTORY_VOLUME_BOOST = 1.6;
const BONUS_MUSIC_SOURCE = "/audio/bonus-orbit.mp3";
const COMPLETION_MUSIC_SOURCE = "/audio/level-complete.mp3";
// Let the deep impact lead before its long tail overlaps the victory cue.
const BOSS_FALL_DURATION_MS = BOSS_DEFEAT_MS;
const BOSS_VICTORY_START_MS = BOSS_FALL_DURATION_MS + 650;
// The complete victory recording is 3.408 seconds, including its release.
const BOSS_CLEAR_DURATION_MS = BOSS_VICTORY_START_MS + 3_700;
const pickupEffectLabels: Record<PowerUpType, string> = {
  shield: "Blocks the next hit", overdrive: "Double shot damage", weapon: "Weapon level", rapid: "Faster automatic fire", bomb: "Destroys enemies and shots", emp: "Disables enemy weapons for 7s",
};
const FORMATION_DATA_ROWS = [
  "1011010001101001110001010011011010101100",
  "0010110111010010010011111011000101100110",
  "1110001001011011100101000110110111001010",
  "0101011110100011001110101101010001101001",
  "1001100101110100110010110010011010110101",
] as const;

type AsteroidSize = "small" | "medium" | "large";
type GameStatus = "loading" | "playing" | "paused" | "destroying" | "game-over" | "victory";

type Asteroid = {
  id: number;
  escort?: boolean;
  x: number;
  y: number;
  size: AsteroidSize;
  type: CryptoidType;
  shipClass: CryptoidClass;
  sprite: number;
  color: PlayerColorId;
  faction: FactionCode;
  radius: number;
  reward: number;
  points: number;
  entryDuration: number;
  attackPace: number;
  cloaked: boolean;
  health: number;
  maxHealth: number;
  hitUntil?: number;
  hit?: HullFire;
  hullFires?: HullFire[];
  rotation: number;
  rotationSpeed: number;
  entryElapsed: number;
  entryStartX: number;
  entryStartY: number;
  entryTargetX: number;
  entryTargetY: number;
  entrySide: number;
  entryPattern: EntryPattern;
  entryStage?: number;
  entryIndex: number;
  formationSlot: number;
  formationSlotCount: number;
  formationElapsed: number;
  formationDuration: number;
  attackPattern: AttackPattern | null;
  attackDelay: number;
  attackLane: number;
  attackElapsed: number;
  returnElapsed: number;
  firedThisAttack: boolean;
  visualMotion?: ShipMotion;
  hullLight?: number;
  muzzleAt?: number;
  muzzleBarrels?: number;
  fireCycle?: number;
  fireProgress?: EnemyFireProgress;
  collidedThisAttack: boolean;
};

type Effect = {
  id: number;
  x: number;
  y: number;
  kind: "shield" | "explosion" | "boss-fall" | "boss-explosion" | "player-crash" | "player-explosion" | "shatter" | "bomb-wave" | "emp-wave" | "turret-hit" | "turret-burst";
  startedAt: number;
  turretBonus?: number;
  target?: "player";
  sprite?: number;
  debrisSize?: number;
  bossImage?: string;
  bossModel?: SectorBoss;
  bossHeight?: number;
  bossShipWidth?: number;
  bossFragments?: number;
  boundedBossImpact?: boolean;
  fieldWidth?: number;
  fieldHeight?: number;
  fallDistance?: number;
  fireSites?: readonly (readonly [number, number])[];
  explosionStages?: number;
  finalDelayMs?: number;
  debrisRotation?: number;
  shipClass?: CryptoidClass;
  debrisColor?: PlayerColorId;
  shipStage?: ShipStage;
  impactX?: number;
  impactY?: number;
  velocityX?: number;
  velocityY?: number;
  collision?: boolean;
};
type WeaponSource = "standard" | "paid" | "pickup";
const combatVarietyEnabled = true;
const chooseCryptoid = (stage: number, index: number) => combatVarietyEnabled ? combatCryptoid(stage, index) : originalCryptoid(stage, index);
type GameState = BossRewardState & { rocks: BonusRock[]; rockEffects: RockEffect[]; damageCount?: number; comboTotal?: number; playerHullFires?: HullFire[]; playerHit?: HullFire; bossHullLight: number; combo: DoubleKillCombo & { variety?: CombatVarietyRuntime }; asteroids: Asteroid[]; bonusTargets: BonusTarget[]; bonusHits: number; bonusResult: string; chainBlocks: number; chainResult: string; rewardNotice: string; boss: SectorBoss | null; encounter: "normal" | "boss-intro" | "boss-fight" | "boss-clear" | "bonus"; shots: PlayerShot[]; enemyShots: EnemyShot[]; player: PlayerPosition; thrust: number; effects: Effect[]; powerUps: PowerUp[]; powerUpTypes: PowerUpType[]; pickupNotice: { id: number; type: PowerUpType; remainingMs: number; level: number } | null; score: number; shardBase: number; shards: number; hearts: number; maxHearts: number; projectileGuard: number; shieldCharges: number; shieldMs: number; purchasedShieldMs: number; shieldActive: boolean; overdriveMs: number; overdriveTotalMs: number; rapidFireMs: number; rapidFireTotalMs: number; empMs: number; pendingStartPower: "shield" | "overdrive" | "rapid" | "bomb" | "emp" | null; weaponLevel: number; weaponSource: WeaponSource; weaponCap: number; paidWeaponLevel: number; paidWeaponMs: number; pickupWeaponLevel: number; pickupWeaponMs: number; unlockedWeapons: number[]; weaponTimers: number[]; destroyed: number; sector: number; section: number; phase: SectorPhase; status: GameStatus };

const advanceGameEffects = (effects: Effect[], time: number) => effects.map(effect => activateBossExplosion(effect, time)).filter(effect => time - effect.startedAt < (effect.kind === "bomb-wave" || effect.kind === "emp-wave" ? 850 : effect.kind === "turret-hit" ? 340 : effect.kind === "turret-burst" ? 720 : effect.kind === "boss-fall" ? BOSS_FALL_DURATION_MS + 100 : effect.kind === "boss-explosion" ? (effect.finalDelayMs ?? 0) + 3_400 : effect.kind === "player-explosion" ? 2_250 : effect.kind === "player-crash" ? 1_350 : effect.kind === "explosion" || effect.kind === "shatter" ? 2_250 : 390));
const blockExplosionPending = (state: GameState) => state.encounter === "normal" && state.phase === "SECTOR_CLEAR"
  && state.effects.some(effect => effect.kind === "explosion" || effect.kind === "shatter" || effect.kind === "bomb-wave");

const syncSelectedWeapon = (state: GameState) => {
  if (state.weaponSource === "pickup" && state.pickupWeaponMs <= 0) state.weaponSource = state.paidWeaponMs > 0 ? "paid" : "standard";
  if (state.weaponSource === "paid" && state.paidWeaponMs <= 0) state.weaponSource = state.pickupWeaponMs > 0 ? "pickup" : "standard";
  state.weaponLevel = state.weaponSource === "pickup" ? Math.min(state.weaponCap, state.pickupWeaponLevel) : state.weaponSource === "paid" ? state.paidWeaponLevel : 1;
};

const CockpitIcon = ({ kind }: { kind: "home" | "play" | "pause" }) => <svg className="game-control-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{kind === "home" ? <><path d="m3 11 9-7 9 7" /><path d="M5 10v10h14V10M10 20v-6h4v6" /></> : kind === "play" ? <path d="M8 5 19 12 8 19Z" fill="currentColor" stroke="none" /> : <><rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor" stroke="none" /><rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor" stroke="none" /></>}</svg>;

const TimedRing = ({ remainingMs, durationMs }: { remainingMs: number; durationMs: number }) => {
  const circumference = 2 * Math.PI * 23;
  const progress = Math.max(0, Math.min(1, remainingMs / durationMs));
  return <svg className="timed-ring" viewBox="0 0 52 52" aria-hidden="true"><circle className="timed-ring-track" cx="26" cy="26" r="23" /><circle className="timed-ring-progress" cx="26" cy="26" r="23" strokeDasharray={`${circumference * progress} ${circumference}`} /></svg>;
};


const createInitialState = (authenticated = false): GameState => ({ rocks: [], rockEffects: [], damageCount: 0, comboTotal: 0, bossHullLight: 0, combo: createDoubleKillCombo(), asteroids: [], bonusTargets: [], bonusHits: 0, bonusResult: "", chainBlocks: 0, chainResult: "", rewardNotice: "", boss: null, encounter: "normal", shots: [], enemyShots: [], player: { x: .5, y: shipStartHeight[readShipStart()] }, thrust: 0, effects: [], powerUps: [], powerUpTypes: [], pickupNotice: null, score: 0, shardBase: shardBalance(localStorage.getItem(SHARD_BALANCE_KEY)), shards: 0, hearts: 3, maxHearts: 3, projectileGuard: 0, shieldCharges: 0, shieldMs: 0, purchasedShieldMs: 0, shieldActive: true, overdriveMs: 0, overdriveTotalMs: POWER_UP_DURATION_MS, rapidFireMs: 0, rapidFireTotalMs: POWER_UP_DURATION_MS, empMs: 0, pendingStartPower: null, weaponLevel: 1, weaponSource: "standard", weaponCap: 1, paidWeaponLevel: 1, paidWeaponMs: 0, pickupWeaponLevel: 1, pickupWeaponMs: 0, unlockedWeapons: [1], weaponTimers: [0, 0, 0, 0, 0, 0], destroyed: 0, sector: 1, section: 1, phase: "SECTOR_INTRO", status: authenticated || sessionStorage.getItem(ADMIN_MODE_KEY) === "1" ? "loading" : "playing" });

const readRecord = (key: string) => Number(window.localStorage.getItem(key) || 0);
const saveRecords = (state: GameState) => {
  try {
    window.localStorage.setItem(BEST_SCORE_KEY, String(Math.max(readRecord(BEST_SCORE_KEY), state.score)));
    window.localStorage.setItem(HIGHEST_SECTOR_KEY, String(Math.max(readRecord(HIGHEST_SECTOR_KEY), state.sector)));
    window.localStorage.setItem(TOTAL_DESTROYED_KEY, String(readRecord(TOTAL_DESTROYED_KEY) + state.destroyed));
  } catch { reportStorageFailure(); }
  // Shards are credited incrementally; records must never credit them again.
};

const createFormationSlots = (section: number, sector: number, width: number, height: number, hudBottom: number, playerDiameter: number, count?: number, offset = 0) => {
  const slots = formationSlotsForCount(formationLayout(section, width, height, sector), count ?? 6);
  const radii = slots.map((_, index) => chooseCryptoid(sector, index + offset).radius);
  const visualRadii = radii.map(radius => combatVarietyEnabled && radius === 25 ? radius * 1.5 : radius);
  return formationBelowHud(arrangeFormationBySize(slots, radii), visualRadii, width, hudBottom, playerDiameter);
};

const alignedSpritePosition = (x: number, y: number, sprite: number, renderedSize: number) => {
  const offset = spriteVisualOffset(sprite, renderedSize, true);
  return { left: x - offset.x, top: y - offset.y };
};
const spawnAsteroid = (id: number, width: number, visibleTop: number, formationIndex: number, sector: number, slots: ReturnType<typeof formationLayout>, offset = 0, rulesVersion = 2): Asteroid => {
  const profile = chooseCryptoid(sector, formationIndex + offset);
  const size: AsteroidSize = profile.radius === 25 ? "small" : profile.radius === 36 ? "medium" : "large";
  const target = slots[formationIndex];
  const flightVariation = rulesVersion === 2 ? Math.floor(offset / 6) : 0;
  const entrySide = target.entrySide * (flightVariation % 2 ? -1 : 1);
  const choreography = combatVarietyEnabled ? combatEntryStage(sector, flightVariation) : sector;
  const entryPattern = entryPatternForSector(choreography + flightVariation * 3);
  const startX = entryStartX(entryPattern, formationIndex, width, profile.radius, entrySide, choreography, target.x);
  const entryStartY = visibleTop + profile.radius + ENTRY_HUD_GAP_PX;
  return { id, x: startX, y: entryStartY, size, ...profile, ...enemyAppearance(sector, formationIndex + offset), entryDuration: combatVarietyEnabled ? Math.round((combatTiming(sector).entryMs + (profile.shipClass === "heavy" ? 600 : 0)) * 1.1) : Math.max(4_100, Math.round(profile.entryDuration * .85)), health: profile.health, maxHealth: profile.health, cloaked: false, rotation: 0, rotationSpeed: 0, entryElapsed: 0, entryStartX: startX, entryStartY, entryTargetX: target.x, entryTargetY: target.y, entrySide, entryPattern, entryStage: choreography, entryIndex: formationIndex, formationSlot: target.index, formationSlotCount: slots.length, formationElapsed: 0, formationDuration: combatVarietyEnabled ? 180 : FORMATION_SETTLE_MS, attackPattern: null, attackDelay: 0, attackLane: 0, attackElapsed: 0, returnElapsed: 0, firedThisAttack: false, collidedThisAttack: false };
};

const spawnBossEscort = (id: number, width: number, index: number, level: number, slots: ReturnType<typeof bossEscortSlots>, wave: number): Asteroid => {
  const rosterIndex = bossEscortRosterIndex(index, wave);
  const slot = slots[index];
  const enemy = spawnAsteroid(id, width, slot.y - 8, index, level, slots, rosterIndex - index);
  const startX = slot.entrySide === 1 ? 22 : width - 22;
  return { ...enemy, escort: true, size: "small", radius: 18, x: startX, y: slot.y - 8,
    entryStartX: startX, entryStartY: slot.y - 8, entryStage: 500, entryDuration: 1_850, formationDuration: 300 };
};

const attackTime = (asteroid: Asteroid) => asteroid.attackPattern === null ? 0 : attackDuration(asteroid.attackPattern) * asteroid.attackPace;

const moveAsteroid = (asteroid: Asteroid, delta: number, width: number, height: number): Asteroid => {
  const rotation = asteroid.rotation + asteroid.rotationSpeed * delta;
  const radius = asteroid.radius;
  const keepInField = (x: number) => Math.max(radius, Math.min(width - radius, x));
  const diveEndX = asteroid.entryTargetX + (width / 2 - asteroid.entryTargetX) * 0.45;
  const diveEndY = height - 75 + radius;
  if (asteroid.entryElapsed >= asteroid.entryDuration && asteroid.formationElapsed < asteroid.formationDuration) {
    const elapsed = asteroid.formationElapsed + delta;
    return { ...asteroid, x: keepInField(asteroid.entryTargetX), y: asteroid.entryTargetY, formationElapsed: Math.min(asteroid.formationDuration, elapsed), rotation };
  }
  if (asteroid.entryElapsed >= asteroid.entryDuration) {
    if (asteroid.attackPattern === null) {
      const elapsed = asteroid.formationElapsed + delta;
      // Resting Testnet ships sway with the existing slow rhythm, independent
      // of the arrival identifier (which older checkpoints may omit or retain).
      const drift = combatVarietyEnabled && !asteroid.escort
        ? Math.sin(Math.max(0, elapsed - asteroid.formationDuration) * .0009) * Math.min(12, width * .025) : 0;
      return { ...asteroid, formationElapsed: elapsed, x: keepInField(asteroid.entryTargetX + drift), y: asteroid.entryTargetY, rotation };
    }
    if (asteroid.attackDelay > 0) return { ...asteroid, attackDelay: Math.max(0, asteroid.attackDelay - delta), rotation };
    const duration = attackTime(asteroid);
    if (asteroid.attackElapsed < duration) {
      const elapsed = Math.min(duration, asteroid.attackElapsed + delta);
      const point = attackPosition({ pattern: asteroid.attackPattern, progress: elapsed / duration, startX: asteroid.entryTargetX, startY: asteroid.entryTargetY, width, height, radius, side: asteroid.entrySide, lane: asteroid.attackLane });
      return { ...asteroid, ...point, attackElapsed: elapsed, rotation };
    }
    const elapsed = Math.min(RETURN_DURATION_MS, asteroid.returnElapsed + delta);
    const progress = elapsed / RETURN_DURATION_MS;
    if (elapsed === RETURN_DURATION_MS) {
      return { ...asteroid, x: keepInField(asteroid.entryTargetX), y: asteroid.entryTargetY, formationElapsed: 0, attackPattern: null, attackDelay: 0, attackLane: 0, attackElapsed: 0, returnElapsed: 0, firedThisAttack: false, fireProgress: undefined, collidedThisAttack: false, rotation };
    }
    const returnX = diveEndX + (asteroid.entryTargetX - diveEndX) * progress - asteroid.entrySide * Math.min(width * 0.09, 85) * Math.sin(Math.PI * progress);
    const returnY = diveEndY + (asteroid.entryTargetY - diveEndY) * progress;
    return { ...asteroid, x: keepInField(returnX), y: returnY, returnElapsed: elapsed, rotation };
  }
  const entryDelta = Math.min(delta, asteroid.entryDuration - asteroid.entryElapsed);
  const elapsed = Math.min(asteroid.entryDuration, asteroid.entryElapsed + delta);
  const progress = elapsed / asteroid.entryDuration;
  const point = entryPosition({ pattern: asteroid.entryPattern, progress, startX: asteroid.entryStartX, startY: asteroid.entryStartY, targetX: asteroid.entryTargetX, targetY: asteroid.entryTargetY, width, height, radius, side: asteroid.entrySide, index: asteroid.entryIndex, stage: asteroid.entryStage });
  return {
    ...asteroid,
    ...point,
    entryElapsed: elapsed,
    formationElapsed: Math.min(asteroid.formationDuration, delta - entryDelta),
    rotation,
  };
};

const cryptoidMotionClass = (asteroid: Asteroid) => {
  if (asteroid.returnElapsed > 0) return " cryptoid-return";
  if (asteroid.entryElapsed < asteroid.entryDuration) return " cryptoid-launch";
  if (asteroid.attackPattern !== null && asteroid.attackDelay <= 0) return " cryptoid-boost";
  return "";
};

const scatteredPieces = (effect: Effect, count: number, sprite: number) => {
  const columns = count === 16 || count === 8 ? 4 : 2;
  const rows = count / columns;
  let seed = Math.imul(effect.id, 0x9e3779b1) >>> 0;
  const random = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  return Array.from({ length: count }, (_, index) => {
    const x = index % columns;
    const y = Math.floor(index / columns);
    const left = x * 100 / columns;
    const top = y * 100 / rows;
    const right = (x + 1) * 100 / columns;
    const bottom = (y + 1) * 100 / rows;
    const jag = Math.min(7, 18 / columns);
    const shape = `polygon(${left + random() * jag}% ${top}%, ${right - random() * jag}% ${top}%, ${right}% ${top + random() * jag}%, ${right}% ${bottom - random() * jag}%, ${right - random() * jag}% ${bottom}%, ${left + random() * jag}% ${bottom}%, ${left}% ${bottom - random() * jag}%, ${left}% ${top + random() * jag}%)`;
    const hullWidth = effect.bossShipWidth ?? effect.debrisSize ?? 58;
    const hullHeight = effect.kind === "boss-explosion" ? effect.bossHeight ?? 100 : hullWidth;
    const flight = fragmentFlight(((x + .5) / columns - .5) * hullWidth, ((y + .5) / rows - .5) * hullHeight, effect.impactX ?? 0, effect.impactY ?? 0, hullWidth, random(), effect.velocityX, effect.velocityY);
    const pieceStyle = {
      clipPath: shape,
      transformOrigin: `${(x + .5) * 100 / columns}% ${(y + .5) * 100 / rows}%`,
      "--fragment-x": `${flight.x.toFixed(1)}px`,
      "--fragment-y": `${flight.y.toFixed(1)}px`,
      "--fragment-spin": `${flight.spin.toFixed(1)}deg`,
      "--fragment-delay": `${Math.floor(random() * 45)}ms`,
    } as CSSProperties;
    return <em key={index} className="scattered-debris-piece" style={pieceStyle}>
      {effect.kind === "boss-explosion" ? <b className="boss-fragment-hull" /> : effect.debrisColor ? <PaintedShip className="scattered-debris-sprite" sprite={sprite} color={effect.debrisColor} stage={effect.shipStage} /> : <b style={spriteStyle(sprite)} />}
    </em>;
  });
};

const shipDebris = (effect: Effect) => {
  if (effect.turretBonus) return <b className="turret-score-popup">+{effect.turretBonus}</b>;
  const sprite = effect.sprite;
  const style = {
    "--debris-size": `${effect.kind === "boss-explosion" ? effect.bossShipWidth ?? effect.debrisSize ?? 240 : effect.debrisSize ?? 58}px`,
    "--debris-height": `${effect.bossHeight ?? 100}px`,
    "--debris-rotation": `${(effect.target === "player" ? 0 : 180) + (effect.debrisRotation ?? 0)}deg`,
  } as CSSProperties;
  if (effect.kind === "boss-explosion") return <div className="ship-debris scattered-debris boss-debris-field" style={style} aria-hidden="true">{scatteredPieces(effect, effect.bossFragments ?? 16, 0)}</div>;
  if (sprite === undefined) return null;
  const count = effect.collision || effect.kind === "player-crash" || effect.shipClass === "heavy" || (effect.debrisSize ?? 0) >= 86 ? 8 : 4;
  return <div className={`ship-debris scattered-debris${effect.shipClass ? ` ship-debris-${effect.shipClass}` : ""}`} style={style} aria-hidden="true">
    {scatteredPieces(effect, count, sprite)}
  </div>;
};

const fallingBoss = (effect: Effect) => <div className="boss-falling-hull" style={{ left: effect.x, top: effect.y, width: effect.bossShipWidth, height: effect.bossHeight, "--boss-fall-distance": `${effect.fallDistance ?? 200}px`, "--boss-fall-quarter": `${(effect.fallDistance ?? 200) * .25}px`, "--boss-fall-half": `${(effect.fallDistance ?? 200) * .5}px`, "--boss-fall-three-quarters": `${(effect.fallDistance ?? 200) * .75}px`, "--boss-fall-duration": `${BOSS_FALL_DURATION_MS}ms` } as CSSProperties} aria-hidden="true">
  <img src={effect.bossImage} alt="" draggable={false} />
  {effect.bossModel && <BossWeaponsView boss={effect.bossModel} frozen/>}
  <div className="boss-fall-bursts">{effect.fireSites?.map(([x, y], index) => <i key={index} style={{ left: `${x}%`, top: `${y}%`, animationDelay: `${index * .3}s` }} />)}</div>
  <div className="boss-shedding">{effect.fireSites?.map(([x, y], index) => <i key={index} style={{ left: `${x}%`, top: `${y}%`, backgroundImage: `url('${effect.bossImage}')`, backgroundPosition: `${x}% ${y}%`, "--shed-x": `${(index % 2 ? 1 : -1) * (18 + index * 5)}px`, "--shed-spin": `${(index % 2 ? -1 : 1) * (70 + index * 19)}deg`, animationDelay: `${.35 + index * .43}s` } as CSSProperties} />)}</div>
</div>;

// Effects keep their object identity until they expire. Keep the fragments and
// their animations mounted instead of rebuilding the entire debris tree on every paint.
const OriginalImpactEffectView = memo(({ effect }: { effect: Effect }) => effect.kind === "boss-fall" ? fallingBoss(effect) : <FinishedEffect tag="div" className={`impact-effect ${effect.kind}`} style={{ left: effect.x, top: effect.y, ...(["explosion", "shatter", "player-explosion"].includes(effect.kind) ? { width: explosionDiameter(effect.debrisSize ?? 58), height: explosionDiameter(effect.debrisSize ?? 58), marginLeft: -explosionDiameter(effect.debrisSize ?? 58) / 2, marginTop: -explosionDiameter(effect.debrisSize ?? 58) / 2 } : {}), ...(effect.kind === "boss-explosion" ? { "--boss-explosion-size": `${effect.debrisSize ?? 240}px`, "--boss-image": `url('${effect.bossImage}')`, "--boss-final-delay": `${effect.finalDelayMs ?? 1_450}ms` } : {}) } as CSSProperties} data-bounded-impact={effect.boundedBossImpact ? "true" : undefined} aria-hidden="true">{effect.kind !== "boss-explosion" && <span />}{shipDebris(effect)}</FinishedEffect>);

const ImpactEffectView = memo(({effect}:{effect:Effect}) => combatVarietyEnabled && (effect.kind === "explosion" || effect.kind === "shatter") && effect.sprite !== undefined && effect.debrisColor
  ? <CanvasImpact effect={effect} debris={shipDebris(effect)} original={<OriginalImpactEffectView effect={effect}/>} />
  : <OriginalImpactEffectView effect={effect}/>);

const GamePage = ({ ownerDiagnostics = false, authenticated = false }: { ownerDiagnostics?: boolean; authenticated?: boolean }) => {
  const { t, lives, locale } = useLocale();
  useEffect(applySavedDisplaySettings, []);
  const navigate = useNavigate();
  const fieldRef = useRef<HTMLDivElement>(null);
  const fieldSizeRef = useRef({ width: 800, height: 600 });
  const hudRef = useRef<HTMLElement>(null);
  const visibleTopRef = useRef(96);
  const playerDiameterRef = useRef(94);
  const playerShipRef = useRef<HTMLDivElement>(null);
  const [playerDisplayDiameter, setPlayerDisplayDiameter] = useState(94);
  const stateRef = useRef<GameState>(null!);
  if (!stateRef.current) stateRef.current = createInitialState(authenticated);
  const projectilesRef = useRef<ReturnType<typeof createProjectilePresentation> | null>(null);
  const wakeGameLoopRef = useRef<(() => void) | null>(null);
  const mountProjectiles = useCallback((node: HTMLDivElement | null) => {
    projectilesRef.current?.dispose();
    projectilesRef.current = node ? createProjectilePresentation(node) : null;
    projectilesRef.current?.present(stateRef.current);
  }, []);
  const guestCreditedShardsRef = useRef(0);
  const nextIdRef = useRef(1);
  const formationIndexRef = useRef(0);
  const formationStartedRef = useRef(false);
  const flightRef = useRef(0);
  const rulesVersionRef = useRef<1 | 2>(2);
  const combatSequenceRef = useRef(0);
  const combatCheckpointAtRef = useRef(0);
  const formationOffsetRef = useRef(0);
  const bonusIndexRef = useRef(0);
  const sectionSlotsRef = useRef<ReturnType<typeof formationLayout> | null>(null);
  const bossEscortSlotsRef = useRef<ReturnType<typeof bossEscortSlots> | null>(null);
  const bossEscortWaveRef = useRef(0);
  const bossEscortSpawnedRef = useRef(0);
  const bossEscortTimerRef = useRef(0);
  const lastFrameRef = useRef(0);
  const lastPaintRef = useRef(0);
  const slowFramesRef = useRef(0);
  const lastMeasuredFrameRef = useRef(0);
  const lastSavedAtRef = useRef(0);
  const diagnosticsRef = useRef<ReturnType<typeof createGameSessionDiagnostics> | null>(null);
  const bossBoundaryRef = useRef<ReturnType<typeof createBossBoundaryDiagnostics> | null>(null);
  const reloadDiagnosticsRef = useRef<ReturnType<typeof createReloadGameMonitor> | null>(null);
  const performanceProbeRef = useRef<ReturnType<typeof createPerformanceProbe> | null>(null);
  const sceneRenderStarted = performanceProbeRef.current?.sceneRenderBegin();
  const lastSessionSceneRef = useRef('');
  useLayoutEffect(() => { performanceProbeRef.current?.sceneCommitted(sceneRenderStarted); });
  const backgroundHiddenAtRef = useRef(0);
  const spawnTimerRef = useRef(0);
  const sectionElapsedRef = useRef(0);
  const clearTimerRef = useRef(0);
  const attackCooldownRef = useRef(0);
  const elapsedRef = useRef(0);
  const varietyRef = useInitialRef(createCombatVariety);
  const waveCompleteRef = useRef(false);
  const attackNumberRef = useRef(0);
  const dropsCreatedRef = useRef(0);
  const impactCooldownRef = useRef(0);
  const fireTimerRef = useRef(0);
  const keysRef = useInitialRef(() => new Set<string>());
  const pointerRef = useRef<number | null>(null);
  const touchOriginRef = useRef<{ x: number; y: number; player: PlayerPosition } | null>(null);
  const inputRef = useRef<ReturnType<typeof bindGameInput> | null>(null);
  const interruptionRef = useRef<(reason: GameInterruption, error?: unknown) => void>(() => {});
  const clearControls = useCallback(() => {
    inputRef.current?.reset();
    pointerRef.current = null;
    touchOriginRef.current = null;
    keysRef.current.clear();
  }, []);
  const lastPlayerRef = useRef<PlayerPosition | null>(null);
  const playerMotionRef = useInitialRef(idleShipMotion);
  const playerMuzzleRef = useRef(0);
  const bossMuzzleRef = useRef(0);
  const [rewardCards,setRewardCards]=useState<CardReward[]>([]);
  const firstRewardCard = rewardCards[0];
  const rewardCardsRef=useRef<CardReward[]>([]);
  const cardOwnerRef=useRef('guest');
  const bossLifeRemainingRef=useRef(0);
  const pendingBossCardRef=useRef<CardReward|null>(null);
  const [extraLifeVisible,setExtraLifeVisible]=useState(false);
  const [game, setGame] = useState<GameState>(() => createInitialState(authenticated));
  const [story, setStory] = useState<StoryScene | null>(() => game.status === 'playing' && storyBriefingsEnabled() ? 'campaign' : null);
  const [storyReturning, setStoryReturning] = useState(false);
  const storyRef = useRef(story);
  const queueStory = useCallback((scene: StoryScene) => {
    if (!storyBriefingsEnabled()) return false;
    storyRef.current = scene;
    clearControls();
    setStory(scene);
    return true;
  }, [clearControls]);
  useEffect(() => { wakeGameLoopRef.current?.(); }, [game.status, story]);
  const [bossSummary, setBossSummary] = useState<BossSummary | null>(null);
  const [departingSummary, setDepartingSummary] = useState<BossSummary | null>(null);
  const bossSummaryRef = useRef<{ summary: BossSummary; accepted: boolean; restored: boolean } | null>(null);
  const [bossSummaryPrepared, setBossSummaryPrepared] = useState(false);
  const [bossSummaryFailure, setBossSummaryFailure] = useState("");
  const [localExitAvailable, setLocalExitAvailable] = useState(false);
  const [bossSummarySaving, setBossSummarySaving] = useState(false);
  const [bossSummaryFailed, setBossSummaryFailed] = useState(false);
  const [bossSummaryContinuing, setBossSummaryContinuing] = useState(false);
  const [bossSummaryContinueFailed, setBossSummaryContinueFailed] = useState(false);
  const bossPreparationRef = useRef(0);
  useEffect(() => () => { bossPreparationRef.current++; }, []);
  useLayoutEffect(() => {
    if (!ownerDiagnostics || !performanceProbeRef.current) return;
    const state = game;
    const signature = `${state.sector}:${state.encounter}:${state.phase}:${state.status}`;
    if (lastSessionSceneRef.current === signature) return;
    lastSessionSceneRef.current = signature;
    sessionDiagnostic('boundary', { operation: 'scene-committed', sector: state.sector, phase: state.phase,
      encounter: state.encounter, status: state.status });
  });
  useLayoutEffect(() => {
    bossBoundaryRef.current?.sceneCommitted(game.boss, game.sector);
  }, [game]);
  const [technicalPause, setTechnicalPause] = useState<false | GameInterruption>(false);
  const weaponSpentRef = useRef<SpentWeaponNotice | null>(null);
  const [weaponSpent, setWeaponSpent] = useState<SpentWeaponNotice | null>(null);
  const confirmedReloadRef = useRef<{ level: number; remainingMs: number } | null>(null);
  const [confirmedReload, setConfirmedReload] = useState<number | null>(null);
  const markWeaponSpentShown = useCallback(() => {
    if (weaponSpentRef.current) weaponSpentRef.current.shown = true;
  }, []);
  const showRewardCards=useCallback((cards:CardReward[])=>{
    cards=cards.filter(card=>!hasSeenCard(cardOwnerRef.current,card.key)&&!rewardCardsRef.current.some(queued=>queued.key===card.key));
    if(!cards.length)return;
    rewardCardsRef.current=[...rewardCardsRef.current,...cards];
    setRewardCards([...rewardCardsRef.current]);
    stateRef.current.status='paused'; clearControls();
    setGame({...stateRef.current});
  }, [clearControls, ownerDiagnostics]);
  const continueRewardCard=()=>{
    rewardCardsRef.current=rewardCardsRef.current.slice(1);setRewardCards([...rewardCardsRef.current]);
    clearControls();
    if(!rewardCardsRef.current.length){
      if (!bossSummaryRef.current || bossSummaryRef.current.accepted) { stateRef.current.status='playing';lastFrameRef.current=performance.now(); }
      setGame({...stateRef.current});
    }
  };
  useEffect(()=>{
    if(game.status==='playing')return keepScreenAwake(navigator,document);
  },[game.status]);
  useEffect(()=>{
    if(!firstRewardCard)return;
    rememberCard(cardOwnerRef.current,firstRewardCard.key);
    void syncCardReveals(cardOwnerRef.current).catch(()=>{/* Local receipt is retried on the next account start. */});
  },[firstRewardCard]);
  const [startError, setStartError] = useState("");
  const [homePrompt, setHomePrompt] = useState(false);
  const [shipSelection, setShipSelection] = useState(selectedShip);
  const shipSelectionRef = useRef(shipSelection);
  shipSelectionRef.current = shipSelection;
  const [resumeOffer, setResumeOffer] = useState<AccountSave | null>(null);
  const [confirmNewRun, setConfirmNewRun] = useState(false);
  const [saveNotice, setSaveNotice] = useState("");
  const [saveRetrying, setSaveRetrying] = useState(false);
  const [pauseLeaving, setPauseLeaving] = useState(false);
  const pauseLeaveRef = useRef(false);
  const homePromptWasPlayingRef = useRef(false);
  const [accountRun, setAccountRun] = useState(false);
  const [careerBase, setCareerBase] = useState<number | null>(null);
  const [recoveryError, setRecoveryError] = useState(false);
  const saveChoiceRef = useRef<"new" | "resume" | null>(null);
  const startKeyRef = useInitialRef(() => crypto.randomUUID());
  const saveQueueRef = useRef<ReturnType<typeof createSaveQueue> | null>(null);
  const saveQueueReadyRef = useRef(false);
  const [shipStage, setShipStage] = useState<ShipStage>(1);
  const shipVisualOffset = useShipVisualOffset(shipSelection.skin.sprite, shipStage, shipSelection.color.id);
  const shipStageRef = useRef<ShipStage>(1);
  const recordsSavedRef = useRef(false);
  const scoreRunRef = useRef<string | null>(null);
  const rewardProgressRef = useRef<RewardProgress>(emptyRewardProgress());
  const pendingRewardsRef = useRef<Promise<unknown>>(Promise.resolve());
  const adminRunRef = useRef(false);
  const persistGuestShards = () => {
    const earned = stateRef.current.shards;
    const delta = uncreditedGuestShards(earned, guestCreditedShardsRef.current);
    if (!delta || authenticated || adminRunRef.current || scoreRunRef.current || stateRef.current.status === 'loading') return;
    try {
      if (localStorage.getItem('cryptoid_pi_session')) return;
      const total = shardBalance(localStorage.getItem(SHARD_BALANCE_KEY)) + delta;
      localStorage.setItem(SHARD_BALANCE_KEY, String(total));
      guestCreditedShardsRef.current = earned;
      stateRef.current.shardBase = missionShardBase(total, earned);
    } catch { reportStorageFailure(); setSaveNotice('Save failed. Please retry.'); }
  };
  const pendingScoreRef = useRef<Promise<unknown> | null>(null);
  const bestThisDeviceRef = useInitialRef(() => Number(readPreference(BEST_SCORE_KEY) || 0));
  const checkpointAtRef = useRef(0);
  const checkpointScoreRef = useRef(0);
  const [scoreSync, setScoreSync] = useState<"idle" | "saving" | "saved" | "failed">("idle");
  const [musicEnabled] = useState(() => readPreference(MUSIC_STORAGE_KEY) !== "off");
  const [musicVolume, setMusicVolume] = useState(readMusicVolume);
  const [effectsVolume, setEffectsVolume] = useState(readEffectsVolume);
  useEffect(() => { resetAudioVolumeDefaults(); }, []);
  const musicRef = useRef<MusicPlayer | null>(null);
  const resumedAudioReturnRef = useRef(audioReturnCount());
  const renewPausedMusicRef = useRef<(() => void) | null>(null);
  const fadeMusicAfterStoryRef = useRef(false);
  const regularMusicPositionRef = useRef(0);
  const prepareStoryAudio = useCallback((source: string) => {
    const track = musicRef.current;
    if (!track || ownerAudioDisabled()) return null;
    try {
      if (track.currentSource === "/audio/battle-orbit.mp3") regularMusicPositionRef.current = track.audio.currentTime || 0;
      track.pause();
      const sameRecording = track.currentSource === source;
      track.setVolume(0);
      track.setSource(source);
      track.audio.loop = false;
      if (sameRecording && track.audio.currentTime > 0) track.audio.currentTime = 0;
      return track;
    } catch { return null; }
  }, []);
  const hasBonusMusic = shipSaveNetwork === "testnet" && game.encounter === "bonus";
  const bonusMusicEnding = hasBonusMusic && game.phase === "SECTOR_CLEAR"
    && (game.status === "playing" || game.status === "paused");
  const hasCompletionMusic = shipSaveNetwork === "testnet" && bossSummary !== null;
  const completionMusicVisible = hasCompletionMusic && !rewardCards.length && !homePrompt;
  const completionMusicVisibleRef = useRef(completionMusicVisible);
  completionMusicVisibleRef.current = completionMusicVisible;
  const soundRef = useRef<GameAudio | null>(null);
  const ownerAudioAuditRef = useRef<ReturnType<typeof createOwnerAudioAudit>>(null);
  useLayoutEffect(() => {
    const audit = createOwnerAudioAudit(ownerDiagnostics && shipSaveNetwork === 'testnet', () => window, {
      build: __CRYPTOID_BUILD__,
      read: () => ({ effectsState: 'none', musicState: 'none', musicTrack: 'none', musicPaused: true,
        effectsVolume: readEffectsVolume(), musicVolume: readMusicVolume(),
        ...soundRef.current?.audioAuditSnapshot, ...musicRef.current?.audioAuditSnapshot, ...cardAudioAuditSnapshot(),
        width: fieldSizeRef.current.width, height: fieldSizeRef.current.height, shipStage: shipStageRef.current,
        playerShots: stateRef.current.shots.length, enemyShots: stateRef.current.enemyShots.length, enemies: stateRef.current.asteroids.length,
        gestureActive: navigator.userActivation?.isActive, gestureSeen: navigator.userActivation?.hasBeenActive }),
    });
    ownerAudioAuditRef.current = audit;
    if (audit?.mode === 'off') {
      // Retire audio primed on the previous route before the first playing RAF.
      for (const audio of [takePrimedGameAudio(), soundRef.current]) {
        try { audio?.close(); } catch { noteAudioEvent('effects-close-failed'); }
      }
      for (const music of [takeHandoffGameMusic(), musicRef.current]) {
        try { music?.close(); } catch { noteAudioEvent('music-close-failed'); }
      }
      try { closeCardAudioForAudit(); } catch { noteAudioEvent('card-close-failed'); }
    }
    return () => { audit?.dispose(); if (ownerAudioAuditRef.current === audit) ownerAudioAuditRef.current = null; };
  }, [ownerDiagnostics]);
  const bossConfig = game.boss?.config;
  useEffect(()=>{if(bossConfig)void preloadBossWeapons(bossConfig).catch(()=>{});},[bossConfig]);
  const bossVictoryPendingRef = useRef(false);
  const bossVictoryFinishedRef = useRef(false);
  const bossDestroyPlayedRef = useRef(false);
  const audioCleanupRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const gameOverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startRequestRef = useRef(false);
  const [weaponMenuOpen, setWeaponMenuOpen] = useState(false);
  const [weaponShopPaymentBusy, setWeaponShopPaymentBusy] = useState(false);
  const [weaponStock, setWeaponStock] = useState<Record<string, number>>();
  const { inventory: powerInventory, attempt: powerAttempt, appliedId: powerActivationId,
    openRun: openMissionPowerRun, refresh: refreshMissionPowers, claim: claimMissionPower, applyClaim: applyMissionPowerClaim } = useMissionPowers();
  const usePowerRef = useRef<(power: MissionPower) => void>(() => {});
  const onUsePower = useCallback((power: MissionPower) => usePowerRef.current(power), []);
  const stockRef = useRef<Record<string, number>>({});
  const inventoryRequestRef = useRef<{ runId: string; promise: Promise<boolean> } | null>(null);
  const [autoReload, setAutoReload] = useState<AutoReloadPreferences>({});
  const autoReloadRef = useRef(autoReload); autoReloadRef.current = autoReload;
  const reloadPendingRef = useRef(false);
  const reloadRequestRef = useRef<(level: number) => boolean>(() => false);
  const automaticStartRunRef = useRef<string | null>(null);
  const manualWeaponChoiceRef = useRef(0);
  const weaponMountedRef = useRef(true);
  useEffect(() => { weaponMountedRef.current = true; return () => { weaponMountedRef.current = false; }; }, []);
  useEffect(() => {
    setAutoReload(parseAutoReload(readPreference(autoReloadKey(shipSaveNetwork, cardOwnerRef.current))));
  }, [accountRun]);
  const changeAutoReload = (level: number, enabled: boolean) => {
    automaticStartRunRef.current = null;
    const next = { ...autoReloadRef.current, [level]: enabled };
    autoReloadRef.current = next; setAutoReload(next);
    try { localStorage.setItem(autoReloadKey(shipSaveNetwork, cardOwnerRef.current), JSON.stringify(next)); } catch { /* Session choice remains usable. */ }
  };
  const receiveWeaponInventory = useCallback((stock: Record<string, number>, rearmAuto: boolean) => {
    if (rearmAuto && hangarCatalog.some(offer => offer.kind === 'weapon' && autoReloadRef.current[offer.level] === true
      && (stock[offer.id] || 0) > (stockRef.current[offer.id] || 0))) automaticStartRunRef.current = null;
    stockRef.current = stock; setWeaponStock(stock);
  }, []);
  const refreshWeaponInventory = useCallback((force = false): Promise<boolean> => {
    const runId = scoreRunRef.current;
    if (!runId || adminRunRef.current) return Promise.resolve(false);
    const inFlight = inventoryRequestRef.current;
    if (!force && inFlight?.runId === runId) return inFlight.promise;
    const stockAtRequest = stockRef.current;
    const choiceAtRequest = manualWeaponChoiceRef.current;
    const promise = axiosClient.get<{
      ownedWeapons: string[];
      weaponStock?: Record<string, number>;
      testnetCatalogAccess?: boolean;
    }>('/hangar/inventory', { timeout: 8000 }).then(({ data }) => {
      if (!weaponMountedRef.current || scoreRunRef.current !== runId || inventoryRequestRef.current?.promise !== promise) return false;
      if (!Array.isArray(data.ownedWeapons)) throw new Error('Invalid inventory');
      // A charge confirmation may already have supplied newer stock.
      if (stockRef.current === stockAtRequest) {
        receiveWeaponInventory(data.weaponStock ?? {}, manualWeaponChoiceRef.current === choiceAtRequest);
      }
      return data.testnetCatalogAccess === true;
    }).finally(() => {
      if (inventoryRequestRef.current?.promise === promise) inventoryRequestRef.current = null;
    });
    inventoryRequestRef.current = { runId, promise };
    return promise;
  }, [receiveWeaponInventory]);
  const [weaponBusy, setWeaponBusy] = useState(false);
  const weaponBusyRef = useRef(false);
  const activationRef = useRef<{ level: number; id: string } | null>(null);
  const [weaponError, setWeaponError] = useState('');
  const [weaponCountdown, setWeaponCountdown] = useState<number | null>(null);
  const [weaponCountdownStep, setWeaponCountdownStep] = useState(1000);
  useEffect(() => {
    const state = stateRef.current, runId = scoreRunRef.current;
    if (!accountRun || adminRunRef.current || !runId || state.status !== 'playing' || automaticStartRunRef.current === runId) return;
    automaticStartRunRef.current = runId;
    if (state.weaponSource !== 'standard' || activationRef.current || weaponBusyRef.current) return;
    const allowed = hangarCatalog.flatMap(offer => offer.kind === 'weapon'
      && (shipSaveNetwork === 'testnet' ? isTestnetWeaponPurchaseEnabled(offer, ownerDiagnostics) : shipSaveNetwork === 'mainnet') ? [offer.level] : []);
    const level = automaticStartWeapon(state.weaponTimers, autoReloadRef.current, stockRef.current, allowed);
    if (level !== undefined) reloadRequestRef.current(level);
  }, [accountRun, game.status, autoReload, weaponStock, ownerDiagnostics]);
  useEffect(() => {
    if (weaponCountdown === null) return;
    const timer = window.setInterval(() => {
      if (bossSummaryRef.current && !bossSummaryRef.current.accepted) { setWeaponCountdown(null); return; }
      if (document.visibilityState === 'hidden') { setWeaponCountdownStep(1000); setWeaponCountdown(3); return; }
      // Another long iOS switch invalidated the tap that began this countdown.
      // Leave the paused mission in place until the next visible Resume.
      if (audioReturnCount() !== resumedAudioReturnRef.current) { setWeaponCountdown(null); return; }
      if (weaponCountdown > 1) setWeaponCountdown(weaponCountdown - 1);
      else { clearControls(); lastFrameRef.current = 0; setWeaponCountdown(null); stateRef.current.status = 'playing'; setGame({ ...stateRef.current }); }
    }, weaponCountdownStep);
    return () => window.clearInterval(timer);
  }, [weaponCountdown, weaponCountdownStep, clearControls]);

  const combatRefs = { nextId: nextIdRef, formationIndex: formationIndexRef, formationOffset: formationOffsetRef, flight: flightRef, bonusIndex: bonusIndexRef, bossEscortWave: bossEscortWaveRef, bossEscortSpawned: bossEscortSpawnedRef, bossEscortTimer: bossEscortTimerRef, spawnTimer: spawnTimerRef, sectionElapsed: sectionElapsedRef, clearTimer: clearTimerRef, attackCooldown: attackCooldownRef, elapsed: elapsedRef, attackNumber: attackNumberRef, dropsCreated: dropsCreatedRef, impactCooldown: impactCooldownRef, fireTimer: fireTimerRef };
  const saveCombat = async () => {
    if (bossSummaryRef.current && !bossSummaryRef.current.accepted) return; // Preserve the confirmed boss checkpoint during this stop.
    if (activationRef.current) return; // An uncertain activation must not be overwritten with stale local timers.
    const state = stateRef.current, runId = scoreRunRef.current, queue = saveQueueRef.current;
    // The boss reward already saves the extra life and the next bonus phase.
    if(state.encounter==='boss-clear'&&state.bossHeartCollected)return;
    if (!runId || !queue || adminRunRef.current || !["playing", "paused"].includes(state.status) || state.hearts < 1 || (state.phase === "SECTOR_CLEAR" && state.encounter !== "boss-clear")) return;
    if (state.status !== "playing") state.combo.pendingAt = null;
    // Keep optional combat metadata inside the existing extensible combo object.
    // The established Testnet proxy preserves this field without a backend migration.
    if (combatVarietyEnabled) state.combo.variety = { ...varietyRef.current, rocks: state.rocks };
    const combat: CombatCheckpoint = JSON.parse(JSON.stringify({
      version: 1, clock: performance.now(), sequence: ++combatSequenceRef.current, stage: state.sector, encounter: state.encounter,
      width: fieldRef.current?.clientWidth || 800, height: fieldRef.current?.clientHeight || 600,
      state: Object.fromEntries(COMBAT_STATE_KEYS.map(k => [k, state[k]])),
      refs: Object.fromEntries(COMBAT_REF_KEYS.map(k => [k, combatRefs[k].current])),
      formationStarted: formationStartedRef.current, slots: sectionSlotsRef.current, escortSlots: bossEscortSlotsRef.current,
    }, (_key, value) => typeof value === "number" && !Number.isFinite(value) ? -1e9 : value));
    if (!readCombatCheckpoint(combat)) throw new Error("Invalid local combat checkpoint");
    await queue.enqueue({ path: "/progress/checkpoint", body: { runId, combat, save: snapshotOf(state), powerActivationId: powerActivationId.current } });
    lastSavedAtRef.current = Date.now();
    setSaveNotice(queue.durable ? "Game saved." : "Game saved. Offline backup unavailable.");
  };
  const saveCombatRef = useRef(saveCombat);
  saveCombatRef.current = saveCombat;
  useEffect(() => {
    interruptionRef.current = (reason, error) => {
      performanceProbeRef.current?.lifecycle(reason, error);
      if (ownerDiagnostics) recordReloadEvent(reason, error);
      const state = stateRef.current;
      clearControls();
      lastFrameRef.current = 0;
      if (state.status === 'playing') {
        state.status = 'paused';
        setTechnicalPause(reason);
        setWeaponCountdown(null);
        setWeaponMenuOpen(false);
      } else if (state.status === 'destroying') state.status = 'game-over';
      try { soundRef.current?.setPaused(true); musicRef.current?.pause(); } catch { /* Audio cannot prevent the safe pause. */ }
      recordGameDiagnostic({ reason, errorName: error instanceof Error ? error.name : '',
        sector: state.sector, phase: state.phase, encounter: state.encounter, status: state.status,
        block: sectorInChapter(state.sector), enemies: state.asteroids?.length ?? 0,
        projectiles: (state.shots?.length ?? 0) + (state.enemyShots?.length ?? 0), effects: state.effects?.length ?? 0,
        lastSavedAt: lastSavedAtRef.current,
        frameMs: Math.round(lastMeasuredFrameRef.current),
        width: fieldSizeRef.current.width, height: fieldSizeRef.current.height, browser: navigator.userAgent });
      setGame({ ...state });
      void saveCombatRef.current().catch(() => setSaveNotice('Save not confirmed. Pending data will be retried.'));
    };
  }, [clearControls, ownerDiagnostics]);
  const diagnosticContext = useCallback(() => {
    const state = stateRef.current;
    const base = { reason: 'performance' as const, errorName: '', sector: state.sector, block: sectorInChapter(state.sector),
      phase: state.phase, encounter: state.encounter, status: state.status, width: fieldSizeRef.current.width,
      height: fieldSizeRef.current.height, browser: navigator.userAgent, enemies: state.asteroids.length,
      projectiles: state.shots.length + state.enemyShots.length, effects: state.effects.length, lastSavedAt: lastSavedAtRef.current };
    if (!ownerDiagnostics) return base;
    const boss = state.boss;
    const turrets = boss?.turrets ?? [];
    const pacing = cssFramePacingStats();
    return { ...base, frameMs: Math.round(lastMeasuredFrameRef.current),
      ...__CRYPTOID_BUILD__, targetHz: pacing.targetHz, cssPacingMode: pacing.mode,
      cssPacedActive: pacing.active, cssPacingFallbacks: pacing.fallbacks,
      bossId: boss?.config.id, bossHealth: boss?.health, bossMaxHealth: boss?.maxHealth,
      liveTurrets: boss ? turrets.filter(gun => gun.health > 0).length : undefined,
      totalTurrets: boss ? turrets.length : undefined,
      reactorOpen: boss ? turrets.length > 0 && turrets.every(gun => gun.health <= 0) : undefined,
      bossElapsedMs: boss?.elapsed, coreElapsedMs: boss?.core?.elapsed, bossVolley: boss?.volley, coreVolley: boss?.core?.volley,
      bossEscortWave: boss ? bossEscortWaveRef.current : undefined,
      bossEscortSpawned: boss ? bossEscortSpawnedRef.current : undefined,
      bossEscortTimerMs: boss ? bossEscortTimerRef.current : undefined,
      attackCooldownMs: attackCooldownRef.current, spawnTimerMs: spawnTimerRef.current,
      clearTimerMs: clearTimerRef.current, elapsedMs: elapsedRef.current };
  }, [ownerDiagnostics]);
  const ownerResourceContext = useCallback(() => {
    const base = diagnosticContext();
    if (!ownerDiagnostics) return base;
    const browser = browserProbeRuntime();
    const painted = paintedShipResourceStats();
    const canvas = canvasEffectResources();
    const audio = soundRef.current?.diagnosticResourceStats;
    const music = musicRef.current?.audioAuditSnapshot;
    let canvasNodes: number | undefined, imageNodes: number | undefined;
    try {
      canvasNodes = document.getElementsByTagName('canvas').length;
      imageNodes = document.images.length;
    } catch { /* Optional browser counters only. */ }
    const estimatedResourceBytes = (painted.estimatedBytes ?? 0) + (canvas.cacheBytes ?? 0) + (canvas.surfaceBytes ?? 0) + (audio?.audioBufferBytes ?? 0);
    return { ...base,
      jsHeapBytes: browser.heapBytes, domNodes: browser.domNodes, runningAnimations: browser.animations, canvasNodes, imageNodes,
      paintedEntries: painted.painted, paintedBytes: painted.estimatedBytes, paintedSources: painted.sources, paintedPending: painted.pending,
      paintedRetained: painted.retained, paintedRetainCount: painted.retainCount,
      paintedSourceRetained: painted.sourceRetained, paintedSourceRetainCount: painted.sourceRetainCount,
      canvasRegisteredEffects: canvas.registeredEffects, canvasSourceImages: canvas.sourceImages, canvasTextureEntries: canvas.textureEntries,
      canvasCacheBytes: canvas.cacheBytes, canvasSurfaceBytes: canvas.surfaceBytes, canvasRetainedHullUsers: canvas.retainedHullUsers,
      canvasFailureCount: canvas.failures.length,
      audioState: audio?.audioState, audioVoices: audio?.audioVoices, audioWeaponVoices: audio?.audioWeaponVoices,
      audioClockMs: audio?.audioClockMs, audioClockStalls: audio?.audioClockStalls, audioRecoveries: audio?.audioRecoveries,
      audioBlockedSounds: audio?.audioBlockedSounds, audioReapedVoices: audio?.audioReapedVoices,
      audioBossVoices: audio?.audioBossVoices, audioEffectVoices: audio?.audioEffectVoices, audioSampleBuffers: audio?.audioSampleBuffers,
      audioRockBuffers: audio?.audioRockBuffers, audioBufferBytes: audio?.audioBufferBytes, estimatedResourceBytes,
      musicState: music?.musicState, musicClockMs: music?.musicClockMs, musicMediaMs: music?.musicMediaMs,
      musicPaused: music?.musicPaused, musicEnded: music?.musicEnded, musicTrack: music?.musicTrack,
      bossHeartCollected: stateRef.current.encounter === 'boss-clear' ? !!stateRef.current.bossHeartCollected : undefined };
  }, [diagnosticContext, ownerDiagnostics]);
  const recordOwnerResourceSnapshot = useCallback((kind: Parameters<typeof recordReloadSnapshot>[0]) => {
    if (ownerDiagnostics) recordReloadSnapshot(kind, ownerResourceContext());
  }, [ownerDiagnostics, ownerResourceContext]);
  useEffect(() => {
    const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    let longTasksSupported = false;
    const runtime = () => ({
      ...browserProbeRuntime(), ...paintedShipResourceStats(), ...renderWorkStats(), audioVoices: soundRef.current?.activeVoiceCount ?? 0,
      audioBufferBytes: soundRef.current?.diagnosticBufferBytes ?? 0,
      longTasksSupported,
      knownTimers: 1 + Number(gameOverTimerRef.current !== null),
      knownListeners: ownerDiagnostics ? 15 : 5,
    });
    const developer = developerProbeEnabled();
    const probe = developer ? createPerformanceProbe({
      backup: trace => (window as Window & { __cryptoidTraceSink?: (trace: unknown) => void }).__cryptoidTraceSink?.(trace),
      runtime }) : createOwnerDiagnosticProbe(ownerDiagnostics && shipSaveNetwork === 'testnet', () => window,
        { runtime, build: __CRYPTOID_BUILD__, fullContext: () => ({ ...diagnosticContext(),
          weaponLevel: stateRef.current.weaponLevel, weaponSource: stateRef.current.weaponSource,
          paidWeaponMs: stateRef.current.paidWeaponMs, pickupWeaponMs: stateRef.current.pickupWeaponMs }) });
    performanceProbeRef.current = probe;
    const stopBossObservation = probe ? observeBossResources((kind, details) => {
      const state = stateRef.current;
      probe.checkpoint(kind, { sector: state.sector, flight: flightRef.current, phase: state.phase, encounter: state.encounter, status: state.status, hearts: state.hearts, ...details });
    }) : undefined;
    const probeHost = window as Window & { __cryptoidDiagnostics?: { export: () => unknown } };
    const previousProbe = probeHost.__cryptoidDiagnostics;
    const probeApi = developer && probe ? { export: probe.export } : undefined;
    if (probeApi) probeHost.__cryptoidDiagnostics = probeApi;
    let observer: PerformanceObserver | undefined;
    if (developer && probe && typeof PerformanceObserver !== 'undefined' && PerformanceObserver.supportedEntryTypes?.includes('longtask')) {
      try { observer = new PerformanceObserver(list => { for (const entry of list.getEntries()) probe.longTask(entry.duration); }); observer.observe({ type: 'longtask', buffered: false }); longTasksSupported = true; }
      catch { observer?.disconnect(); } // Long Tasks is absent in WebKit.
    }
    const monitor = createGameSessionDiagnostics(undefined, recordGameDiagnostic, Date.now, navigation?.type);
    diagnosticsRef.current = monitor;
    if (ownerDiagnostics) installReloadDiagnostics();
    const reloadMonitor = ownerDiagnostics ? createReloadGameMonitor(diagnosticContext) : null;
    const resourceTrendMonitor = ownerDiagnostics ? createResourceTrendMonitor(ownerResourceContext) : null;
    const bossBoundary = ownerDiagnostics ? createBossBoundaryDiagnostics(recordOwnerResourceSnapshot) : null;
    bossBoundaryRef.current = bossBoundary;
    reloadDiagnosticsRef.current = reloadMonitor;
    const update = () => {
      if (document.hidden) probe?.suspend(performance.now());
      monitor.update(diagnosticContext(), stateRef.current.status === 'playing', document.hidden, true);
    };
    const hidden = () => { probe?.lifecycle('pagehide'); probe?.suspend(performance.now()); monitor.pagehide(); update(); };
    const shown = () => { probe?.lifecycle('pageshow'); monitor.pageshow(); update(); };
    const onError = (event: ErrorEvent) => {
      probe?.lifecycle('error', event.error);
      if (event.error && stateRef.current.status === 'playing') interruptionRef.current('javascript-error', event.error);
    };
    const onRejection = (event: PromiseRejectionEvent) => {
      probe?.lifecycle('rejection', event.reason);
      // A guest has no active Pi operation. Leave the browser event intact.
      if (shipSaveNetwork === 'testnet' && !authenticated && !ownerDiagnostics &&
          !adminRunRef.current && !scoreRunRef.current && isPiHostTimeout(event.reason)) return;
      if (stateRef.current.status === 'playing') interruptionRef.current('unhandled-rejection', event.reason);
    };
    update();
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);
    window.addEventListener('pagehide', hidden);
    window.addEventListener('pageshow', shown);
    document.addEventListener('visibilitychange', update);
    return () => {
      stopBossObservation?.(); observer?.disconnect(); probe?.finish(); performanceProbeRef.current = null;
      if (probeApi && probeHost.__cryptoidDiagnostics === probeApi) {
        if (previousProbe) probeHost.__cryptoidDiagnostics = previousProbe; else delete probeHost.__cryptoidDiagnostics;
      }
      resourceTrendMonitor?.finish();
      if (bossBoundaryRef.current === bossBoundary) bossBoundaryRef.current = null;
      reloadMonitor?.finish(); reloadDiagnosticsRef.current = null;
      monitor.finish(); diagnosticsRef.current = null;
      window.removeEventListener('error', onError); window.removeEventListener('unhandledrejection', onRejection);
      window.removeEventListener('pagehide', hidden); window.removeEventListener('pageshow', shown);
      document.removeEventListener('visibilitychange', update);
    };
  }, [authenticated, diagnosticContext, ownerDiagnostics, ownerResourceContext, recordOwnerResourceSnapshot]);
  const restoreCombat = (input: CombatCheckpoint) => {
    const saved = readCombatCheckpoint(input);
    if (!saved) throw new Error("Invalid saved combat checkpoint");
    const width = fieldRef.current?.clientWidth || 800, height = fieldRef.current?.clientHeight || 600;
    const sx = width / saved.width, sy = height / saved.height;
    if (combatVarietyEnabled) {
      varietyRef.current = readCombatVariety(saved.state.combo.variety) ?? createCombatVariety(saved.stage > 1 || saved.refs.elapsed > 0);
      varietyRef.current.rocks = [];
      stateRef.current.rocks = [];
      stateRef.current.rockEffects = [];
      waveCompleteRef.current = varietyRef.current.waveComplete;
    }
    const project = (item: Record<string, unknown>) => {
      for (const key of ["x", "entryStartX", "entryTargetX", "attackStartX", "returnStartX"]) if (typeof item[key] === "number") item[key] *= sx;
      for (const key of ["y", "startY", "entryStartY", "entryTargetY", "attackStartY", "returnStartY"]) if (typeof item[key] === "number") item[key] *= sy;
      if ("muzzleAt" in item) item.muzzleAt = 0;
      if ("hitUntil" in item) item.hitUntil = 0;
    };
    for (const list of [saved.state.asteroids, saved.state.bonusTargets, saved.state.shots, saved.state.enemyShots, saved.state.powerUps, saved.slots, saved.escortSlots]) list?.forEach(project);
    if (saved.state.boss) {
      project(saved.state.boss);
      saved.state.boss.lastDamageAt = Math.max(-1e9, saved.state.boss.lastDamageAt + performance.now() - saved.clock);
      const model = createSectorBoss(saved.stage, width, visibleTopRef.current, height);
      for (const key of ["radius", "width", "height"] as const) saved.state.boss[key] = model[key];
    }
    if (saved.encounter === "normal") {
      const plan = blockFlights(saved.stage, rulesVersionRef.current);
      saved.slots = createFormationSlots(saved.stage, saved.stage, width, height, visibleTopRef.current, playerDiameterRef.current, plan[saved.refs.flight], saved.refs.formationOffset);
      for (const enemy of saved.state.asteroids) {
        const slot = saved.slots.find(s => s.index === enemy.formationSlot);
        if (slot) {
          const shift = slot.y - enemy.entryTargetY;
          enemy.entryTargetX = slot.x; enemy.entryTargetY = slot.y;
          if (enemy.attackPattern === null && enemy.entryElapsed >= enemy.entryDuration) enemy.y += shift;
        }
        enemy.x = Math.max(enemy.radius, Math.min(width - enemy.radius, enemy.x));
      }
    }
    for (const key of COMBAT_STATE_KEYS) if (saved.state[key] !== undefined) Object.assign(stateRef.current, { [key]: saved.state[key] });
    // Older checkpoints do not record which already collected types appeared this level.
    // Avoid duplicate grants until the next level resets the history.
    if (saved.state.powerUpTypes === undefined) stateRef.current.powerUpTypes = saved.refs.dropsCreated > 0 ? ['shield', 'overdrive', 'weapon', 'rapid'] : [];
    stateRef.current.sector = saved.stage;
    stateRef.current.section = saved.stage;
    stateRef.current.encounter = saved.encounter;
    for (const key of COMBAT_REF_KEYS) combatRefs[key].current = saved.refs[key];
    formationStartedRef.current = saved.formationStarted;
    sectionSlotsRef.current = saved.slots;
    bossEscortSlotsRef.current = saved.escortSlots;
    lastPlayerRef.current = { ...stateRef.current.player };
    // A saved defeated boss has no live hull/effect timeline. Resume at its
    // pending heart, without replaying rewards or a sound-only destruction.
    if (saved.encounter === 'boss-clear') {
      clearTimerRef.current = BOSS_CLEAR_DURATION_MS;
      bossDestroyPlayedRef.current = true;
      bossVictoryPendingRef.current = false;
      bossVictoryFinishedRef.current = true;
    }
  };

  const activateLoadout = async () => {
    if (startRequestRef.current || stateRef.current.status !== "loading") return;
    startRequestRef.current = true;
    try {
      if (pendingScoreRef.current) { try { await pendingScoreRef.current; } catch { /* The durable outbox is recovered below. */ } pendingScoreRef.current = null; }
      const adminRequested = sessionStorage.getItem(ADMIN_MODE_KEY) === "1";
      const requestedSector = adminRequested ? Number(sessionStorage.getItem(ADMIN_START_SECTOR_KEY) || 1) : 1;
      const requestedStage = adminRequested ? Number(sessionStorage.getItem(ADMIN_SHIP_STAGE_KEY) || 1) : 1;
      const savedTest = adminRequested ? JSON.parse(sessionStorage.getItem(ADMIN_TEST_CONFIG_KEY) || "null") : null;
      let profile: AccountSave | null = null;
      if (!adminRequested) {
        if (!saveQueueReadyRef.current) {
          const me = await axiosClient.get<{ user: { uid: string } }>("/user/me");
          cardOwnerRef.current=me.data.user.uid;
          saveQueueRef.current ??= createSaveQueue(me.data.user.uid);
          try { await saveQueueRef.current.recover(); }
          catch {
            setRecoveryError(true); setStartError("Save not confirmed. Retry or use the last confirmed save.");
            startRequestRef.current = false; return;
          }
          saveQueueReadyRef.current = true;
        }
        profile = await loadAccountSave();
        const legacy = localInventory();
        const hasLegacy = legacy.balance > 0 || Object.keys(legacy.fleet).length > 1 || Object.keys(legacy.fleet["grey-scout"] || {}).some(c => c !== "grey");
        if (!saveChoiceRef.current && (profile.mission || profile.version === 0 && hasLegacy)) {
          setResumeOffer(profile); startRequestRef.current = false; return;
        }
        saveChoiceRef.current ??= "new";
      }
      const { data } = await retrySave(() => axiosClient.post<{ weaponLevel: number; unlockedWeaponLevels: number[]; ownedShipUpgrades: string[]; powerUp: "shield" | "overdrive" | "rapid" | "bomb" | "emp" | null; armorBonus: number; scoreRunId: string | null; startSector: number; shipStage?: ShipStage; startPhase?: "normal" | "boss" | "bonus"; adminPreview: boolean; rulesVersion?: 1 | 2; combat?: CombatCheckpoint | null; checkpoint?: Snapshot | null; profile?: AccountSave }>(savedTest ? "/admin/start" : "/hangar/start", savedTest || { rulesVersion: 2, sector: requestedSector, shipStage: requestedStage, ...(profile ? { action: saveChoiceRef.current, version: profile.version, startKey: startKeyRef.current } : {}) }));
      if (adminRequested && !data.adminPreview) throw new Error("Admin preview session expired");
      adminRunRef.current = data.adminPreview === true;
      scoreRunRef.current = data.scoreRunId;
      if (testnetMissionPowers && !adminRunRef.current) openMissionPowerRun(data.scoreRunId);
      rulesVersionRef.current = data.rulesVersion ?? 2;
      combatSequenceRef.current = 0;
      stateRef.current.shardBase = adminRunRef.current ? 0 : missionShardBase(data.profile?.balance ?? profile?.balance ?? 0, data.checkpoint?.shards ?? 0);
      setAccountRun(!adminRunRef.current && Boolean(data.scoreRunId));
      const reloadPreferences = parseAutoReload(readPreference(autoReloadKey(shipSaveNetwork, cardOwnerRef.current)));
      autoReloadRef.current = reloadPreferences; setAutoReload(reloadPreferences);
      if (!adminRunRef.current && data.scoreRunId) {
        const inventory = refreshWeaponInventory().catch(() => false);
        if (Object.values(reloadPreferences).some(Boolean)) await inventory;
      }
      rewardProgressRef.current = emptyRewardProgress();
      if (!adminRunRef.current && data.scoreRunId) {
        // The previous run and any durable saves have settled before this start.
        // Keep the baseline outside GameState, snapshots and submitted scores.
        const startingState = stateRef.current, startKey = startKeyRef.current;
        const stillCurrent = () => weaponMountedRef.current && stateRef.current === startingState &&
          startKeyRef.current === startKey && scoreRunRef.current === data.scoreRunId;
        const readBase = () => readCareerBase(shipSaveNetwork, () =>
          axiosClient.get<unknown>("/leaderboard/me", { timeout: 3500 }));
        const baseline = readBase();
        try {
          const rewards = await axiosClient.get<{ progress: RewardProgress }>("/rewards/me");
          rewardProgressRef.current = rewards.data.progress;
        } catch (error) { console.warn("Could not load account rewards", error); }
        const banked = await baseline;
        if (!stillCurrent()) return;
        setCareerBase(banked);
        if (banked === null) {
          void readBase().then(value => {
            if (value !== null && stillCurrent()) setCareerBase(value);
          });
        }
      }
      if (adminRunRef.current || data.checkpoint) {
        stateRef.current.sector = data.startSector;
        stateRef.current.section = data.startSector;
        stateRef.current.chainBlocks = (data.startSector - 1) % 10;
        if (data.startPhase === "bonus") {
          stateRef.current.encounter = "bonus";
          stateRef.current.chainBlocks = BLOCKS_PER_CHAIN;
          stateRef.current.boss = null;
        } else if (data.startSector % 10 === 0 && data.startSector <= 500) {
          stateRef.current.encounter = "boss-intro";
          stateRef.current.boss = createSectorBoss(data.startSector, fieldRef.current?.clientWidth || 390, visibleTopRef.current, fieldRef.current?.clientHeight || 700);
        }
      }
      const selected = !adminRunRef.current && data.profile ? accountSelection(data.profile) : shipSelection;
      if(!adminRunRef.current&&data.profile){
        // Never replay the existing hangar. Only a pristine account's first free starter
        // is an acquisition; versioned/used/imported accounts retain silent baselining.
        const starterCards = firstMissionStarterCards(profile);
        const baseline = availableShipCards(playerSkins,data.profile.fleet,data.profile.usedShipSkins||[],data.ownedShipUpgrades||[],ownerDiagnostics && shipSaveNetwork === 'testnet')
          .filter(card=>!starterCards.some(starter=>starter.key===card.key));
        mergeCardReveals(cardOwnerRef.current,[...(profile?.cardReveals||[]),...(data.profile.cardReveals||[]),...baseline.map(card=>card.key)]);
        void syncCardReveals(cardOwnerRef.current).catch(()=>{});
        rewardCardsRef.current=[];setRewardCards([]);
        showRewardCards(starterCards);
      }

      setShipSelection(selected);
      shipSelectionRef.current = selected;
      shipStageRef.current = adminRunRef.current ? data.shipStage ?? 1 : selectedShipStage(selected.skin.sprite, data.ownedShipUpgrades, data.shipStage ?? data.profile?.shipStage);
      setShipStage(shipStageRef.current);
      stateRef.current.projectileGuard = projectileGuardForStage(shipStageRef.current);
      stateRef.current.maxHearts = maxMissionHearts(data.armorBonus);
      stateRef.current.hearts = stateRef.current.maxHearts;
      checkpointAtRef.current = 0;
      checkpointScoreRef.current = 0;
      stateRef.current.weaponLevel = 1;
      stateRef.current.weaponSource = "standard";
      stateRef.current.paidWeaponLevel = 1;
      stateRef.current.paidWeaponMs = 0;
      stateRef.current.unlockedWeapons = Array.isArray(data.unlockedWeaponLevels) ? [...new Set([1, ...data.unlockedWeaponLevels.filter(level => Number.isInteger(level) && level >= 1 && level <= 5)])].sort((a, b) => a - b) : [1];
      stateRef.current.weaponTimers = [0, 0, 0, 0, 0, 0];
      if (adminRunRef.current) for (const level of stateRef.current.unlockedWeapons) if (level > 1) stateRef.current.weaponTimers[level] = -1;
      if (adminRunRef.current && data.weaponLevel > 1) {
        stateRef.current.weaponLevel = data.weaponLevel;
        stateRef.current.paidWeaponLevel = data.weaponLevel;
        stateRef.current.weaponSource = "paid";
        stateRef.current.paidWeaponMs = PURCHASED_WEAPON_DURATION_MS;
        stateRef.current.weaponTimers[data.weaponLevel] = PURCHASED_WEAPON_DURATION_MS;
      }
      stateRef.current.weaponCap = Math.max(...stateRef.current.unlockedWeapons);
      if (data.powerUp) stateRef.current.pendingStartPower = data.powerUp;
      if (!adminRunRef.current && data.checkpoint) {
        Object.assign(stateRef.current, data.checkpoint);
        stateRef.current.damageCount = data.checkpoint.damageCount;
        stateRef.current.comboTotal = data.checkpoint.comboTotal;
        if (data.checkpoint.comboTotal !== undefined) stateRef.current.combo.total = data.checkpoint.comboTotal;
        stateRef.current.hearts = Math.min(stateRef.current.maxHearts, data.checkpoint.hearts);
        stateRef.current.weaponTimers = data.checkpoint.weaponTimers.map((timer, level) => stateRef.current.unlockedWeapons.includes(level) ? timer : 0);
        syncSelectedWeapon(stateRef.current);
        if (data.combat) {
          restoreCombat(data.combat);
          stateRef.current.projectileGuard = Math.min(stateRef.current.projectileGuard, projectileGuardForStage(shipStageRef.current));
        }
        else varietyRef.current = createCombatVariety(true);
        // Legacy section-only saves cannot prove unused mission protection.
        // New snapshots carry the remaining pool, including an explicit zero.
        if (!data.combat && data.checkpoint.projectileGuard === undefined
          && (data.startSector > 1 || data.checkpoint.destroyed > 0 || data.checkpoint.hearts < stateRef.current.maxHearts || (data.checkpoint.damageCount ?? 0) > 0)) stateRef.current.projectileGuard = 0;
        stateRef.current.projectileGuard = Math.min(stateRef.current.projectileGuard, projectileGuardForStage(shipStageRef.current));
        setSaveNotice(data.combat ? "Combat restored." : "Last completed section loaded.");
      }
      if (data.profile?.mission?.bossIntermission) {
        const legacyStop = { runId: scoreRunRef.current, stage: data.profile.mission.bossIntermission.stage,
          confirm: true, summaryPlacement: 'level-end' };
        await retrySave(() => axiosClient.post('/progress/boss-summary/continue', legacyStop));
      }
      if (!adminRunRef.current && saveChoiceRef.current === 'new' && data.startSector === 1 && !data.checkpoint) {
        queueStory('campaign');
      } else if (adminRunRef.current) {
        const encounter = stateRef.current.encounter;
        const preview = encounter === 'boss-intro' ? bossStoryAtSector(data.startSector)
          : encounter === 'normal' ? levelStoryAtSector(data.startSector) : undefined;
        if (preview) queueStory(preview);
      }
    } catch (error) {
      console.error("Could not load paid loadout", error);
      if (sessionStorage.getItem(ADMIN_MODE_KEY) === "1") {
        const status = axios.isAxiosError(error) ? error.response?.status : undefined;
        setStartError(status === 401 ? "Pi session expired. Sign in again."
          : status === 403 ? "This Pi account has no admin access."
            : "Could not load the test. Retry or sign in again.");
        startRequestRef.current = false;
        return;
      }
      const status = axios.isAxiosError(error) ? error.response?.status : undefined;
      if (status === 409) { saveChoiceRef.current = null; startKeyRef.current = crypto.randomUUID(); }
      setStartError(status === 409 ? "Save changed. Reload and choose again." : "Save unavailable. Retry or sign in again. Local data is unchanged.");
      startRequestRef.current = false;
      return;
    }
    stateRef.current.status = rewardCardsRef.current.length || bossSummaryRef.current ? "paused" : "playing";
    setGame({ ...stateRef.current });
  };
  const initialActivateLoadoutRef = useRef(activateLoadout);
  useEffect(() => { if (stateRef.current.status === "loading") void initialActivateLoadoutRef.current(); }, []);

  useEffect(() => {
    const field = fieldRef.current;
    const hud = hudRef.current;
    if (!field || !hud) return;
    const measureVisibleTop = () => {
      const fieldBounds = field.getBoundingClientRect();
      fieldSizeRef.current = { width: field.clientWidth || 800, height: field.clientHeight || 600 };
      visibleTopRef.current = Math.max(0, hud.getBoundingClientRect().bottom - fieldBounds.top);
      field.style.setProperty("--hud-bottom", `${visibleTopRef.current}px`);
      const playerWidth = playerShipRef.current?.clientWidth;
      if (playerWidth) setPlayerDisplayDiameter(playerWidth);
      playerDiameterRef.current = playerWidth || 94;
      const currentSlots = sectionSlotsRef.current;
      if (currentSlots?.length && stateRef.current.encounter === "normal") {
        const radii = currentSlots.map((_, index) => { const radius = chooseCryptoid(stateRef.current.sector, index + formationOffsetRef.current).radius; return combatVarietyEnabled && radius === 25 ? radius * 1.5 : radius; });
        const adjusted = formationBelowHud(currentSlots, radii, field.clientWidth, visibleTopRef.current, playerDiameterRef.current);
        if (adjusted !== currentSlots) {
          sectionSlotsRef.current = adjusted;
          for (const enemy of stateRef.current.asteroids) {
            const slot = adjusted.find(item => item.index === enemy.formationSlot);
            if (!slot) continue;
            const shift = slot.y - enemy.entryTargetY;
            enemy.entryTargetY = slot.y;
            if (enemy.attackPattern === null && enemy.entryElapsed >= enemy.entryDuration) enemy.y += shift;
          }
        }
      }
    };
    measureVisibleTop();
    const observer = new ResizeObserver(measureVisibleTop);
    observer.observe(field);
    observer.observe(hud);
    return () => { observer.disconnect(); gameHaptics.stop(); };
  }, []);


  useEffect(() => {
    const field = fieldRef.current;
    if (!field) return;
    let lastTap: { time: number; x: number; y: number } | null = null;
    const isPlayfieldTouch = (event: TouchEvent) => stateRef.current.status === "playing" && event.touches.length <= 1 &&
      !(event.target instanceof Element && event.target.closest("button, a, input, select, textarea, [role='button'], .game-hud, .game-overlay, .touch-controls"));
    const isSecondTap = (touch: Touch, now: number) => lastTap !== null && now - lastTap.time < 360 &&
      Math.hypot(touch.clientX - lastTap.x, touch.clientY - lastTap.y) < 44;
    const preventSecondTouchStart = (event: TouchEvent) => {
      if (isPlayfieldTouch(event) && event.touches[0] && isSecondTap(event.touches[0], performance.now())) event.preventDefault();
    };
    const preventDoubleTap = (event: TouchEvent) => {
      if (!isPlayfieldTouch(event) || event.changedTouches.length !== 1) { lastTap = null; return; }
      const touch = event.changedTouches[0];
      const now = performance.now();
      if (isSecondTap(touch, now)) event.preventDefault();
      lastTap = { time: now, x: touch.clientX, y: touch.clientY };
    };
    field.addEventListener("touchstart", preventSecondTouchStart, { capture: true, passive: false });
    field.addEventListener("touchend", preventDoubleTap, { capture: true, passive: false });
    return () => {
      field.removeEventListener("touchstart", preventSecondTouchStart, true);
      field.removeEventListener("touchend", preventDoubleTap, true);
    };
  }, []);

  const submitScore = (state: GameState) => {
    const runId = scoreRunRef.current;
    if (!runId) return;
    scoreRunRef.current = null;
    setScoreSync("saving");
    const body = { runId, score: state.score, finished: state.hearts <= 0 || state.sector === 500 && state.encounter === "bonus" && state.phase === "SECTOR_CLEAR", save: snapshotOf(state), powerActivationId: powerActivationId.current };
    pendingScoreRef.current = (saveQueueRef.current ? saveQueueRef.current.enqueue({ path: "/leaderboard/score", body }) : retrySave(() => axiosClient.post("/leaderboard/score", body)))
      .then(() => { if (stateRef.current === state) setScoreSync("saved"); })
      .catch(() => { if (stateRef.current === state) setScoreSync("failed"); });
  };

  useEffect(() => {
    if (!musicEnabled || ownerAudioDisabled()) return;
    void fetch("/audio/boss-victory-v2.mp3").catch(() => {});
    let track = takeHandoffGameMusic() ?? new MusicPlayer("/audio/battle-orbit.mp3", readMusicVolume());
    musicRef.current = track;
    if (storyRef.current) track.pause();
    const finishVictoryMusic = () => {
      if (stateRef.current.encounter !== "boss-clear" || track.currentSource !== "/audio/boss-victory-v2.mp3") return;
      bossVictoryFinishedRef.current = true;
      track.setSource("/audio/battle-orbit.mp3", regularMusicPositionRef.current);
      track.audio.loop = true;
      track.setVolume(readMusicVolume());
      if (stateRef.current.status === "playing") void track.play();
    };
    track.audio.addEventListener("ended", finishVictoryMusic);
    // Keep the new player in every listener and in the unmount cleanup.
    // Neither an active briefing nor a completion screen belongs to Resume.
    renewPausedMusicRef.current = () => {
      if (storyRef.current || track.currentSource === COMPLETION_MUSIC_SOURCE || track.currentSource.startsWith("/story/")) return;
      const next = track.freshPausedPlayer();
      if (!next) return;
      const previous = track;
      previous.audio.removeEventListener("ended", finishVictoryMusic);
      track = musicRef.current = next;
      track.audio.addEventListener("ended", finishVictoryMusic);
      previous.close();
    };
    const resume = () => {
      if (document.visibilityState === "hidden" || (backgroundHiddenAtRef.current && Date.now() - backgroundHiddenAtRef.current > 1_000)) return;
      if (storyRef.current) return;
      const status = stateRef.current.status;
      const canResume = track.currentSource === COMPLETION_MUSIC_SOURCE
        ? completionMusicVisibleRef.current && status === "paused" && !track.audio.ended
        : ["playing", "game-over", "victory"].includes(status);
      if (!canResume) return;
      void track.play();
    };
    const pauseCompletionMusic = () => {
      if (track.currentSource === COMPLETION_MUSIC_SOURCE) track.pause();
    };
    const onVisibilityChange = () => {
      if (document.hidden) pauseCompletionMusic();
      else resume();
    };
    document.addEventListener("pointerdown", resume, true);
    document.addEventListener("pointerup", resume, true);
    document.addEventListener("touchend", resume, true);
    document.addEventListener("keydown", resume, true);
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pagehide", pauseCompletionMusic);
    window.addEventListener("pageshow", resume);
    window.addEventListener("focus", resume);
    resume();
    return () => {
      document.removeEventListener("pointerdown", resume, true);
      document.removeEventListener("pointerup", resume, true);
      document.removeEventListener("touchend", resume, true);
      document.removeEventListener("keydown", resume, true);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pagehide", pauseCompletionMusic);
      window.removeEventListener("pageshow", resume);
      window.removeEventListener("focus", resume);
      track.audio.removeEventListener("ended", finishVictoryMusic);
      renewPausedMusicRef.current = null;
      track.close();
      if (musicRef.current === track) musicRef.current = null;
    };
  }, [musicEnabled]);
  useEffect(() => {
    const track = musicRef.current;
    if (!track) return;
    if (story && !storyReturning) {
      const gameSource = track.currentSource;
      if (gameSource.startsWith("/story/")) return;
      if (!track.playing) { track.pause(); return; }
      track.setVolume(0, storyFadeMs.gameOut / 6000);
      const pauseAfterFade = window.setTimeout(() => {
        if (track.currentSource === gameSource) track.pause();
      }, storyFadeMs.gameOut);
      return () => window.clearTimeout(pauseAfterFade);
    }
    const normalSource = "/audio/battle-orbit.mp3";
    const waitingForExplosion = game.encounter === "boss-clear" && bossVictoryPendingRef.current;
    if (bonusMusicEnding && !hasCompletionMusic
      && (bossSummaryRef.current?.accepted || track.currentSource !== BONUS_MUSIC_SOURCE)) {
      if (!bossSummaryRef.current?.accepted || track.currentSource !== COMPLETION_MUSIC_SOURCE) track.pause();
      return;
    }
    const desiredSource = game.status === "game-over" ? "/audio/last-signal.mp3"
      : game.status === "victory" ? "/audio/beyond-the-last-star.mp3"
      : hasCompletionMusic ? COMPLETION_MUSIC_SOURCE
      : hasBonusMusic ? BONUS_MUSIC_SOURCE
      : game.encounter === "boss-clear"
      ? waitingForExplosion ? "/audio/dreadnought-duel.mp3" : bossVictoryFinishedRef.current ? normalSource : "/audio/boss-victory-v2.mp3"
      : game.encounter === "boss-intro" || game.encounter === "boss-fight"
        ? "/audio/dreadnought-duel.mp3"
        : normalSource;
    track.audio.loop = !hasCompletionMusic && game.status === "playing"
      && (game.encounter !== "boss-clear" || waitingForExplosion || bossVictoryFinishedRef.current);
    if (track.currentSource !== desiredSource) {
      if (track.currentSource === normalSource) regularMusicPositionRef.current = track.audio.currentTime || 0;
      track.setSource(desiredSource, desiredSource === normalSource ? regularMusicPositionRef.current : 0);
    }
    const playCompletion = completionMusicVisible && !document.hidden && !track.audio.ended;
    if (playCompletion || game.status === "playing" || game.status === "game-over" || game.status === "victory") {
      if (fadeMusicAfterStoryRef.current) {
        fadeMusicAfterStoryRef.current = false;
        track.setVolume(0);
        void track.play();
        track.setVolume(readMusicVolume(), storyFadeMs.gameIn / 4500);
      } else void track.play();
    } else if (game.status !== "loading") track.pause();
  }, [game.status, game.encounter, musicEnabled, hasBonusMusic, bonusMusicEnding, hasCompletionMusic, completionMusicVisible, story, storyReturning]);
  useEffect(() => {
    if (storyRef.current) return;
    const fadeBonus = bonusMusicEnding && !hasCompletionMusic;
    const fadeBossMusic = game.encounter === "boss-clear" && bossVictoryPendingRef.current;
    const volume = game.status === "playing" && game.encounter === "boss-clear"
      ? Math.min(100, musicVolume * BOSS_VICTORY_VOLUME_BOOST)
      : fadeBonus ? 0 : musicVolume;
    musicRef.current?.setVolume(fadeBossMusic ? 0 : volume,
      fadeBossMusic ? BOSS_VICTORY_START_MS / 6000 : fadeBonus ? .12 : undefined);
  }, [musicVolume, game.encounter, game.status, bonusMusicEnding, hasCompletionMusic]);
  const startBossVictory = () => {
    performanceProbeRef.current?.lifecycle('boss-victory-start');
    if (ownerDiagnostics) recordReloadEvent('boss-victory-start');
    bossVictoryPendingRef.current = false;
    const track = musicRef.current;
    if (!track) return;
    track.setVolume(0);
    track.audio.loop = false;
    track.setSource("/audio/boss-victory-v2.mp3");
    void track.play();
    track.setVolume(Math.min(100, readMusicVolume() * BOSS_VICTORY_VOLUME_BOOST), .12);
  };
  const saveReward = (award: (progress: RewardProgress) => { progress: RewardProgress; notice: string }, event: { kind: "block" | "boss" | "chain" | "bonus"; level: number; stage: number; hits?: number; summaryPlacement?: 'level-end' }) => {
    if (adminRunRef.current) return "";
    const result = award(rewardProgressRef.current);
    rewardProgressRef.current = result.progress;
    const runId = scoreRunRef.current;
    if (runId) {
      setSaveNotice("Saving game…");
      if (stateRef.current.comboTotal !== undefined) stateRef.current.comboTotal = stateRef.current.combo.total;
      const body = { runId, ...event, save: snapshotOf(stateRef.current), powerActivationId: powerActivationId.current };
      pendingRewardsRef.current = (saveQueueRef.current ? saveQueueRef.current.enqueue({ path: "/rewards/event", body }) : retrySave(() => axiosClient.post("/rewards/event", body)))
        .then(() => { lastSavedAtRef.current = Date.now(); setSaveNotice(saveQueueRef.current?.durable === false ? "Game saved. Offline backup unavailable." : "Game saved."); })
        .catch(() => setSaveNotice("Save not confirmed. Retry or use the last confirmed save."));
    }
    return result.notice;
  };
  const destroyBoss = (state: GameState, time: number) => {
    performanceProbeRef.current?.lifecycle('boss-defeat-start');
    if (ownerDiagnostics) recordReloadEvent('boss-defeat-start');
    const boss = state.boss;
    if (!boss) return;
    state.bossHeartCollected = false;
    state.bossHeartShards = 0;
    const finalDelayMs = BOSS_FALL_DURATION_MS;
    const { width: fieldWidth, height: fieldHeight } = fieldSizeRef.current;
    const finalY = bossFallTargetY(boss, fieldHeight);
    // Warm the one wreck image during descent, without mounting its fragment layers.
    const wreck = new Image();
    wreck.decoding = 'async';
    wreck.src = boss.config.wreckImage;
    const presentation = bossExplosionBudget(boss.width, boss.height, bossExplosionSize(boss.config, boss.width), fieldWidth, fieldHeight,
      window.devicePixelRatio || 1, document.documentElement.dataset.motion === 'reduced' || window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    const fireSites = Array.from({ length: presentation.fireSites }, (_, index) => boss.config.fireSites[Math.floor(index * boss.config.fireSites.length / presentation.fireSites)]);
    state.effects.push({ id: nextIdRef.current++, x: boss.x, y: boss.y, kind: "boss-fall", startedAt: time, bossShipWidth: boss.width, bossHeight: boss.height, bossImage: boss.config.image, bossModel:{...boss,turrets:boss.turrets.map(g=>({...g,firedBarrels:[...g.firedBarrels]}))}, fallDistance: finalY - boss.y, fireSites });
    state.effects.push({ id: nextIdRef.current++, x: boss.x, y: finalY, kind: "boss-explosion", startedAt: time, debrisSize: presentation.diameter, bossFragments: presentation.fragments, boundedBossImpact: presentation.bounded, bossShipWidth: boss.width, bossHeight: boss.height, bossImage: boss.config.wreckImage, finalDelayMs, fieldWidth, fieldHeight, shipClass: "heavy" });
    soundRef.current?.play("explosion");
    gameHaptics.explosion();
    gameHaptics.boss([25, 420, 30, 420, 35, 420, 40, 420, 45, 420, 50]);
    bossDestroyPlayedRef.current = false;
    bossVictoryPendingRef.current = true;
    bossVictoryFinishedRef.current = false;
    clearTimerRef.current = 0;
    state.score += bossPoints(state.sector);
    creditComboDefeat(state, bossShardReward(state.sector), elapsedRef.current);
    state.encounter = "boss-clear";
    state.phase = "SECTOR_CLEAR";
    // Escorts leave with the boss, but must not simply vanish.
    for (const enemy of state.asteroids) state.effects.push({ id: nextIdRef.current++, x: enemy.x, y: enemy.y, kind: 'explosion', startedAt: time, sprite: enemy.sprite, debrisSize: enemy.radius * 2, debrisColor: enemy.color });
    state.asteroids = [];
    state.enemyShots = [];
    state.shots = [];
    if (!combatVarietyEnabled) state.powerUps = [];
    state.boss = null;
    performanceProbeRef.current?.lifecycle('boss-defeat-complete');
    if (ownerDiagnostics) {
      recordReloadEvent('boss-defeat-complete');
      recordOwnerResourceSnapshot('resource-boss-clear');
    }
    void saveCombat().catch(() => setSaveNotice("Save not confirmed. Pending data will be retried."));
  };
  const destroyBossRef = useRef(destroyBoss);
  destroyBossRef.current = destroyBoss;
  const changeEffectsVolume = (value: number) => {
    savePreference(EFFECTS_VOLUME_KEY, String(value));
    setEffectsVolume(value);
    soundRef.current?.setEffectsVolume(value);
  };
  const changeMusicVolume = (value: typeof musicVolume) => {
    savePreference(MUSIC_VOLUME_KEY, String(value));
    setMusicVolume(value);
  };

  useEffect(() => {
    if (audioCleanupRef.current !== null) window.clearTimeout(audioCleanupRef.current);
    return () => {
      // StrictMode immediately remounts in development; preserve the primed audio across that cycle.
      audioCleanupRef.current = window.setTimeout(() => {
        soundRef.current?.close();
      }, 0);
    };
  }, []);
  useEffect(() => {
    soundRef.current?.setSector(game.sector);
    if (game.status !== "playing") { stateRef.current.combo.pendingAt = null; gameHaptics.stop(); }
    const letVoicesFinish = game.status === "paused" && Boolean(bossSummary || firstRewardCard?.boss);
    soundRef.current?.setPaused(game.status === "loading" || game.status === "paused" || game.status === "game-over" || game.status === "victory",
      { letVoicesFinish });
  }, [game.sector, game.status, bossSummary, firstRewardCard]);

  const startEffects = useCallback((restartPausedGraph = false, replacePausedGraph = false) => {
    if (!soundRef.current) {
      const audio = takePrimedGameAudio() ?? new GameAudio();
      audio.setEffectsVolume(readEffectsVolume());
      audio.setSector(stateRef.current.sector);
      audio.setPaused(stateRef.current.status !== "playing");
      soundRef.current = audio;
    }
    // Retry inside each gesture: Safari can interrupt Web Audio after fullscreen.
    return soundRef.current.start(restartPausedGraph, replacePausedGraph);
  }, []);
  const startEffectsRef = useRef(startEffects);
  startEffectsRef.current = startEffects;
  useEffect(() => { if (hasPrimedGameAudio()) void startEffects(); }, [startEffects]);

  const unlockAudioForResume = () => {
    if (document.visibilityState === "hidden") return;
    // Capture the actual Resume gesture before loading or the 3–2–1 countdown.
    // Keep both outputs silent until the mission becomes playable again.
    const currentReturn = audioReturnCount(true);
    const renew = currentReturn !== resumedAudioReturnRef.current;
    if (renew) {
      resumedAudioReturnRef.current = currentReturn;
      // Reclaim the session before creating effects, also with music off.
      if (!ownerAudioDisabled() && (readEffectsVolume() > 0 || (musicEnabled && readMusicVolume() > 0))) recoverMediaSession(true);
      if (musicEnabled) {
        try { renewPausedMusicRef.current?.(); } catch { /* Audio must never block Resume. */ }
      }
    }
    void startEffects(true, renew).catch(() => {});
    if (musicEnabled) void musicRef.current?.unlock(true, renew);
  };
  const hasLocalLevelBackup = useCallback(() => {
    const pending = bossSummaryRef.current, runId = scoreRunRef.current;
    return Boolean(pending && runId && !activationRef.current && !weaponBusyRef.current
      && saveQueueRef.current?.hasDurableReward(runId, pending.summary.stage, pending.summary));
  }, []);
  const releaseCompletedLevelHulls = usePreparedGameHulls(
    game.sector, game.encounter, formationOffsetRef.current, bossEscortWaveRef.current,
    Math.floor(bonusIndexRef.current / 6), rulesVersionRef.current,
  );
  const beginBossSummary = useCallback((restored = false) => {
    if (bossSummaryRef.current) return;
    const state = stateRef.current;
    const summary: BossSummary = { stage: state.sector, score: state.score, shards: state.shards,
      destroyed: state.destroyed, hearts: state.hearts, combos: state.combo.total };
    bossSummaryRef.current = { summary, accepted: false, restored };
    state.status = 'paused'; clearControls();
    soundRef.current?.setPaused(true, { letVoicesFinish: true }); musicRef.current?.pause();
    // Bonus rewards have already been credited before this level-completion stop.
    state.effects = []; state.shots = []; state.enemyShots = []; state.asteroids = [];
    state.rocks = []; state.rockEffects = []; state.bonusTargets = [];
    setBossSummaryPrepared(false); setBossSummaryFailed(false); setBossSummaryContinueFailed(false); setBossSummary(summary);
    setGame({ ...state });
    if (ownerDiagnostics) sessionDiagnostic('boundary', { operation: 'boss-summary-open', sector: state.sector, status: state.status });
  }, [clearControls, ownerDiagnostics, setGame]);
  const prepareBossSummary = useCallback(async (recover = false) => {
    const pending = bossSummaryRef.current, runId = scoreRunRef.current;
    if (!pending || pending.accepted) return;
    // Let the already running activation settle before checking its receipt.
    // weaponBusy's existing React state wakes preparation when it finishes.
    if (runId && !adminRunRef.current && weaponBusyRef.current) { setBossSummarySaving(true); return; }
    const generation = ++bossPreparationRef.current;
    const current = () => weaponMountedRef.current && generation === bossPreparationRef.current && bossSummaryRef.current === pending && scoreRunRef.current === runId;
    setBossSummarySaving(true); setBossSummaryFailed(false); setBossSummaryPrepared(false);
    setBossSummaryFailure(""); setLocalExitAvailable(false);
    let failurePhase: "save" | "confirmation" | "effects" = "save";
    try {
      if (ownerDiagnostics) sessionDiagnostic('boundary', { operation: 'boss-summary-save-before', sector: pending.summary.stage });
      if (runId && !adminRunRef.current) {
        if (recover) await saveQueueRef.current?.recover();
        else await saveQueueRef.current?.drain();
        if (!current()) return;
        const activation = activationRef.current;
        if (activation) {
          // Resolve only the original receipt after all stage rewards settle.
          // No new charge, combat checkpoint or request id is created here.
          try {
            const { data } = await axiosClient.post<{ remainingMs: number; weaponStock: Record<string, number> }>('/hangar/weapon/activate', {
              runId, level: activation.level, requestId: activation.id,
            }, { timeout: 12000 });
            if (!current()) return;
            if (!Number.isFinite(data.remainingMs) || data.remainingMs < 0 || !data.weaponStock || typeof data.weaponStock !== 'object') throw Error('Invalid activation confirmation');
            stateRef.current.weaponTimers[activation.level] = data.remainingMs;
            stockRef.current = data.weaponStock; setWeaponStock(data.weaponStock);
            if (!stateRef.current.unlockedWeapons.includes(activation.level)) stateRef.current.unlockedWeapons.push(activation.level);
            syncSelectedWeapon(stateRef.current);
            activationRef.current = null;
          } catch (error) {
            const response = (error as { response?: { status?: number; data?: { error?: string } } }).response;
            if (!current()) return;
            if (response?.status !== 409 || response.data?.error !== 'save_before_activation') throw error;
            activationRef.current = null; // Explicit rejection: no charge was granted.
          }
        }
        const saved = await loadAccountSave();
        if (!current()) return;
        failurePhase = "confirmation";
        if (pending.summary.stage === 500 ? saved.mission !== null
          : saved.mission?.sector !== pending.summary.stage + 1 || saved.mission.phase !== 'normal') throw Error('Level checkpoint not confirmed');
        if (saved.mission && (saved.mission.snapshot.score !== pending.summary.score
          || saved.mission.snapshot.shards !== pending.summary.shards || saved.mission.snapshot.hearts !== pending.summary.hearts)) throw Error('Level rewards not confirmed');
        lastSavedAtRef.current = Date.parse(saved.mission?.savedAt ?? saved.updatedAt);
      }
      if (!current()) return;
      if (ownerDiagnostics) {
        sessionDiagnostic('boundary', { operation: 'boss-summary-save-after', sector: pending.summary.stage });
        try { sessionDiagnostic('resource', ownerResourceContext()); } catch { /* Optional counters must not block continuation. */ }
        sessionDiagnostic('boundary', { operation: 'boss-summary-cleanup-before', sector: pending.summary.stage });
      }
      failurePhase = "effects";
      if (!releaseIdleCanvasEffects()) throw Error('Effect cleanup still pending');
      releaseCompletedLevelHulls(pending.summary.stage);
      if (ownerDiagnostics) {
        try { sessionDiagnostic('resource', ownerResourceContext()); } catch { /* Optional counters must not block continuation. */ }
        sessionDiagnostic('boundary', { operation: 'boss-summary-cleanup-after', sector: pending.summary.stage });
      }
      if (current()) setBossSummaryPrepared(true);
    } catch (error) {
      if (current()) {
        setBossSummaryFailure(completionSaveFailure(error, failurePhase));
        setLocalExitAvailable(hasLocalLevelBackup());
        setBossSummaryFailed(true);
        if (ownerDiagnostics) sessionDiagnostic('boundary', { operation: 'boss-summary-failed', sector: pending.summary.stage });
      }
    } finally { if (current()) setBossSummarySaving(false); }
  }, [hasLocalLevelBackup, ownerDiagnostics, ownerResourceContext, releaseCompletedLevelHulls]);
  useEffect(() => { if (bossSummary) void prepareBossSummary(); }, [bossSummary, weaponBusy, prepareBossSummary]);
  const continueBossSummary = async (retry = false) => {
    const pending = bossSummaryRef.current, runId = scoreRunRef.current;
    if (!pending || pending.accepted || !bossSummaryPrepared || bossSummarySaving || (bossSummaryFailed && !retry) || bossSummaryContinuing) return;
    const generation = bossPreparationRef.current;
    const current = () => weaponMountedRef.current && generation === bossPreparationRef.current && bossSummaryRef.current === pending && scoreRunRef.current === runId;
    const track = musicRef.current;
    const nextBriefing = !pending.restored && storyBriefingsEnabled() && levelStoryAtSector(pending.summary.stage + 1);
    if (nextBriefing && track?.currentSource === COMPLETION_MUSIC_SOURCE) track.setVolume(0, storyFadeMs.gameOut / 6000);
    else track?.pause();
    unlockAudioForResume(); setBossSummaryContinuing(true); setBossSummaryFailed(false); setBossSummaryContinueFailed(false);
    try {
      if (!current()) return;
      pending.accepted = true;
      if (pending.restored) bossSummaryRef.current = null;
      if (nextBriefing) setDepartingSummary(pending.summary);
      setBossSummary(null); clearControls(); lastFrameRef.current = 0;
      stateRef.current.status = 'playing'; setGame({ ...stateRef.current });
      if (ownerDiagnostics) sessionDiagnostic('boundary', { operation: 'boss-summary-continue', sector: pending.summary.stage });
    } catch { if (current()) { setBossSummaryFailed(true); setBossSummaryContinueFailed(true); } }
    finally { if (weaponMountedRef.current && generation === bossPreparationRef.current && scoreRunRef.current === runId) setBossSummaryContinuing(false); }
  };
  const resumeSavedMission = () => {
    unlockAudioForResume();
    saveChoiceRef.current = "resume";
    setResumeOffer(null);
    void activateLoadout();
  };

  const retryAudio = () => {
    // Menu taps must not restart the soundtrack while the simulation is paused.
    if (storyRef.current) return;
    if (document.visibilityState === "hidden" || !["playing", "game-over", "victory"].includes(stateRef.current.status)) return;
    void startEffects();
    if (musicEnabled && musicRef.current && musicRef.current.currentSource !== COMPLETION_MUSIC_SOURCE) void musicRef.current.play();
  };
  const retryAudioRef = useRef(retryAudio);
  retryAudioRef.current = retryAudio;

  useEffect(() => {
    const field = fieldRef.current;
    if (!field) return;
    const input = bindGameInput(field, {
      pointer: pointerRef, origin: touchOriginRef,
      playing: () => stateRef.current.status === 'playing' && !storyRef.current,
      aboveFinger: () => readShipStart() !== 'touch',
      sensitivity: () => sensitivityMultiplier[readControlSensitivity()],
      area: readControlZone,
      position: player => {
        stateRef.current.player = player;
      },
      fault: error => interruptionRef.current('input-error', error),
    });
    inputRef.current = input;
    return () => { input.dispose(); inputRef.current = null; };
  }, []);

  useEffect(() => {
    const controls = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "KeyA", "KeyD", "KeyW", "KeyS"]);
    const keyDown = (event: KeyboardEvent) => {
      if (storyRef.current || stateRef.current.status !== 'playing' || rewardCardsRef.current.length || !controls.has(event.code) || (event.target as HTMLElement)?.closest("input, textarea, select")) return;
      event.preventDefault();
      void startEffectsRef.current();
      keysRef.current.add(event.code);
    };
    const keyUp = (event: KeyboardEvent) => keysRef.current.delete(event.code);
    const pauseAfterBackground = () => {
      if (storyRef.current) return;
      if (document.visibilityState === "hidden") {
        if (stateRef.current.status === "playing") void saveCombatRef.current().catch(() => setSaveNotice("Save not confirmed. Pending data will be retried."));
        if (!backgroundHiddenAtRef.current) backgroundHiddenAtRef.current = Date.now();
        if (stateRef.current.status === 'playing') {
          stateRef.current.status = 'paused';
          soundRef.current?.setPaused(true);
          musicRef.current?.pause();
          setGame({ ...stateRef.current });
        }
        clearControls();
        return;
      }
      if (backgroundHiddenAtRef.current && Date.now() - backgroundHiddenAtRef.current > 1_000 && stateRef.current.status === "playing") {
        stateRef.current.status = "paused"; clearControls();
        void saveCombatRef.current().catch(() => setSaveNotice("Save not confirmed. Pending data will be retried."));
        soundRef.current?.setPaused(true);
        musicRef.current?.pause();
        setGame({ ...stateRef.current });
      }
      // Background tabs can stop RAF entirely. Keep effect ages aligned with
      // paused CSS animations before resetting the simulation frame clock.
      if (stateRef.current.status === 'paused' && lastFrameRef.current > 0) {
        const unpaintedPause = Math.max(0, performance.now() - lastFrameRef.current);
        for (const effect of stateRef.current.effects) effect.startedAt += unpaintedPause;
      }
      backgroundHiddenAtRef.current = 0;
      lastFrameRef.current = 0;
      slowFramesRef.current = 0;
    };
    const markPageHidden = () => {
      if (stateRef.current.status === "playing") void saveCombatRef.current().catch(() => {});
      if (!backgroundHiddenAtRef.current) backgroundHiddenAtRef.current = Date.now();
      clearControls();
    };
    window.addEventListener("keydown", keyDown);
    const resumeAudio = () => {
      if (document.visibilityState === "hidden" || (backgroundHiddenAtRef.current && Date.now() - backgroundHiddenAtRef.current > 1_000) || stateRef.current.status !== "playing") return;
      retryAudioRef.current();
    };
    document.addEventListener("pointerup", resumeAudio, true);
    document.addEventListener("touchend", resumeAudio, true);
    document.addEventListener("visibilitychange", resumeAudio);
    document.addEventListener("visibilitychange", pauseAfterBackground);
    window.addEventListener("pagehide", markPageHidden);
    window.addEventListener("pageshow", resumeAudio);
    window.addEventListener("pageshow", pauseAfterBackground);
    window.addEventListener("focus", resumeAudio);
    window.addEventListener("keyup", keyUp);
    // A visible game can lose window focus when the browser shows its controls.
    window.addEventListener("blur", clearControls);
    return () => { window.removeEventListener("keydown", keyDown); window.removeEventListener("keyup", keyUp); window.removeEventListener("blur", clearControls); document.removeEventListener("pointerup", resumeAudio, true); document.removeEventListener("touchend", resumeAudio, true); document.removeEventListener("visibilitychange", resumeAudio); document.removeEventListener("visibilitychange", pauseAfterBackground); window.removeEventListener("pagehide", markPageHidden); window.removeEventListener("pageshow", resumeAudio); window.removeEventListener("pageshow", pauseAfterBackground); window.removeEventListener("focus", resumeAudio); };
  }, [clearControls]);

  useEffect(() => {
    let frameGap = 0, simulatedMs = 0, forceScene = false, requestScene = false;
    const simulate = (time: number, delta: number, present: boolean) => {
      if (storyRef.current) return;
      const state = stateRef.current;
      // Preserve destruction effects through a user pause or a backgrounded tab.
      if (state.status !== "playing") {
        for (const effect of state.effects) {
          effect.startedAt += delta;
        }
      }
      if (state.status === "playing") {
        simulatedMs += delta;
        if (confirmedReloadRef.current) {
          confirmedReloadRef.current.remainingMs = Math.max(0, confirmedReloadRef.current.remainingMs - delta);
          if (confirmedReloadRef.current.remainingMs === 0) { confirmedReloadRef.current = null; setConfirmedReload(null); }
        }
        // Keep the final bonus explosion alive, then a short quiet beat. Only
        // visual lifetimes advance: the queued reward snapshot stays unchanged.
        if (state.encounter === 'bonus' && state.phase === 'SECTOR_CLEAR' && !bossSummaryRef.current?.accepted) {
          state.effects = advanceGameEffects(state.effects, time);
          clearTimerRef.current = advanceCompletionQuiet(clearTimerRef.current, delta, state.effects.length + state.rockEffects.length);
          if (clearTimerRef.current >= LEVEL_COMPLETION_QUIET_MS) {
            beginBossSummary(); forceScene = true;
          } else if (present && time - lastPaintRef.current >= (fieldSizeRef.current.width > 700 ? 16 : 32)) requestScene = true;
          return;
        }
        if(bossLifeRemainingRef.current>0){
          bossLifeRemainingRef.current=Math.max(0,bossLifeRemainingRef.current-delta);
          if(bossLifeRemainingRef.current===0)setExtraLifeVisible(false);
        }
        // ResizeObserver refreshes geometry only when the field changes size.
        // Reading layout after moving ships every RAF forces needless reflows.
        const { width, height } = fieldSizeRef.current;
        const visibleTop = visibleTopRef.current;
        const variety = combatVarietyEnabled && state.encounter === "normal";
        const early = variety && state.sector <= 29;
        const timing = variety ? combatTiming(state.sector) : { introMs: SECTION_INTRO_MS, gapMs: ENTRY_GAP_MS, clearMs: SECTION_CLEAR_MS, entryMs: 4100, breathingMs: 0 };
        const intro = varietyRef.current;
        intro.noticeMs = Math.max(0, intro.noticeMs - delta);
        if (variety && state.phase !== "SECTOR_CLEAR" && (state.phase !== "SECTOR_INTRO" || sectionElapsedRef.current < releasedIntroClockMs(state.sector))) intro.clock += delta;
        const slots = sectionSlotsRef.current ?? createFormationSlots(state.section, state.sector, width, height, visibleTop, playerDiameterRef.current);
        sectionSlotsRef.current = slots;
        const bonus = state.encounter === "bonus";
        const normal = state.encounter === "normal";
        let readyCount = 0;
        for (const asteroid of state.asteroids) if (asteroid.entryElapsed >= asteroid.entryDuration && asteroid.formationElapsed >= asteroid.formationDuration) readyCount++;
        const formationIsReady = normal && formationReady({ spawned: formationIndexRef.current, total: slots.length, alive: state.asteroids.length, ready: readyCount });
        if (formationIsReady && !formationStartedRef.current) {
          formationStartedRef.current = true;
          if (ownerDiagnostics && flightRef.current === 0) recordOwnerResourceSnapshot('resource-formation-ready');
        }
        const transitionPaused = state.phase === "SECTOR_INTRO" || state.phase === "SECTOR_CLEAR" || state.encounter === "boss-intro" || state.encounter === "boss-clear" || (normal && !formationStartedRef.current);
        const keys = keysRef.current;
        const horizontal = Number(keys.has("ArrowRight") || keys.has("KeyD")) - Number(keys.has("ArrowLeft") || keys.has("KeyA"));
        const vertical = Number(keys.has("ArrowDown") || keys.has("KeyS")) - Number(keys.has("ArrowUp") || keys.has("KeyW"));
        if (horizontal || vertical) {
          state.player = movePlayer(state.player, horizontal, vertical, delta, width, height);
        }
        // Input retains the newest position immediately. Present both touch and
        // keyboard motion once per shared tick, including high-rate touch input.
        if (present && playerShipRef.current) {
          playerShipRef.current.style.left = `${state.player.x * 100}%`;
          playerShipRef.current.style.top = `${state.player.y * 100}%`;
        }
        const previousPlayer = lastPlayerRef.current ?? state.player;
        playerMotionRef.current = advanceShipMotion(playerMotionRef.current, (state.player.x - previousPlayer.x) * width, (state.player.y - previousPlayer.y) * height, delta);
        state.thrust = playerMotionRef.current.thrust;
        if (present) {
          playerShipRef.current?.style.setProperty("--flame-length", `${engineFlamePercent(state.thrust)}%`);
          playerShipRef.current?.style.setProperty("--visual-bank", `${playerMotionRef.current.bank}deg`);
          // Muzzle light belongs at the gun, not across the entire ship skin.
          playerShipRef.current?.style.setProperty("--hull-light", String(hullIllumination(state.player.x * width, state.player.y * height, time, 0, state.effects)));
          playerShipRef.current?.style.setProperty("--muzzle-light", String(playerMuzzleRef.current > 0 ? Math.max(0, 1 - (time - playerMuzzleRef.current) / 95) * .75 : 0));
        }
        lastPlayerRef.current = state.player;
        if (!transitionPaused) elapsedRef.current += delta;
        // Only a real, already mounted expiry uses the existing playing clock.
        // Never show it over live enemies or incoming shots, or delay a Block.
        if (advanceWeaponSpentNotice(weaponSpentRef.current, delta, state.encounter === 'normal'
          && state.phase === 'SECTOR_CLEAR' && state.asteroids.length === 0 && state.enemyShots.length === 0)) {
          weaponSpentRef.current = null; setWeaponSpent(null); forceScene = true;
        }
        impactCooldownRef.current = Math.max(0, impactCooldownRef.current - delta);
        state.overdriveMs = Math.max(0, state.overdriveMs - (transitionPaused ? 0 : delta));
        state.rapidFireMs = Math.max(0, state.rapidFireMs - (transitionPaused ? 0 : delta));
        state.empMs = Math.max(0, state.empMs - (transitionPaused ? 0 : delta));
        state.shieldMs = Math.max(0, state.shieldMs - (transitionPaused ? 0 : delta));
        state.purchasedShieldMs = Math.max(0, state.purchasedShieldMs - (transitionPaused ? 0 : delta));
        if (state.shieldMs === 0) state.shieldCharges = 0;
        const playerRecovering = state.effects.some(effect => effect.target === "player" && (effect.kind === "player-crash" || effect.kind === "player-explosion"));
        const purchasedWeaponDelta = transitionPaused || playerRecovering || state.weaponSource !== "paid" ? 0 : delta;
        const pickupWeaponDelta = transitionPaused ? 0 : delta;
        const expiringLevel = state.paidWeaponLevel;
        const expiringSource = state.weaponSource;
        const expiringMs = state.paidWeaponMs;
        const expiringPickupLevel = state.pickupWeaponLevel, expiringPickupMs = state.pickupWeaponMs;
        state.weaponTimers = state.weaponTimers.map((remaining, level) => level === state.paidWeaponLevel && remaining > 0 ? Math.max(0, remaining - purchasedWeaponDelta) : remaining);
        if (state.paidWeaponLevel > 1) {
          state.paidWeaponMs = Math.max(0, state.weaponTimers[state.paidWeaponLevel] ?? 0);
          if (state.paidWeaponMs === 0) state.paidWeaponLevel = 1;
        } else {
          state.paidWeaponMs = 0;
        }
        state.pickupWeaponMs = Math.max(0, state.pickupWeaponMs - pickupWeaponDelta);
        if (state.pickupWeaponMs === 0) state.pickupWeaponLevel = 1;
        const selectedExpired = (expiringSource === 'paid' && expiringMs > 0 && state.paidWeaponMs === 0)
          || (expiringSource === 'pickup' && state.pickupWeaponMs === 0 && pickupWeaponDelta > 0);
        if (selectedExpired) {
          if (ownerDiagnostics) sessionDiagnostic('weapon', { operation: 'expired', level: expiringLevel, weaponSource: expiringSource });
          const next = nextActiveWeapon(state.weaponTimers, autoReloadRef.current, state.pickupWeaponLevel, state.pickupWeaponMs);
          state.weaponSource = next.source;
          if (next.source === 'paid') { state.paidWeaponLevel = next.level; state.paidWeaponMs = state.weaponTimers[next.level]; }
        }
        syncSelectedWeapon(state);
        const expired = expiringMs > 0 && state.weaponTimers[expiringLevel] === 0;
        const reloadOffer = expired ? hangarCatalog.find(offer => offer.kind === 'weapon' && offer.level === expiringLevel) : undefined;
        if (shouldAutoReload(expiringLevel, expiringSource, expiringMs, state.weaponTimers[expiringLevel] ?? 0, autoReloadRef.current, stockRef.current, shipSaveNetwork === 'testnet' ? isTestnetWeaponPurchaseEnabled(reloadOffer, ownerDiagnostics) : shipSaveNetwork === 'mainnet' && reloadOffer?.kind === 'weapon')) reloadRequestRef.current(expiringLevel);
        if (selectedExpired) {
          const notice = createWeaponSpentNotice(expiringSource, expiringSource === 'pickup' ? expiringPickupLevel : expiringLevel,
            expiringSource === 'pickup' ? expiringPickupMs : expiringMs, expiringSource === 'pickup' ? state.pickupWeaponMs : state.weaponTimers[expiringLevel] ?? 0);
          if (notice) {
            if (expiringSource === 'paid' && reloadPendingRef.current) notice.reload = 'pending';
            weaponSpentRef.current = notice; setWeaponSpent({ ...notice }); forceScene = true;
          }
        }
        state.combo.remainingMs = Math.max(0, state.combo.remainingMs - delta);
        if (state.pickupNotice) {
          state.pickupNotice.remainingMs -= transitionPaused ? 0 : delta;
          if (state.pickupNotice.remainingMs <= 0) state.pickupNotice = null;
        }
        sectionElapsedRef.current += delta;
        // Uncollected pickups keep falling through every playing transition frame.
        // Active boost timers retain their existing transition protection above.
        state.powerUps = movePowerUps(state.powerUps, delta, height);
        performanceProbeRef.current?.mark('setup-and-boosts');
        if (state.phase === "SECTOR_CLEAR") {
          if (!blockExplosionPending(state)) clearTimerRef.current += delta;
          if (state.encounter === "boss-clear") {
            if (!bossDestroyPlayedRef.current && clearTimerRef.current >= BOSS_FALL_DURATION_MS) {
              bossDestroyPlayedRef.current = true;
              performanceProbeRef.current?.lifecycle('boss-final-blast');
              soundRef.current?.play("bossDestroy");
              gameHaptics.boss([140, 70, 230]);
            }
            if (bossVictoryPendingRef.current && clearTimerRef.current >= BOSS_VICTORY_START_MS) startBossVictory();
          }
          const victoryStillPlaying = state.encounter === "boss-clear" && musicRef.current?.currentSource === "/audio/boss-victory-v2.mp3" && musicRef.current.waitingForEnd(clearTimerRef.current);
          const clearFinished = state.encounter === 'bonus' ? !!bossSummaryRef.current?.accepted
            : clearTimerRef.current >= (state.encounter === "boss-clear" ? BOSS_CLEAR_DURATION_MS : timing.clearMs) && !victoryStillPlaying
              && state.effects.length === 0 && state.rockEffects.length === 0;
          if (clearFinished && state.encounter === 'boss-clear' && collectBossHeart(state, state.player, width, height)) {
            soundRef.current?.play('extraLife');
            bossLifeRemainingRef.current=BOSS_EXTRA_LIFE_MS;
            setExtraLifeVisible(true);
            const bossId = Math.floor(state.sector / 10);
            const firstUnlock=!(rewardProgressRef.current.bossWins[bossId]>0);
            state.rewardNotice = saveReward(progress => {
              const previousRank = rewardRank(progress);
              const result = awardBossSticker(progress, bossId);
              const next = reachLevel(result.progress, Math.min(500, state.sector + 1));
              const rank = rewardRank(next);
              return { progress: next, notice: `Boss stickers · ${bossId}/50 · ${result.stars}★${rank !== previousRank ? ` · New rank · ${rank}` : ''}` };
            }, { kind: 'boss', level: bossId, stage: state.sector, summaryPlacement: 'level-end' });
            if(firstUnlock&&!adminRunRef.current&&bossCardAvailable(bossId, ownerDiagnostics && shipSaveNetwork === 'testnet')&&!hasSeenCard(cardOwnerRef.current,`boss-${bossId}`))
              pendingBossCardRef.current={key:`boss-${bossId}`,boss:bossId,stars:rewardProgressRef.current.bossWins[bossId]||1};

          }
          if(state.encounter==='boss-clear'&&state.bossHeartCollected&&bossLifeRemainingRef.current===0&&pendingBossCardRef.current){
            const card=pendingBossCardRef.current;pendingBossCardRef.current=null;
            showRewardCards([card]);return;
          }
          if (clearFinished && (state.encounter !== 'boss-clear' || state.bossHeartCollected&&bossLifeRemainingRef.current===0)) {
            if (ownerDiagnostics && state.encounter === 'boss-clear') recordOwnerResourceSnapshot('resource-boss-clear-ready');
            if (state.encounter === "bonus" && state.sector === MAX_DIFFICULTY_LEVEL) {
              if (!recordsSavedRef.current) {
                if (!adminRunRef.current && !scoreRunRef.current) saveRecords(state);
                recordsSavedRef.current = true;
                submitScore(state);
              }
              state.status = "victory";
              state.enemyShots = [];
              state.shots = [];
              forceScene = true;
              return;
            }
            const clearEncounter = state.encounter === "boss-clear" ? "boss-clear" : state.encounter === "bonus" ? "bonus" : "normal";
            if (ownerDiagnostics) sessionDiagnostic('boundary', { operation: 'transition-before', sector: state.sector,
              encounter: state.encounter, phase: state.phase });
            const next = advanceAfterClear(state.section, clearEncounter);
            state.section = next.section;
            state.sector = next.sector;
            state.encounter = next.encounter;
            if (clearEncounter === 'bonus') bossSummaryRef.current = null;
            state.bossHeartCollected = undefined;
            if (next.encounter === "boss-intro") {
              performanceProbeRef.current?.checkpoint('boss-model-start', { sector: state.sector, encounter: 'boss-intro', phase: 'SECTOR_INTRO', hearts: state.hearts });
              state.boss = createSectorBoss(state.sector, width, visibleTop, height);
              performanceProbeRef.current?.checkpoint('boss-model-ready', { sector: state.sector, encounter: 'boss-intro', phase: 'SECTOR_INTRO', hearts: state.hearts, bossId: state.boss.config.id });
              const briefing = bossStoryAtSector(state.sector);
              if (!briefing || !queueStory(briefing)) soundRef.current?.play("boss");
            } else {
              state.boss = null;
            }
            state.combo.pendingAt = null;
            if (next.resetChain) {
              state.chainBlocks = 0; state.combo.level = 0;
              // Carried pickups count toward the next level's existing drop and duplicate limits.
              state.powerUpTypes = combatVarietyEnabled ? [...new Set(state.powerUps.map(pickup => pickup.type))] : [];
              dropsCreatedRef.current = combatVarietyEnabled ? state.powerUps.length : 0;
            }
            state.phase = "SECTOR_INTRO";
            state.asteroids = [];
            state.bonusTargets = [];
            state.bonusHits = 0;
            state.bonusResult = "";
            state.chainResult = "";
            state.rewardNotice = "";
            if (!combatVarietyEnabled) state.powerUps = [];
            state.pickupNotice = null;
            state.shots = [];
            state.enemyShots = [];
            state.effects = []; state.rocks = []; state.rockEffects = [];
            waveCompleteRef.current = false; intro.waveComplete = false;
            intro.waveDamage = state.damageCount ?? 0; intro.waveDestroyed = state.destroyed; intro.waveCombo = state.combo.total;
            intro.noticeMs = 0;
            formationIndexRef.current = 0;
            formationStartedRef.current = false;
            flightRef.current = 0;
            formationOffsetRef.current = 0;
            bonusIndexRef.current = 0;
            sectionSlotsRef.current = createFormationSlots(state.section, state.sector, width, height, visibleTop, playerDiameterRef.current);
            bossEscortSlotsRef.current = null;
            bossEscortWaveRef.current = 0;
            bossEscortSpawnedRef.current = 0;
            bossEscortTimerRef.current = 0;
            spawnTimerRef.current = 0;
            sectionElapsedRef.current = 0;
            clearTimerRef.current = 0;
            attackCooldownRef.current = 0;
            if (ownerDiagnostics) sessionDiagnostic('boundary', { operation: 'transition-reset-done', sector: state.sector,
              encounter: state.encounter, phase: state.phase });
            if (ownerDiagnostics) {
              if (state.encounter === 'bonus') recordOwnerResourceSnapshot('resource-bonus-start');
              else if (state.encounter === 'normal') recordOwnerResourceSnapshot('resource-normal-start');
            }
            const nextBriefing = clearEncounter === 'boss-clear' ? bossOutroAtSector(next.sector)
              : clearEncounter === 'bonus' ? levelStoryAtSector(next.sector) : undefined;
            if (!(nextBriefing && queueStory(nextBriefing)) && clearEncounter === 'bonus') setDepartingSummary(null);
            forceScene = true;
            return;
          }
        }
        performanceProbeRef.current?.mark('transitions');
        if (bonus && sectionElapsedRef.current >= SECTION_INTRO_MS && state.phase !== "SECTOR_CLEAR" && bonusIndexRef.current < BONUS_TARGET_COUNT) {
          spawnTimerRef.current += delta;
          const entryGap = bonusEntryGap(bonusIndexRef.current);
          if (spawnTimerRef.current >= entryGap) {
            spawnTimerRef.current -= entryGap;
            const firstBonusTarget = bonusIndexRef.current === 0;
            const index = bonusIndexRef.current++;
            state.bonusTargets.push({ id: nextIdRef.current++, index, elapsed: 0, ...bonusPosition(index, 0, width, height), radius: 22, ...bonusShowcaseShip(index, state.sector) });
            if (firstBonusTarget && ownerDiagnostics) recordOwnerResourceSnapshot('resource-bonus-first-spawn');
          }
        }
        if (normal && sectionElapsedRef.current >= timing.introMs && state.phase !== "SECTOR_CLEAR" && formationIndexRef.current < slots.length) {
          spawnTimerRef.current += delta;
          if (spawnTimerRef.current >= timing.gapMs) {
            spawnTimerRef.current -= timing.gapMs;
            const firstNormalSpawn = formationIndexRef.current === 0 && flightRef.current === 0;
            if (variety && formationIndexRef.current === 0) { intro.notice = chooseCryptoid(state.sector, formationOffsetRef.current).shipClass === "heavy" ? "Heavy attacker incoming" : [5, 8].includes((state.sector - 1) % 10 + 1) ? "Finish this wave without a hit" : (state.sector - 1) % 10 + 1 === 7 ? "Hold your combo" : "Clear the formation"; intro.noticeMs = COMBAT_NOTICE_MS; }
            if (firstNormalSpawn && ownerDiagnostics) sessionDiagnostic('boundary', { operation: 'first-spawn-before', sector: state.sector,
              encounter: state.encounter, phase: state.phase });
            state.asteroids.push(spawnAsteroid(nextIdRef.current++, width, visibleTop, formationIndexRef.current++, state.sector, slots, formationOffsetRef.current, rulesVersionRef.current));
            if (firstNormalSpawn && ownerDiagnostics) sessionDiagnostic('boundary', { operation: 'first-spawn-created', sector: state.sector,
              encounter: state.encounter, phase: state.phase });
            if (firstNormalSpawn && ownerDiagnostics) recordOwnerResourceSnapshot('resource-normal-first-spawn');
          }
        }
        if (state.encounter === "boss-fight" && state.boss && state.boss.elapsed >= BOSS_ENTRY_MS + 1_500) {
          const reservePhase = state.boss.turrets.every(gun => gun.health <= 0);
          if (bossEscortSlotsRef.current === null && !reservePhase && bossEscortCount(state.sector) > 0) {
            bossEscortSlotsRef.current = bossEscortSlots(state.sector, width, height, state.boss, bossEscortCount(state.sector));
          }
          let escortSlots = bossEscortSlotsRef.current;
          const pending = escortSlots !== null && bossEscortSpawnedRef.current < escortSlots.length;
          if (reservePhase && !pending) {
            const reserve = advanceEscortReserve(state.boss, state.sector, state.asteroids.length, bossEscortTimerRef.current, delta);
            bossEscortTimerRef.current = reserve.elapsed;
            if (reserve.ready) {
              const nextSlots = bossEscortSlots(state.sector, width, height, state.boss, reactorEscortCount(state.sector));
              if (nextSlots.length) {
                bossEscortWaveRef.current++;
                bossEscortSpawnedRef.current = 0;
                bossEscortTimerRef.current = 360; // First ship enters this frame, including level 50's zero-gap waves.
                escortSlots = nextSlots;
                bossEscortSlotsRef.current = nextSlots;
              }
            }
          } else if (!reservePhase && escortSlots && bossEscortWaveRef.current === 0 && bossEscortSpawnedRef.current === escortSlots.length && state.boss.health <= state.boss.maxHealth * .55
            && state.asteroids.length <= 1 && bossEscortReinforcements(state.sector) > 0) {
            bossEscortWaveRef.current = 1;
            bossEscortSpawnedRef.current = 0;
            bossEscortTimerRef.current = 0;
            escortSlots = bossEscortSlots(state.sector, width, height, state.boss, bossEscortReinforcements(state.sector));
            bossEscortSlotsRef.current = escortSlots;
          }
          if (escortSlots && bossEscortSpawnedRef.current < escortSlots.length) {
            bossEscortTimerRef.current += delta;
            if (bossEscortTimerRef.current >= 360) {
              bossEscortTimerRef.current -= 360;
              state.asteroids.push(spawnBossEscort(nextIdRef.current++, width, bossEscortSpawnedRef.current++, state.sector, escortSlots, bossEscortWaveRef.current));
              if (bossEscortSpawnedRef.current === escortSlots.length) bossEscortTimerRef.current = 0;
            }
          }
        }
        const ready = state.asteroids.filter(asteroid => asteroid.entryElapsed >= asteroid.entryDuration && asteroid.formationElapsed >= asteroid.formationDuration);
        const formationComplete = normal && formationReady({ spawned: formationIndexRef.current, total: slots.length, alive: state.asteroids.length, ready: ready.length });
        const escortComplete = state.encounter === "boss-fight" && !!bossEscortSlotsRef.current && formationReady({ spawned: bossEscortSpawnedRef.current, total: bossEscortSlotsRef.current.length, alive: state.asteroids.length, ready: ready.length });
        const activeAttackers = state.asteroids.filter(enemy => enemy.attackPattern !== null).length;
        const availableAttackers = ready.filter(enemy => enemy.attackPattern === null);
        const pressure = attackPressure(state.sector);
        const slotsAvailable = normal ? attackSlots(state.sector, activeAttackers, availableAttackers.length)
          : activeAttackers === 0 ? availableAttackers.length : 0;
        if (state.empMs === 0 && (formationComplete || escortComplete)) attackCooldownRef.current += delta;
        else if (activeAttackers === 0) attackCooldownRef.current = 0;
        const attackInterval = normal ? activeAttackers > 0 ? pressure.intervalMs : early ? (state.sector === 1 ? 1600 : 1900) : levelDifficulty(state.sector).attackCooldownMs + pressure.breathingMs + (variety ? timing.breathingMs : 0) : bossEscortAttackInterval(state.sector);
        if (state.empMs === 0 && (formationComplete || escortComplete) && slotsAvailable > 0
          && attackCooldownRef.current >= attackInterval) {
            let pattern = variety ? combatAttackPattern(state.sector, attackNumberRef.current++, elapsedRef.current) : chooseAttackPattern(attackNumberRef.current++, elapsedRef.current, state.sector);
            if (escortComplete && pattern === "vDive") pattern = "double";
            if (slotsAvailable < attackGroupSize(pattern)) pattern = slotsAvailable >= 2 ? "double" : "curve";
            const groupSize = attackGroupSize(pattern);
            const selectedIds = availableAttackers.slice(0, groupSize).map(asteroid => asteroid.id);
            state.asteroids = state.asteroids.map(asteroid => {
              const index = selectedIds.indexOf(asteroid.id);
              if (index < 0) return asteroid;
              const groupDelay = pattern === "double" ? index * 350 : pattern === "vDive" ? index * 180 : 0;
              const fireCycle = (asteroid.fireCycle ?? 0) + 1;
              const firingClass = asteroid.escort ? 'light' : asteroid.shipClass;
              return { ...asteroid, attackPattern: pattern, attackDelay: (variety ? 900 : 650) + groupDelay, attackLane: index - (groupSize - 1) / 2, firedThisAttack: false, collidedThisAttack: false,
                fireCycle, fireProgress: { kind: enemyVolleyKind(firingClass, state.sector, fireCycle + asteroid.entryIndex), pulses: 0, lastPulseMs: null } };
            });
            attackCooldownRef.current = 0;
        }
        performanceProbeRef.current?.mark('spawn-and-attack-selection');
        const nextAsteroids: Asteroid[] = [];
        let heartsLost = 0;
        let damageTaken = false;
        const purchasedShieldActive = state.purchasedShieldMs > 0;
        let shieldImpactsRemaining = !purchasedShieldActive && state.shieldActive && state.shieldMs > 0 ? state.shieldCharges : 0;
        state.asteroids.forEach(asteroid => {
          let next = moveAsteroid(asteroid, delta, width, height);
          next.visualMotion = advanceShipMotion(asteroid.visualMotion ?? idleShipMotion(), next.x - asteroid.x, next.y - asteroid.y, delta);
          next.hullLight = hullIllumination(next.x, next.y, time, next.muzzleAt ?? 0, state.effects);
          if (asteroid.attackPattern !== null && next.attackPattern === null && !(normal && pressure.overlap)) attackCooldownRef.current = 0;
          if (state.empMs === 0 && next.attackPattern !== null && next.attackDelay === 0 && !next.firedThisAttack && next.attackElapsed < attackTime(next)) {
            const firingClass = next.escort ? 'light' : next.shipClass;
            const fireTime = next.escort ? attackTime(next) * .28 : enemyAttackFireTime(attackTime(next), next.entryTargetY, height, next.radius);
            const fired = advanceEnemyFire({ progress: next.fireProgress ?? { kind: 'single', pulses: 0, lastPulseMs: null }, elapsedMs: next.attackElapsed - fireTime,
              id: nextIdRef.current, x: next.x, y: next.y + next.radius * .4, radius: next.radius, shipClass: firingClass, player: state.player, width, height, stage: state.sector,
              available: enemyShotLimit(width, elapsedRef.current, state.sector) - state.enemyShots.length });
            next = { ...next, fireProgress: fired.progress, firedThisAttack: fired.complete };
            if (fired.sound) {
              nextIdRef.current += fired.shots.length;
              state.enemyShots.push(...fired.shots);
              soundRef.current?.playEnemyShot(next.x / width * 2 - 1, firingClass, fired.sound);
              next = { ...next, muzzleAt: time, muzzleBarrels: fired.shots.length };
            }
          }
          // A blocked impact must only suppress the same continuous overlap.
          // Once the ships separate, a returning enemy is a new collision.
          if (next.collidedThisAttack && !retainContactLatch(next.collidedThisAttack, previousPlayer, width, height, asteroid)) next = { ...next, collidedThisAttack: false };
          const contact = contactWithEnemy(state.player, width, height, next, !next.cloaked && enemyMotionVisible(asteroid, next, width, height), next.collidedThisAttack, impactCooldownRef.current, asteroid, previousPlayer);
          if (contact.connected) {
            if (contact.damage) {
              performanceProbeRef.current?.hit('enemy-hull');
              next = { ...next, collidedThisAttack: true };
              impactCooldownRef.current = IMPACT_COOLDOWN_MS;
              if (purchasedShieldActive) {
                state.effects.push({ id: nextIdRef.current++, x: state.player.x * width, y: state.player.y * height, kind: "shield", startedAt: time, target: "player" });
                soundRef.current?.play("shield");
              } else {
                const collision = shipCollisionOutcome(state.shieldActive, shieldImpactsRemaining, state.shieldMs);
                // A contact is one impact: a collected shield absorbs one charge,
                // otherwise one heart is lost.
                heartsLost = Math.max(heartsLost, 1);
                if (collision.absorbedByShield) {
                  shieldImpactsRemaining -= 1;
                } else {
                  const sprite = next.sprite;
                  const impact = shipContactPoint(state.player, width, height, asteroid, next, previousPlayer);
                  state.effects.push({ id: nextIdRef.current++, x: impact.x, y: impact.y, kind: next.type === "etherCrystal" ? "shatter" : "explosion", startedAt: time, sprite, debrisSize: next.radius * 2, debrisRotation: next.rotation, shipClass: next.shipClass, debrisColor: next.color, velocityX: (next.x - asteroid.x) * 1000 / Math.max(1, delta), velocityY: (next.y - asteroid.y) * 1000 / Math.max(1, delta), collision: true });
                  state.score += next.points;
                  if (collision.destroysEnemy) creditComboDefeat(state, next.reward, elapsedRef.current);
                  soundRef.current?.play("explosion");
                  gameHaptics.explosion();
                  if (next.attackPattern !== null) attackCooldownRef.current = 0;
                  if (collision.destroysEnemy) return;
                }
              }
            }
          }
          nextAsteroids.push({ ...next, cloaked: isGhostCloaked(next.type, next.attackPattern === null && next.entryElapsed >= next.entryDuration && next.formationElapsed >= next.formationDuration, elapsedRef.current) });
        });
        state.asteroids = nextAsteroids;
        state.bonusTargets = state.bonusTargets.map(target => {
          const elapsed = target.elapsed + delta;
          const position = bonusPosition(target.index, elapsed, width, height);
          return { ...target, elapsed, ...position, visualMotion: advanceShipMotion(target.visualMotion ?? idleShipMotion(), position.x - target.x, position.y - target.y, delta) };
        }).filter(target => target.elapsed < BONUS_FLIGHT_MS);
        performanceProbeRef.current?.mark('enemy-motion-and-fire');
        if (state.encounter === "boss-fight" && state.boss) {
          const previousBoss = state.boss;
          state.bossHullLight = hullIllumination(state.boss.x, state.boss.y, time, bossMuzzleRef.current, state.effects);
          state.boss = moveSectorBoss(state.boss, delta, width, height);
          const bossContact = contactWithBoss(state.player, width, height, state.boss, impactCooldownRef.current, previousBoss, previousPlayer);
          if (bossContact.damage) {
            performanceProbeRef.current?.hit('boss-hull');
            heartsLost = Math.max(heartsLost, 1);
            impactCooldownRef.current = IMPACT_COOLDOWN_MS;
          }
          if (state.empMs === 0) {
            const fired = advanceBossTurrets(state.boss, state.player, width, height, delta, enemyShotLimit(width, elapsedRef.current, state.sector) - state.enemyShots.length, nextIdRef.current);
            nextIdRef.current += fired.shots.length;state.enemyShots.push(...fired.shots);
            // Gun muzzle flashes stay on the existing individual weapon canvas.
            for(const event of fired.events)soundRef.current?.playBossWeapon(event.kind,event.radius,event.barrels,event.pan);
            const coreCapacity = enemyShotLimit(width, elapsedRef.current, state.sector) - state.enemyShots.length;
            bossBoundaryRef.current?.beforeCore(state.boss, state.sector, delta, coreCapacity);
            const pulses = advanceBossCore(state.boss, state.player, width, height, delta, coreCapacity, nextIdRef.current);
            nextIdRef.current += pulses.length;
            state.enemyShots.push(...pulses);
            const firstCoreShot = bossBoundaryRef.current?.afterCore(pulses.length) ?? false;
            if (pulses.length) { soundRef.current?.playBossWeapon("pulse", 8, pulses.length, 0); }
            bossBoundaryRef.current?.afterAudio(firstCoreShot);
          }
        }
        performanceProbeRef.current?.mark('boss-motion-and-weapons');
        let playerImpact: { x: number; y: number } | undefined;
        const incomingShots: EnemyShot[] = [];
        for (const shot of state.enemyShots) {
          const moved = advanceEnemyShot(shot, delta);
          if (enemyShotHitsPlayer(moved, state.player, width, height, shot, previousPlayer)) {
            if (impactCooldownRef.current === 0) {
              performanceProbeRef.current?.hit('projectile');
              if (purchasedShieldActive) {
                state.effects.push({ id: nextIdRef.current++, x: state.player.x * width, y: state.player.y * height, kind: "shield", startedAt: time, target: "player" });
                soundRef.current?.play("shield");
              } else {
                const shielded = state.shieldActive && state.shieldCharges > 0 && state.shieldMs > 0;
                const impact = projectileImpact(state.projectileGuard, shielded);
                state.projectileGuard = impact.guard;
                heartsLost += impact.damage;
                if (impact.damage > 0) playerImpact = { x: moved.x, y: moved.y };
              }
              impactCooldownRef.current = IMPACT_COOLDOWN_MS;
            }
            continue;
          }
          if (!enemyShotOutsideField(moved, width, height)) incomingShots.push(moved);
        }
        state.enemyShots = incomingShots;
        if (heartsLost > 0) {
          const previousHearts = state.hearts;
          Object.assign(state, resolvePlayerDamage(state, heartsLost, state.shieldActive && state.shieldCharges > 0 && state.shieldMs > 0));
          const damaged = state.hearts < previousHearts;
          damageTaken = damaged;
          if (damaged && state.damageCount !== undefined) state.damageCount++;
          const destroyed = damaged && state.hearts === 0;
          const currentShip = shipSelectionRef.current;
          state.effects.push({ id: nextIdRef.current++, x: state.player.x * width, y: state.player.y * height, kind: destroyed ? "player-explosion" : damaged ? "player-crash" : "shield", startedAt: time, target: "player", sprite: damaged ? currentShip.skin.sprite : undefined, debrisSize: damaged ? 86 : undefined, debrisColor: damaged ? currentShip.color.id : undefined, shipStage: shipStageRef.current });
          if (damaged) {
            const sprite = currentShip.skin.sprite;
            const shot = { id: nextIdRef.current++, x: playerImpact?.x ?? state.player.x * width, y: playerImpact?.y ?? state.player.y * height - 12 };
            state.playerHit = hullFireAtImpact(shot, { x: state.player.x * width, y: state.player.y * height }, playerShipRef.current?.offsetWidth || 76, spriteFireSites[sprite].map(([x, y]) => [100 - x, 100 - y] as const));
            state.playerHullFires = addPersistentHullFire(state.playerHullFires, state.playerHit, 4);
            soundRef.current?.play(destroyed ? "playerDestroy" : "collision");
            gameHaptics.explosion();
            // Retire legacy hull protection; only actual shields can absorb hits.
            state.projectileGuard = 0;
            state.weaponCap = Math.max(1, state.weaponCap - 1);
            // Paid weapon time is protected from life loss. Only collected weapon
            // tiers are reduced; an active paid tier remains available until its timer expires.
            state.pickupWeaponLevel = Math.min(state.pickupWeaponLevel, state.weaponCap);
            syncSelectedWeapon(state);
            // A life loss is durable mission progress. Persist it immediately instead
            // of relying on pagehide/visibility handlers, which a hard reload may cancel.
            // This prevents Resume from restoring an older checkpoint with more lives.
            if (state.hearts > 0) void saveCombatRef.current().catch(() => setSaveNotice("Save not confirmed. Pending data will be retried."));
          }
          else soundRef.current?.play("shield");
        }
        performanceProbeRef.current?.mark('hostile-shots-and-damage');
        state.powerUps = state.powerUps.filter(pickup => {
          if (Math.hypot(pickup.x - state.player.x * width, pickup.y - state.player.y * height) > powerUpPickupRadius(shipStageRef.current)) return true;
          Object.assign(state, activateCollectedPower(state, pickup.type));
          if (pickup.type === "overdrive") state.overdriveTotalMs = POWER_UP_DURATION_MS;
          if (pickup.type === "rapid") state.rapidFireTotalMs = POWER_UP_DURATION_MS;
          if (pickup.type === "weapon") state.weaponSource = "pickup";
          syncSelectedWeapon(state);
          state.pickupNotice = { id: pickup.id, type: pickup.type, remainingMs: 2_400, level: stageWeaponLevel(shipStageRef.current, state.weaponLevel) };
          soundRef.current?.playPickup(pickup.type);
          return false;
        });
        performanceProbeRef.current?.mark('powerups-and-rocks');
        if (transitionPaused) fireTimerRef.current = 0;
        else fireTimerRef.current += delta;
        const effectiveWeapon = stageWeaponLevel(shipStageRef.current, state.weaponLevel);
        const interval = shipFireInterval(shipSelectionRef.current.skin.id, effectiveWeapon, state.rapidFireMs);
        if (!transitionPaused && fireTimerRef.current >= interval) {
          performanceProbeRef.current?.volley(time, state.shots.length >= MAX_PLAYER_SHOTS);
          fireTimerRef.current %= interval;
          if (state.shots.length < MAX_PLAYER_SHOTS) {
            const volley = makeShipVolley(shipSelectionRef.current.skin.id, shipStageRef.current, state.weaponLevel, state.player.x * width, state.player.y * height - 23, state.overdriveMs > 0, () => nextIdRef.current++);
            state.shots.push(...volley.slice(0, MAX_PLAYER_SHOTS - state.shots.length));
            playerMuzzleRef.current = time;
            soundRef.current?.play("laser", effectiveWeapon);
          }
        }
        const remainingShots: PlayerShot[] = [];
        for (const previous of state.shots) {
          const shot = advanceShot(previous, delta);
          if (shot.y < -10) continue;
          const bonusTarget = state.bonusTargets.find(target => shotHitsEnemy(shot, { ...target, cloaked: false }));
          if (bonusTarget) {
            state.bonusTargets = state.bonusTargets.filter(target => target.id !== bonusTarget.id);
            state.bonusHits += 1;
            creditComboDefeat(state, BONUS_TARGET_SHARD_REWARD, elapsedRef.current);
            state.score += 150;
            state.effects.push({ id: nextIdRef.current++, x: bonusTarget.x, y: bonusTarget.y, kind: "explosion", startedAt: time, sprite: bonusTarget.sprite, debrisSize: 50, debrisColor: bonusTarget.color, impactX: shot.x - bonusTarget.x, impactY: shot.y - bonusTarget.y });
            soundRef.current?.play("explosion");
            gameHaptics.explosion();
            continue;
          }
          const bossTarget = state.encounter === "boss-fight" && state.boss && bossVulnerable(state.boss) ? bossHitTarget(state.boss, previous, shot) : null;
          if (bossTarget && state.boss) {
            if (bossTarget.kind === "turret") {
              const bonus = damageBossTurret(state.boss, bossTarget.index, shot.damage);
              const position = gunPosition(state.boss, bossWeapons[state.boss.config.id - 1][bossTarget.index]);
              state.effects.push({ id: nextIdRef.current++, ...position, kind: bonus > 0 ? "turret-burst" : "turret-hit", startedAt: time, turretBonus: bonus || undefined });
              if (bonus > 0) {
                state.score += bonus;
                soundRef.current?.play("explosion");
                gameHaptics.explosion();
              } else soundRef.current?.play("enemyHit");
              continue;
            }
            if (!damageSectorBoss(state.boss, shot.damage, time)) continue;
            state.boss.hit = { id: shot.id, x: (shot.x - state.boss.x) / state.boss.width * 100 + 50, y: (shot.y - state.boss.y) / state.boss.height * 100 + 50, impactPower: shot.damage };
            if (state.boss.health === 0) destroyBossRef.current(state, time);
            else {
              const location = bossFireSite(state.boss, shot.x, shot.y, state.boss.hullFires ?? []);
              const maxFires = hullFireLimit(state.boss.health, state.boss.maxHealth, true);
              state.boss.hullFires = addPersistentHullFire(state.boss.hullFires, { id: shot.id, ...location, impactPower: shot.damage }, maxFires);
              soundRef.current?.play("enemyHit");
            }
            continue;
          }
          if (state.encounter === "boss-fight" && state.boss && bossVulnerable(state.boss)) {
            recordBossHullImpact(state.boss, previous, shot);
          }
          const enemy = state.asteroids.find(item => shotHitsEnemy(shot, item));
          if (!enemy) {
            remainingShots.push(shot); continue; }
          enemy.health = Math.max(0, enemy.health - shot.damage);
          if (enemy.health < 1e-9) enemy.health = 0;
          enemy.hitUntil = time + 190;
          if (enemy.health > 0) {
            const sprite = enemy.sprite;
            enemy.hit = hullFireAtImpact(shot, enemy, enemy.radius * 2, spriteFireSites[sprite], [], enemy.rotation, spriteVisualOffset(sprite, enemy.radius * 2, true));
            enemy.hullFires = addPersistentHullFire(enemy.hullFires, hullFireAtImpact(shot, enemy, enemy.radius * 2, spriteFireSites[sprite], enemy.hullFires, enemy.rotation, spriteVisualOffset(sprite, enemy.radius * 2, true)), hullFireLimit(enemy.health, enemy.maxHealth));
          }
          if (enemy.health === 0) state.effects.push({ id: nextIdRef.current++, x: enemy.x, y: enemy.y, kind: enemy.type === "etherCrystal" ? "shatter" : "explosion", startedAt: time, sprite: enemy.sprite, debrisSize: enemy.radius * 2, debrisRotation: enemy.rotation, shipClass: enemy.shipClass, debrisColor: enemy.color, velocityX: enemy.visualMotion?.vx, velocityY: enemy.visualMotion?.vy, impactX: shot.x - enemy.x, impactY: shot.y - enemy.y });
          soundRef.current?.play(enemy.health > 0 ? "enemyHit" : "explosion");
          if (enemy.health <= 0) gameHaptics.explosion();
          if (enemy.health > 0) continue;
          state.score += enemy.points * (enemy.attackPattern !== null && enemy.attackDelay === 0 ? 2 : 1);
          creditComboDefeat(state, enemy.reward, elapsedRef.current);
          state.asteroids = state.asteroids.filter(item => item.id !== enemy.id);
          if (enemy.attackPattern !== null) attackCooldownRef.current = 0;
          const ordinaryDrop = enemy.escort ? null : createPowerUpDrop({ id: nextIdRef.current, x: enemy.x, y: enemy.y, width, height, threats: state.asteroids, activeCount: state.powerUps.length, chanceRoll: Math.random(), kindRoll: Math.random(), destroyed: state.destroyed, dropsCreated: dropsCreatedRef.current, level: state.sector, usedTypes: variety && !intro.weaponIssued ? [...state.powerUpTypes, "weapon"] : state.powerUpTypes, weaponMaxed: state.weaponLevel >= 5 });
          const openingDrop = !enemy.escort && variety && !intro.weaponIssued && intro.clock >= intro.weaponDue
            ? openingKillPickup(state, stageWeaponLevel(shipStageRef.current, state.weaponLevel), enemy,
              nextIdRef.current, width, height, visibleTop) : null;
          const drop = openingDrop ?? ordinaryDrop;
          if (drop) { nextIdRef.current += 1; dropsCreatedRef.current += 1; state.powerUpTypes.push(drop.type); state.powerUps.push(drop);
            if (openingDrop) { intro.weaponIssued = true; intro.notice = powerUpNames[drop.type]; intro.noticeMs = COMBAT_NOTICE_MS; }
          }
        }
        state.shots = state.encounter === 'boss-clear' ? [] : remainingShots;
        if (variety && !waveCompleteRef.current && formationIndexRef.current === slots.length && state.asteroids.length === 0) {
          waveCompleteRef.current = true; intro.waveComplete = true;
          intro.notice = (state.damageCount ?? 0) === intro.waveDamage && state.destroyed - intro.waveDestroyed >= slots.length ? "Perfect formation" : "FORMATION CLEARED";
          intro.noticeMs = COMBAT_NOTICE_MS; soundRef.current?.play("pickup");
          state.rocks = []; state.rockEffects = [];
        }
        performanceProbeRef.current?.mark('player-shots-and-collisions');
        const nextFlight = normal ? nextBlockFlight(state.sector, flightRef.current, formationIndexRef.current, state.asteroids.length, rulesVersionRef.current) : null;
        if (nextFlight && state.phase !== "SECTOR_CLEAR") {
          // The next flight is a new binary window even without an active frame.
          if (weaponSpentRef.current?.shown) {
            weaponSpentRef.current = null; setWeaponSpent(null); forceScene = true;
          }
          if (rulesVersionRef.current === 2) state.score += GROUP_CLEAR_POINTS;
          flightRef.current = nextFlight.group;
          formationOffsetRef.current = nextFlight.offset;
          sectionSlotsRef.current = createFormationSlots(state.section, state.sector, width, height, visibleTop, playerDiameterRef.current, nextFlight.count, nextFlight.offset);
          formationIndexRef.current = 0;
          formationStartedRef.current = false;
          sectionElapsedRef.current = timing.introMs - reinforcementIntroMs();
          waveCompleteRef.current = false; intro.waveComplete = false;
          intro.waveDamage = state.damageCount ?? 0; intro.waveDestroyed = state.destroyed; intro.waveCombo = state.combo.total;
          spawnTimerRef.current = 0;
          attackCooldownRef.current = 0;
          state.shots = [];
          state.enemyShots = [];
        }
        const previousPhase = state.phase;
        if (state.encounter === "boss-intro") {
          if (sectionElapsedRef.current >= BOSS_WARNING_MS) state.encounter = "boss-fight";
          state.phase = state.encounter === "boss-fight" ? "ATTACK_CYCLE" : "SECTOR_INTRO";
        } else if (state.encounter === "boss-fight") {
          state.phase = "ATTACK_CYCLE";
        } else if (state.encounter === "boss-clear") {
          state.phase = "SECTOR_CLEAR";
        } else {
          state.phase = bonus
            ? sectionPhase({ introMs: sectionElapsedRef.current, spawned: bonusIndexRef.current, total: BONUS_TARGET_COUNT, alive: state.bonusTargets.length, ready: state.bonusTargets.length, returning: false, attacking: false })
            : sectionPhase({ introMs: sectionElapsedRef.current + SECTION_INTRO_MS - timing.introMs, spawned: formationIndexRef.current, total: (sectionSlotsRef.current ?? slots).length, alive: state.asteroids.length, ready: state.asteroids.filter(asteroid => asteroid.entryElapsed >= asteroid.entryDuration && (asteroid.formationElapsed >= asteroid.formationDuration || asteroid.attackPattern !== null)).length, returning: state.asteroids.some(asteroid => asteroid.attackPattern !== null && asteroid.attackElapsed >= attackTime(asteroid)), attacking: state.asteroids.some(asteroid => asteroid.attackPattern !== null) });
        }
        if (state.encounter === "normal" && state.phase === "SECTOR_CLEAR" && previousPhase !== "SECTOR_CLEAR") {
          if (rulesVersionRef.current === 2) state.score += GROUP_CLEAR_POINTS;
          const link = appendSectionBlock(state.chainBlocks, state.sector);
          state.chainBlocks = link.blocks;
          creditReward(state, link.shards);
          state.chainResult = link.linked ? "CHAIN COMPLETE" : "BLOCK LINKED";
          saveReward(progress => ({ progress: awardBlock(progress, campaignLevel(state.sector), sectorInChapter(state.sector)), notice: "" }), { kind: "block", level: campaignLevel(state.sector), stage: state.sector });
          if (link.linked) state.rewardNotice = saveReward(progress => {
            const result = awardChain(progress, campaignLevel(state.sector));
            return { progress: result.progress, notice: result.milestone ? `Chain milestones · ${result.milestone} · Chains` : "" };
          }, { kind: "chain", level: campaignLevel(state.sector), stage: state.sector });
        }
        if (bonus && state.phase === "SECTOR_CLEAR" && previousPhase !== "SECTOR_CLEAR") {
          if (ownerDiagnostics) recordOwnerResourceSnapshot('resource-bonus-clear');
          const reward = bonusReward(state.bonusHits, state.sector);
          const chainShards = bonusChainReward(state.chainBlocks, state.bonusHits, state.sector);
          const recoveredHeart = bonusHeartReward(state.bonusHits, state.hearts, state.maxHearts);
          state.bonusResult = `${reward.label} · +${reward.shards} BONUS SHARDS${chainShards ? ` · +${chainShards} CHAIN SHARDS` : ""}${recoveredHeart ? " · +1 HEART" : ""}${reward.powerUps.length ? ` · ${reward.powerUps.map(() => "SHIELD").join(" + ")}` : ""}`;
          state.score += reward.points;
          creditReward(state, reward.shards + chainShards);
          state.hearts += recoveredHeart;
          for (const power of reward.powerUps) {
            Object.assign(state, activateCollectedPower(state, power));
          }
          if (reward.powerUps.length || recoveredHeart) soundRef.current?.play("pickup");
          state.rewardNotice = saveReward(progress => {
            const result = awardBonusMedal(progress, campaignLevel(state.sector), state.bonusHits);
            return { progress: result.progress, notice: result.improved && result.medal ? `Bonus medals · ${result.medal}` : "" };
          }, { kind: "bonus", level: campaignLevel(state.sector), stage: state.sector, hits: state.bonusHits });
        }
        if (!authenticated && !adminRunRef.current && !scoreRunRef.current && state.score > bestThisDeviceRef.current) {
          bestThisDeviceRef.current = state.score;
          try {
            if (state.score > readRecord(BEST_SCORE_KEY)) window.localStorage.setItem(BEST_SCORE_KEY, String(state.score));
          } catch { reportStorageFailure(); }
        }
        if (scoreRunRef.current && state.score > checkpointScoreRef.current && elapsedRef.current - checkpointAtRef.current >= 30_000) {
          const runId = scoreRunRef.current;
          const score = state.score;
          checkpointAtRef.current = elapsedRef.current;
          checkpointScoreRef.current = score;
          void axiosClient.post("/leaderboard/checkpoint", { runId, score }).catch(() => {
            if (checkpointScoreRef.current === score) checkpointScoreRef.current = 0;
          });
        }
        if (scoreRunRef.current && time - combatCheckpointAtRef.current >= 10_000 && state.hearts > 0 && state.phase !== "SECTOR_CLEAR") {
          combatCheckpointAtRef.current = time;
          void saveCombatRef.current().catch(() => setSaveNotice("Save not confirmed. Pending data will be retried."));
        }
        if (state.phase === "SECTOR_CLEAR") { state.enemyShots = []; state.shots = []; }
        persistGuestShards();
        state.effects = advanceGameEffects(state.effects, time);
        if (state.hearts === 0) {
          state.status = "destroying";
          state.enemyShots = [];
          state.shots = [];
          if (!recordsSavedRef.current) {
            if (!adminRunRef.current && !scoreRunRef.current) saveRecords(state);
            recordsSavedRef.current = true;
            submitScore(state);
          }
          if (gameOverTimerRef.current === null) {
            const delay = Math.max(GAME_OVER_REVEAL_MS, soundRef.current?.playerDestructionRemainingMs ?? 0);
            // An interrupted audio graph cannot leave the destroyed ship on screen indefinitely.
            const deadline = performance.now() + delay + 1_000;
            const reveal = () => {
              gameOverTimerRef.current = null;
              if (stateRef.current.status !== "destroying") return;
              const remaining = Math.min(deadline - performance.now(), soundRef.current?.playerDestructionRemainingMs ?? 0);
              if (remaining > 0) {
                gameOverTimerRef.current = window.setTimeout(reveal, Math.ceil(remaining));
                return;
              }
              stateRef.current.status = "game-over";
              setGame({ ...stateRef.current, effects: [...stateRef.current.effects] });
            };
            gameOverTimerRef.current = window.setTimeout(reveal, Math.ceil(delay));
          }
        }
        forceScene ||= !!(damageTaken || state.phase !== previousPhase || state.status !== "playing");
        if (present) {
          // Keep compact-phone paint backpressure. Substeps never publish
          // intermediate scenes or multiply direct ship DOM writes.
          slowFramesRef.current = width > 700 ? 0 : frameGap > 48
            ? Math.min(12, slowFramesRef.current + 2)
            : Math.max(0, slowFramesRef.current - 1);
          const paintInterval = width > 700 ? 16 : slowFramesRef.current >= 6 ? 50 : 32;
          requestScene = forceScene || time - lastPaintRef.current >= paintInterval;
          performanceProbeRef.current?.pacing({ frameGap, delta: simulatedMs, slowFrames: slowFramesRef.current, paintInterval,
            requested: requestScene, forced: forceScene });
        }
      }
    };
    const step = (time: number) => {
      lastMeasuredFrameRef.current = lastFrameRef.current ? Math.max(0, time - lastFrameRef.current) : 0;
      if (document.hidden) return;
      const state = stateRef.current, wasPlaying = state.status === 'playing';
      const frame = simulationFrame(lastMeasuredFrameRef.current, wasPlaying);
      frameGap = frame.wallMs; simulatedMs = 0; forceScene = false; requestScene = false;
      lastFrameRef.current = time;
      ownerAudioAuditRef.current?.tick({ status: state.status, sector: state.sector, phase: state.phase, encounter: state.encounter,
        adminPreview: adminRunRef.current, documentHidden: document.hidden }, frameGap);
      const probe = performanceProbeRef.current;
      probe?.begin(time, { sector: stateRef.current.sector, flight: flightRef.current, phase: stateRef.current.phase,
        width: fieldSizeRef.current.width, height: fieldSizeRef.current.height,
        encounter: stateRef.current.encounter, status: stateRef.current.status, enemies: stateRef.current.asteroids.length,
        attackers: stateRef.current.asteroids.filter(a => a.attackPattern !== null && a.attackDelay === 0 && a.returnElapsed === 0).length,
        returning: stateRef.current.asteroids.filter(a => a.returnElapsed > 0).length,
        playerShots: stateRef.current.shots.length, enemyShots: stateRef.current.enemyShots.length,
        effects: stateRef.current.effects.length, rocks: stateRef.current.rocks.length,
        rockEffects: stateRef.current.rockEffects.length, pickups: stateRef.current.powerUps.length,
        bossHealth: stateRef.current.boss?.health, liveTurrets: stateRef.current.boss?.turrets.filter(g => g.health > 0).length,
        bossHeartCollected: stateRef.current.bossHeartCollected, clearMs: clearTimerRef.current, hearts: stateRef.current.hearts });
      try {
        for (let index = 0; index < frame.steps; index++) {
          const present = index === frame.steps - 1;
          simulate(present ? time : time - frame.simulatedMs + frame.stepMs * (index + 1), frame.stepMs, present);
        }
        projectilesRef.current?.present(stateRef.current);
        if ((forceScene || requestScene) && !storyRef.current) {
          const current = stateRef.current;
          lastPaintRef.current = time;
          probe?.sceneRequested();
          setGame({ ...current, boss: current.boss ? { ...current.boss } : null, asteroids: [...current.asteroids], bonusTargets: [...current.bonusTargets], effects: [...current.effects], powerUps: [...current.powerUps] });
        }
      } finally {
        if (wasPlaying) probe?.simulationStep(frameGap, simulatedMs);
        probe?.mark('phase-save-and-paint'); probe?.end(time);
      }
      if (diagnosticsRef.current?.due()) diagnosticsRef.current.update(diagnosticContext(), stateRef.current.status === 'playing', false);
    };
    const stop = startGuardedGameLoop({ step,
      fault: (reason, error) => interruptionRef.current(reason, error),
      active: () => stateRef.current.status === 'playing' && !storyRef.current,
      sleepWhenInactive: () => Boolean(storyRef.current) || stateRef.current.status === 'game-over' || (stateRef.current.status !== 'destroying' && stateRef.current.effects.length === 0),
      visible: () => document.visibilityState !== 'hidden',
      now: () => performance.now(),
      requestFrame: requestGameFrame,
      cancelFrame: cancelGameFrame,
      watch: callback => window.setInterval(callback, 500),
      unwatch: id => window.clearInterval(id),
    });
    wakeGameLoopRef.current = stop.wake;
    return () => {
      if (wakeGameLoopRef.current === stop.wake) wakeGameLoopRef.current = null;
      stop();
      if (gameOverTimerRef.current !== null) window.clearTimeout(gameOverTimerRef.current);
      gameOverTimerRef.current = null;
    };
  }, [showRewardCards, diagnosticContext, beginBossSummary, queueStory]);

  const applyPurchasedPower = (power: MissionPower) => {
    const state = stateRef.current;
    if (power === "bomb" || power === "emp") {
      const width = fieldRef.current?.clientWidth || 800;
      const height = fieldRef.current?.clientHeight || 600;
      const now = performance.now();
      state.effects.push({ id: nextIdRef.current++, x: state.player.x * width, y: state.player.y * height, kind: power === "bomb" ? "bomb-wave" : "emp-wave", startedAt: now });
      if (power === "emp") {
        disableEnemyWeapons(state);
      } else {
        state.enemyShots = [];
        const visible = state.asteroids.filter(enemy => enemy.x >= -enemy.radius && enemy.x <= width + enemy.radius && enemy.y >= -enemy.radius && enemy.y <= height + enemy.radius);
        for (const enemy of visible) {
          state.score += enemy.points;
          creditComboDefeat(state, enemy.reward, elapsedRef.current);
          state.effects.push({ id: nextIdRef.current++, x: enemy.x, y: enemy.y, kind: "explosion", startedAt: now, sprite: enemy.sprite, debrisSize: enemy.radius * 2, shipClass: enemy.shipClass, debrisColor: enemy.color, debrisRotation: enemy.rotation });
        }
        if (visible.length) gameHaptics.explosion();
        const destroyedIds = new Set(visible.map(enemy => enemy.id));
        state.asteroids = state.asteroids.filter(enemy => !destroyedIds.has(enemy.id));
        if (state.boss && state.encounter === "boss-fight") {
          const blast = detonateBossBomb(state.boss, now);
          for (const impact of blast.impacts) {
            const position = gunPosition(state.boss, bossWeapons[state.boss.config.id - 1][impact.index]);
            state.effects.push({ id: nextIdRef.current++, ...position, kind: impact.destroyed ? "turret-burst" : "turret-hit", startedAt: now, turretBonus: impact.bonus || undefined });
            state.score += impact.bonus;
          }
          if (blast.impacts.length) gameHaptics.explosion();
        }
        attackCooldownRef.current = 0;
      }
    } else if (power === "shield") {
      state.purchasedShieldMs = START_POWER_DURATION_MS.shield;
      state.shieldActive = true;
    } else {
      Object.assign(state, applyPowerUp(state, power, START_POWER_DURATION_MS[power]));
      if (power === "overdrive") state.overdriveTotalMs = START_POWER_DURATION_MS.overdrive;
      if (power === "rapid") state.rapidFireTotalMs = START_POWER_DURATION_MS.rapid;
    }
    if (state.pendingStartPower === power) state.pendingStartPower = null;
    persistGuestShards();
    soundRef.current?.play(power === "bomb" ? "nova" : power === "emp" ? "emp" : power === "overdrive" ? "boost" : "pickup");
    setGame({ ...state });
  };
  const powerActive = (state: GameState, power: MissionPower) => power === 'shield' ? state.purchasedShieldMs > 0
    : power === 'overdrive' ? state.overdriveMs > 0 : power === 'rapid' ? state.rapidFireMs > 0 : power === 'emp' && state.empMs > 0;
  const activateStartPower = () => {
    const state = stateRef.current, power = state.pendingStartPower;
    if (state.status === 'playing' && power && !powerActive(state, power)) applyPurchasedPower(power);
  };
  const canUseMissionPowers = (state: GameState) => state.status === 'playing' && state.hearts > 0
    && state.encounter !== 'bonus' && state.encounter !== 'boss-clear' && state.phase !== 'SECTOR_CLEAR'
    && !rewardCardsRef.current.length && !document.hidden;
  const hasPowerTargets = (state: GameState) => state.encounter === 'boss-fight' || state.asteroids.length > 0;
  const canUseBomb = (state: GameState) => state.enemyShots.length > 0 || state.encounter === 'boss-fight'
    || state.asteroids.some(enemy => enemy.x >= -enemy.radius && enemy.x <= fieldSizeRef.current.width + enemy.radius
      && enemy.y >= -enemy.radius && enemy.y <= fieldSizeRef.current.height + enemy.radius);
  usePowerRef.current = power => {
    const state = stateRef.current;
    const usable = () => canUseMissionPowers(state) && !powerActive(state, power)
      && (power !== 'bomb' || canUseBomb(state)) && (power !== 'emp' || hasPowerTargets(state));
    if (pointerRef.current !== null || !usable()) return;
    if (state.pendingStartPower === power) {
      applyPurchasedPower(power);
      void saveCombatRef.current().catch(() => setSaveNotice("Save not confirmed. Pending data will be retried."));
      return;
    }
    const runId = scoreRunRef.current;
    void claimMissionPower(power).then(activation => {
      if (!activation || scoreRunRef.current !== runId || stateRef.current !== state || !usable()) return;
      if (!applyMissionPowerClaim(activation, () => applyPurchasedPower(power))) return;
      void saveCombatRef.current().catch(() => setSaveNotice("Save not confirmed. Pending data will be retried."));
    }).catch(() => {});
  };
  const weaponNames = ["", t("Standard"), t("Twin"), t("Rapid"), t("Triple"), t("Plasma")];
  const resumeWeaponSelection = () => {
    if (weaponShopPaymentBusy || bossSummaryRef.current && !bossSummaryRef.current.accepted) return;
    unlockAudioForResume(); clearControls();
    const state = stateRef.current;
    setWeaponCountdownStep(weaponResumeStepMs(weaponMenuOpen && !technicalPause, state.weaponSource,
      state.weaponSource === 'pickup' ? state.pickupWeaponMs : state.paidWeaponMs));
    setTechnicalPause(false); setWeaponMenuOpen(false); setWeaponCountdown(3);
  };
  const closeHomePrompt = () => {
    setHomePrompt(false);
    if (homePromptWasPlayingRef.current) resumeWeaponSelection();
  };
  const pauseVisible = game.status === "paused" && !bossSummary && !rewardCards.length && !weaponMenuOpen && weaponCountdown === null;
  // A failed server submission can only survive navigation if this exact
  // score is still backed up. Otherwise keep the retry and its queue alive.
  const holdResult = accountRun && (scoreSync === "saving" || scoreSync === "failed")
    && !saveQueueRef.current?.hasDurableScore();
  useModalNavigation(holdResult ? "unsaved-result" : homePrompt ? "leave" : weaponMenuOpen ? "weapons" : pauseVisible ? "pause" : null, () => {
    if (holdResult) return;
    if (pauseLeaving || saveRetrying || weaponBusy || weaponShopPaymentBusy || activationRef.current) return;
    if (homePrompt) closeHomePrompt();
    else resumeWeaponSelection();
  });
  const openWeaponSelection = () => {
    if (bossSummaryRef.current && !bossSummaryRef.current.accepted) return;
    if (stateRef.current.status !== 'playing' && stateRef.current.status !== 'paused') return;
    stateRef.current.status = 'paused';
    weaponSpentRef.current = null; setWeaponSpent(null);
    musicRef.current?.pause();
    clearControls();
    setWeaponMenuOpen(true); setWeaponError(''); setGame({ ...stateRef.current });

  };
  const selectWeaponLevel = async (level: number, automatic = false, pickup = false) => {
    const state = stateRef.current, runId = scoreRunRef.current;
    const current = () => weaponMountedRef.current && stateRef.current === state && scoreRunRef.current === runId;
    if ((!automatic && (state.status !== 'paused' || !weaponMenuOpen)) || (automatic && state.status !== 'playing') || weaponBusyRef.current || weaponCountdown !== null) { if (automatic) reloadPendingRef.current = false; return; }
    if (pickup && state.pickupWeaponMs <= 0) return;
    if (ownerDiagnostics) sessionDiagnostic('weapon', { operation: automatic ? 'automatic-reload' : 'manual-selection', level,
      weaponSource: state.weaponSource });
    const previousSelection = { source: state.weaponSource, level: state.weaponLevel };
    let remaining = level === 1 ? 0 : state.weaponTimers[level] ?? 0;
    if (activationRef.current || (!pickup && level > 1 && remaining <= 0 && !adminRunRef.current)) {
      if (!accountRun || !scoreRunRef.current) return;
      weaponBusyRef.current = true; setWeaponBusy(true); setWeaponError('');
      try {
        const confirm = async (activation: { level: number; id: string }) => {
          const request = () => axiosClient.post<{ remainingMs: number; weaponStock: Record<string, number> }>('/hangar/weapon/activate', { runId, level: activation.level, requestId: activation.id }, { timeout: 12000 });
          let confirmation;
          try { confirmation = await request(); }
          catch (error) {
            if (!current()) return false;
            const response = (error as { response?: { status?: number; data?: { error?: string } } }).response;
            if (response?.status !== 409 || response.data?.error !== 'save_before_activation'
              || !['playing', 'paused'].includes(state.status) || state.phase === 'SECTOR_CLEAR' || state.hearts === 0) throw error;
            // A queued stage reward can replace the checkpoint while the first
            // save drains. This explicit rejection confirms no charge was granted.
            // Save the current stage, then retry once with the same receipt.
            activationRef.current = null;
            await saveCombat();
            if (!current()) return false;
            activationRef.current = activation;
            confirmation = await request();
          }
          const { data } = confirmation;
          if (!current()) return false;
          if (!Number.isFinite(data.remainingMs) || data.remainingMs < 0 || !data.weaponStock || typeof data.weaponStock !== 'object') throw new Error('Invalid activation confirmation');
          state.weaponTimers[activation.level] = data.remainingMs;
          stockRef.current = data.weaponStock; setWeaponStock(data.weaponStock);
          if (!state.unlockedWeapons.includes(activation.level)) state.unlockedWeapons.push(activation.level);
          activationRef.current = null;
          if (data.remainingMs > 0 && ['playing', 'paused'].includes(state.status) && state.hearts > 0) {
            confirmedReloadRef.current = { level: activation.level, remainingMs: 6000 };
            setConfirmedReload(activation.level);
          }
          return true;
        };
        // Resolve the old receipt before honoring any new choice. No stale
        // checkpoint or new request id may overwrite an uncertain grant.
        const pending = activationRef.current;
        if (pending && !await confirm(pending)) return;
        if (!pickup && level > 1 && (state.weaponTimers[level] ?? 0) <= 0 && pending?.level !== level) {
          await saveCombat();
          if (!current()) return;
          activationRef.current = { level, id: crypto.randomUUID() };
          if (!await confirm(activationRef.current)) return;
        }
        remaining = level === 1 ? 0 : state.weaponTimers[level] ?? 0;
        if (automatic) {
          updateWeaponReloadNotice(weaponSpentRef.current, level, remaining > 0 ? 'complete' : 'failed');
          setWeaponSpent(weaponSpentRef.current ? { ...weaponSpentRef.current } : null);
        }
      } catch (error) {
        if (!current()) return;
        const status = (error as { response?: { status?: number } }).response?.status;
        if (status && status >= 400 && status < 500) activationRef.current = null;
        if (automatic) {
          updateWeaponReloadNotice(weaponSpentRef.current, level, 'failed');
          setWeaponSpent(weaponSpentRef.current ? { ...weaponSpentRef.current } : null);
        }
        setWeaponError('Not confirmed. Retry the same weapon.');
        return;
      } finally { if (current()) { weaponBusyRef.current = false; setWeaponBusy(false); reloadPendingRef.current = false; } }
    } else if (!pickup && level > 1 && remaining <= 0 && adminRunRef.current) {
      remaining = PURCHASED_WEAPON_DURATION_MS; state.weaponTimers[level] = remaining;
    }
    setWeaponError('');
    if (!automatic) {
      manualWeaponChoiceRef.current++;
      automaticStartRunRef.current = runId;
    }
    // A collected pickup or a manual selection can take over while the server confirms the charge.
    if (!automatic || (['playing', 'paused'].includes(state.status) && state.weaponSource === previousSelection.source && state.weaponLevel === previousSelection.level)) {
      if (!pickup && level > 1) { state.paidWeaponLevel = level; state.paidWeaponMs = remaining; }
      state.weaponSource = pickup ? 'pickup' : level === 1 ? 'standard' : 'paid';
    }
    syncSelectedWeapon(state);
    setGame({ ...state, weaponTimers: [...state.weaponTimers] });
  };
  reloadRequestRef.current = level => {
    if (!accountRun || !scoreRunRef.current || adminRunRef.current || weaponBusyRef.current || activationRef.current || reloadPendingRef.current) return false;
    reloadPendingRef.current = true;
    soundRef.current?.play('reload');
    void selectWeaponLevel(level, true);
    return true;
  };
  const selectPickupWeapon = async () => {
    const state = stateRef.current;
    if (state.status !== 'paused' || !weaponMenuOpen || weaponBusyRef.current || state.pickupWeaponMs <= 0) return;
    await selectWeaponLevel(state.pickupWeaponLevel, false, true);
  };

  const restart = () => {
    if (storyBriefingsEnabled()) void musicRef.current?.play();
    confirmedReloadRef.current = null; setConfirmedReload(null);
    bossPreparationRef.current++; bossSummaryRef.current = null; setBossSummary(null);
    setBossSummaryPrepared(false); setBossSummaryFailed(false); setBossSummarySaving(false); setBossSummaryContinuing(false);
    bossDestroyPlayedRef.current = false;
    bossVictoryPendingRef.current = false;
    bossVictoryFinishedRef.current = false;
    if (gameOverTimerRef.current !== null) window.clearTimeout(gameOverTimerRef.current);
    gameOverTimerRef.current = null;
    stateRef.current = createInitialState(authenticated);
    weaponSpentRef.current = null; setWeaponSpent(null);
    varietyRef.current = createCombatVariety(); waveCompleteRef.current = false;
    stateRef.current.shardBase = shardBalance(localStorage.getItem(SHARD_BALANCE_KEY));
    guestCreditedShardsRef.current = 0;
    bossLifeRemainingRef.current=0;pendingBossCardRef.current=null;setExtraLifeVisible(false);
    shipStageRef.current = 1;
    setShipStage(1);
    recordsSavedRef.current = false;
    scoreRunRef.current = null;
    inventoryRequestRef.current = null;
    openMissionPowerRun(null);
    stockRef.current = {};
    setWeaponStock(undefined);
    activationRef.current = null;
    weaponBusyRef.current = false;
    setWeaponBusy(false);
    reloadPendingRef.current = false;
    setWeaponError('');
    adminRunRef.current = false;
    setScoreSync("idle");
    setWeaponMenuOpen(false);
    checkpointAtRef.current = 0;
    checkpointScoreRef.current = 0;
    formationIndexRef.current = 0;
    formationStartedRef.current = false;
    flightRef.current = 0;
    formationOffsetRef.current = 0;
    bonusIndexRef.current = 0;
    sectionSlotsRef.current = null;
    bossEscortSlotsRef.current = null;
    bossEscortWaveRef.current = 0;
    bossEscortSpawnedRef.current = 0;
    bossEscortTimerRef.current = 0;
    spawnTimerRef.current = 0;
    sectionElapsedRef.current = 0;
    clearTimerRef.current = 0;
    attackCooldownRef.current = 0;
    elapsedRef.current = 0;
    attackNumberRef.current = 0;
    dropsCreatedRef.current = 0;
    impactCooldownRef.current = 0;
    fireTimerRef.current = 0;
    startRequestRef.current = false;
    saveChoiceRef.current = null;
    startKeyRef.current = crypto.randomUUID();
    saveQueueReadyRef.current = false;
    setResumeOffer(null);
    setSaveNotice("");
    setAccountRun(false);
    setCareerBase(null);
    setRecoveryError(false);
    clearControls();
    setTechnicalPause(false);
    lastPlayerRef.current = stateRef.current.player;
    playerMotionRef.current = idleShipMotion();
    playerMuzzleRef.current = 0;
    bossMuzzleRef.current = 0;
    lastFrameRef.current = 0;
    lastPaintRef.current = 0;
    slowFramesRef.current = 0;
    if (stateRef.current.status === 'playing') queueStory('campaign');
    setGame(stateRef.current);
    if (stateRef.current.status === "loading") void activateLoadout();
  };

  const goHome = () => {
    persistGuestShards();
    if (!recordsSavedRef.current) {
      if (!authenticated && !adminRunRef.current && !scoreRunRef.current) saveRecords(stateRef.current);
      recordsSavedRef.current = true;
      submitScore(stateRef.current);
    }
    leaveGameFullscreen();
    performanceProbeRef.current?.lifecycle('home-intent');
    if (ownerDiagnostics) recordReloadEvent('home-intent');
    navigate(adminRunRef.current ? "/admin" : "/");
  };

  const leaveSavedMission = async () => {
    if (pauseLeaveRef.current || saveRetrying) return;
    if (!accountRun) { goHome(); return; }
    const queue = saveQueueRef.current;
    if (!queue) return;
    pauseLeaveRef.current = true;
    setPauseLeaving(true);
    setSaveNotice("Checking save…");
    try {
      // Preserve the full active fight. Completed transitions have already queued
      // their next-stage snapshot and must not be overwritten by the old stage.
      await queue.recover();
      const runId = scoreRunRef.current;
      if (!runId) throw new Error("No active run");
      await saveCombat();
      await queue.drain();
      await loadAccountSave();
      leaveGameFullscreen();
      performanceProbeRef.current?.lifecycle('saved-exit-intent');
      if (ownerDiagnostics) recordReloadEvent('saved-exit-intent');
      navigate("/");
    } catch {
      setLocalExitAvailable(hasLocalLevelBackup());
      setSaveNotice("Save failed. The game stays paused. Please retry.");
    } finally {
      pauseLeaveRef.current = false;
      setPauseLeaving(false);
    }
  };

  const leaveWithLocalBackup = () => {
    if (!localExitAvailable || pauseLeaveRef.current || saveRetrying) return;
    if (!hasLocalLevelBackup()) {
      setLocalExitAvailable(false);
      setSaveNotice("Save failed. The game stays paused. Please retry.");
      return;
    }
    // Keep the active run and every unconfirmed entry. Start recovers the queue
    // before offering a saved mission; goHome would submit/finish this run.
    leaveGameFullscreen();
    performanceProbeRef.current?.lifecycle('home-intent');
    if (ownerDiagnostics) recordReloadEvent('home-intent');
    navigate("/");
  };

  const totalShards = missionShardTotal(game.shardBase, game.shards);
  const careerScore = accountRun && careerBase !== null && careerBase > 0 ? careerTotal(careerBase, game.score) : null;
  const levelLabel = String(campaignLevel(game.sector));
  const sectorLabel = sectorInChapter(game.sector);
  // Show the active block during formations and the numbered boss during its encounter.
  const hudBlock = game.encounter === "normal" ? sectorLabel : game.chainBlocks;
  const hudBoss = game.encounter.startsWith("boss-") ? campaignLevel(game.sector) : undefined;
  const round = sectionInSector(game.section);
  const fallingBossHull = game.effects.find(effect => effect.kind === "boss-fall" && effect.bossModel);
  const bossHullReady = useHullSourceReady(game.boss?.config.image ?? fallingBossHull?.bossImage);
  const levelComplete = game.encounter === "bonus" && game.phase === "SECTOR_CLEAR";
  const dockOverdrive = testnetMissionPowers && (game.overdriveTotalMs > POWER_UP_DURATION_MS
    || !!powerInventory?.stock.overdrive || powerInventory?.pending?.power === 'overdrive' || game.pendingStartPower === 'overdrive');
  const dockRapid = testnetMissionPowers && (game.rapidFireTotalMs === START_POWER_DURATION_MS.rapid
    || !!powerInventory?.stock.rapid || powerInventory?.pending?.power === 'rapid' || game.pendingStartPower === 'rapid');
  const reinforcementIntro = game.encounter === "normal" && game.phase === "SECTOR_INTRO" && flightRef.current > 0;
  const sectorIntro = game.encounter === "normal" && game.phase === "SECTOR_INTRO" && round === 1 && !reinforcementIntro;
  const levelIntro = sectorIntro && sectorLabel === 1;
  const translateBonusResult = (result: string) => result.split(" · ").slice(1).map(part => {
    const value = part.match(/^\+(\d+) (BONUS SHARDS|CHAIN SHARDS)$/);
    if (value) return `+${value[1]} ${t(value[2] === "BONUS SHARDS" ? "Bonus Shards" : "Chain Shards")}`;
    if (part === "+1 HEART") return `+1 ${t("Heart")}`;
    return part.split(" + ").map(key => t(key)).join(" + ");
  }).join(" · ");
  const transitionHeadline = reinforcementIntro ? t("Reinforcements incoming") : levelComplete
    ? <><b>{t("LEVEL")} {levelLabel}</b><i>{t("COMPLETE")}</i></>
    : levelIntro
      ? `${t("LEVEL")} ${levelLabel}`
      : sectorIntro
        ? `${t("Block")} ${sectorLabel} / ${BLOCKS_PER_CHAIN}`
      : game.encounter === "bonus"
        ? game.phase === "SECTOR_CLEAR" ? t(game.bonusResult.split(" · ")[0]) : t("BONUS CHALLENGE")
        : game.encounter !== "normal"
          ? game.encounter === "boss-clear" ? t("BOSS DEFEATED") : t("WARNING · SECTOR BOSS")
          : game.phase === "SECTOR_CLEAR"
            ? `${t("Block")} ${sectorLabel} ${t("COMPLETE")}`
            : `${t("Block")} ${sectorLabel} / ${BLOCKS_PER_CHAIN}`;
  const transitionDurationMs = game.encounter === "boss-intro" ? BOSS_WARNING_MS
    : game.phase === "SECTOR_CLEAR" ? combatVarietyEnabled && game.encounter === "normal" ? combatTiming(game.sector).clearMs : SECTION_CLEAR_MS
      : SECTION_INTRO_MS;
  const bossDestructionActive = game.encounter === "boss-clear" && clearTimerRef.current < BOSS_FALL_DURATION_MS + 2_500;
  const blockExplosionActive = blockExplosionPending(game);
  const retryAccountSave = async () => {
    const queue = saveQueueRef.current;
    if (!queue || saveRetrying || pauseLeaveRef.current) return;
    setSaveRetrying(true);
    setSaveNotice("Saving game…");
    try {
      await queue.recover();
      setSaveNotice(queue.durable ? "Game saved." : "Game saved. Offline backup unavailable.");
    } catch {
      setSaveNotice("Save not confirmed. Check your connection and sign-in.");
    } finally { setSaveRetrying(false); }
  };
  const scoreSyncStatus = scoreSync !== "idle" && <p role="status">{accountRun
    ? scoreSync === "saving" ? t("Saving game…") : scoreSync === "saved" ? t("Game saved.") : holdResult ? t("Save not confirmed. Check your connection and sign-in.") : t("Save not confirmed. Pending data will be retried.")
    : t(scoreSync === "saving" ? "Saving personal best…" : scoreSync === "saved" ? "Personal best saved." : "Could not sync personal best. Local best is saved.")}
    {accountRun && scoreSync === "failed" && <button className="text-button" type="button" onClick={() => {
      setScoreSync("saving");
      pendingScoreRef.current = saveQueueRef.current?.recover().then(() => {
        setScoreSync("saved"); setSaveNotice("Game saved.");
      }).catch(() => setScoreSync("failed")) ?? null;
    }}>{t("Retry save")}</button>}</p>;

  const briefingBoss = story ? storyScenes[story].boss : undefined;
  const briefingVisible = Boolean(story) && !rewardCards.length;
  const displayedSummary = bossSummary ?? (game.status === 'playing' ? departingSummary : null);
  return (
    <main className="game-shell" data-campaign-opening={story === 'campaign' && !storyReturning}
      data-effects-paused={briefingVisible || game.status === "paused" || game.status === "loading"} onPointerDownCapture={() => { primeCardSound(); if(rewardCardsRef.current.length)return; retryAudio(); }}>
      {story && briefingVisible && <StoryBriefing key={story} scene={story}
        unlocked={briefingBoss !== undefined && (rewardProgressRef.current.bossWins[briefingBoss.id] ?? 0) > 0}
        withAudio={musicEnabled && !ownerAudioDisabled() && musicVolume > 0} volume={musicVolume}
        prepareAudio={prepareStoryAudio}
        onCovered={() => setDepartingSummary(null)}
        onReturn={() => {
          if (storyRef.current !== story) return;
          setDepartingSummary(null);
          fadeMusicAfterStoryRef.current = musicRef.current !== null;
          setGame({ ...stateRef.current });
          setStoryReturning(true);
        }}
        onFinish={() => {
          if (storyRef.current !== story) return;
          storyRef.current = null;
          clearControls();
          lastFrameRef.current = 0;
          backgroundHiddenAtRef.current = 0;
          if (briefingBoss && stateRef.current.encounter === 'boss-intro') soundRef.current?.play('boss');
          setStoryReturning(false);
          setStory(null);
        }} />}
      {rewardCards[0] && <CardReveal reward={rewardCards[0]} remaining={rewardCards.length} onContinue={continueRewardCard}/>}
      {displayedSummary && !rewardCards.length && !homePrompt && <LevelCompletion key={displayedSummary.stage} summary={displayedSummary} name={localizedSectorName(locale, game.sector)} headline={transitionHeadline}
        bonusHits={game.bonusHits} bonus={bonusReward(game.bonusHits, game.sector)} chainShards={bonusChainReward(game.chainBlocks, game.bonusHits, game.sector)}
        bonusHeart={game.bonusResult.includes(' · +1 HEART')}
        saveDestination={accountRun ? 'account' : adminRunRef.current ? 'test' : 'device'}
        deviceSaved={guestCreditedShardsRef.current >= displayedSummary.shards} prepared={bossSummaryPrepared}
        saving={bossSummarySaving} failed={bossSummaryFailed} continuing={bossSummaryContinuing} departing={bossSummary === null} failureMessage={bossSummaryFailure}
        onRetry={() => { if (bossSummaryContinueFailed) void continueBossSummary(true); else void prepareBossSummary(true); }} onContinue={() => { void continueBossSummary(); }} />}
      {extraLifeVisible&&<div className={`boss-extra-life${game.bossHeartShards ? " boss-shard-reward" : ""}`} role="status" aria-live="polite"><strong>{t(game.bossHeartShards ? 'FULL HEARTS' : 'HEART RESTORED')}</strong><span>{game.bossHeartShards ? `+${game.bossHeartShards} ◆` : '+1 ♥'}</span></div>}
      <div ref={fieldRef} className="game-field" inert={briefingVisible} onContextMenu={event => event.preventDefault()} onDoubleClick={event => event.preventDefault()} onDragStart={event => event.preventDefault()}>
        <GameSceneBoundary onError={error => interruptionRef.current('render-error', error)} fallback={retry => <div className="game-overlay"><div className="game-modal" role="alert"><h1>{t('MISSION PAUSED')}</h1><p>{t("The mission was paused after a technical interruption. Try Resume to continue.")}{shipSaveNetwork === 'testnet' && <PauseCode reason="render-error" />}</p><button type="button" className="button button-primary" onClick={retry}>{t('Try again')}</button></div></div>}>
        <Starfield sector={game.sector} player={game.player} paused={briefingVisible || game.status !== "playing"} showNebula={game.encounter === "boss-fight"} />
        <SectorBackdrop sector={game.sector} player={game.player} paused={briefingVisible || game.status !== "playing"} />
        <header ref={hudRef} className="game-hud">
          <div className="hud-actions"><button className="game-control home-control" type="button" disabled={holdResult || weaponBusy || rewardCards.length > 0 || weaponMenuOpen || weaponCountdown !== null || game.status === "loading" || game.status === "destroying"} onClick={() => { if (game.status === "game-over" || game.status === "victory") { goHome(); return; } homePromptWasPlayingRef.current = stateRef.current.status === "playing"; stateRef.current.status = "paused"; clearControls();
        musicRef.current?.pause(); void saveCombat().catch(() => setSaveNotice("Save not confirmed. Pending data will be retried.")); setGame({ ...stateRef.current }); setHomePrompt(true); }} aria-label={t("Go home")}><CockpitIcon kind="home" /></button></div>
          <GameHudStats hearts={game.hearts} heartsHit={game.effects.some(effect => effect.target === "player" && effect.kind === "player-crash")} levelLabel={levelLabel} shards={totalShards} score={game.score} careerScore={careerScore} block={hudBlock} bossNumber={hudBoss} locale={locale}/>
          <button className="game-control pause-control" type="button" disabled={Boolean(bossSummary) || weaponBusy || rewardCards.length > 0 || weaponMenuOpen || weaponCountdown !== null || pauseLeaving || game.status === "loading" || game.status === "destroying" || game.status === "game-over" || game.status === "victory"} onClick={() => { if (pauseLeaveRef.current) return; if (game.status === "paused") { resumeWeaponSelection(); return; } stateRef.current.status = "paused"; clearControls(); musicRef.current?.pause(); void saveCombat().catch(() => setSaveNotice("Save not confirmed. Pending data will be retried.")); setGame({ ...stateRef.current }); }} aria-label={t(game.status === "paused" ? "Resume" : "Pause")}><CockpitIcon kind={game.status === "paused" ? "play" : "pause"} /></button>
        </header>
        <div className="game-label">{adminRunRef.current && <strong>{t("Admin center")} · </strong>}{t("LEVEL")} {levelLabel} <span>· <strong className="game-region-name">{localizedSectorName(locale, game.sector)}</strong> · {game.encounter === "normal" ? `${t("Block")} ${sectorLabel}/${BLOCKS_PER_CHAIN}` : game.encounter === "bonus" ? t("BONUS CHALLENGE") : t("CORE WARDEN")}</span></div>
        {game.encounter === "normal" && <span className="flight-indicator" style={{ top: visibleTopRef.current + 25 }}>{t("Group {current}/{total}", { current: flightRef.current + 1, total: blockFlights(game.sector, rulesVersionRef.current).length })}</span>}
        {reinforcementIntro && (game.status === "playing" || game.status === "paused") && <div key={`${game.section}:${game.phase}`} className="reinforcement-notice readable-reinforcement" style={{ "--transition-duration": `${reinforcementIntroMs()}ms` } as CSSProperties} role="status">{t("Reinforcements incoming")}</div>}
        {game.encounter === "bonus" && game.phase !== "SECTOR_CLEAR" && <div className="bonus-counter" aria-live="polite">{t("BONUS TARGETS")} {game.bonusHits} / {BONUS_TARGET_COUNT} · {t("NO ENEMY FIRE")}</div>}
        {game.encounter === 'boss-clear' && !game.bossHeartCollected && clearTimerRef.current >= BOSS_CLEAR_DURATION_MS && <div className={`boss-heart-pickup${game.hearts >= game.maxHearts ? " boss-shard-pickup" : ""}`} role="status" aria-label={t(game.hearts >= game.maxHearts ? 'Collect the Shards to start the bonus round.' : 'Collect the heart to start the bonus round.')} style={{left: `${BOSS_HEART_POSITION.x * 100}%`, top: `${BOSS_HEART_POSITION.y * 100}%`}}>
          <span className="boss-heart-orb" aria-hidden="true"><span className="power-preview-orbit"><i>{game.hearts >= game.maxHearts ? <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 21 12 12 22 3 12Z" /><path className="boss-shard-facets" d="m12 2-4 10 4 10 4-10ZM3 12h18" /></svg> : <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21.2 3.4 13.1C-1.1 8.8 5.3 1.7 10.2 5.9L12 7.5l1.8-1.6c4.9-4.2 11.3 2.9 6.8 7.2L12 21.2Z" /></svg>}</i></span></span>
          <small>{game.hearts >= game.maxHearts ? `+${BOSS_FULL_HEART_SHARDS} ◆` : '+1 ♥'} · {t(game.hearts >= game.maxHearts ? 'Collect the Shards to start the bonus round.' : 'Collect the heart to start the bonus round.')}</small>
        </div>}
        
        {game.status === "loading" && <div className="game-overlay"><div className="game-modal mission-start-modal">
          <h1>{resumeOffer ? <><span className="desktop-menu-only">{t("Account save")}</span><span className="mobile-menu-only">{t(confirmNewRun ? "Start from the beginning?" : "Your mission")}</span></> : startError ? t("Start not confirmed") : t('Preparing mission')}</h1>
          <p>{(startError && t(startError)) || (resumeOffer ? t("Combat progress is saved to your Pi account. Older saves resume at the last completed Block.") : t('Checking your saved hangar loadout.'))}</p>
          {!resumeOffer && !startError && <LoadingStripes />}
          {resumeOffer && !confirmNewRun && <>
            {resumeOffer.mission && <><p className="desktop-menu-only">{t("Resume at section {section} · {phase} · {lives} · {score} points.", { section: resumeOffer.mission.sector, phase: t(resumeOffer.mission.phase === "normal" ? "Block" : resumeOffer.mission.phase === "boss" ? "Boss" : "Bonus round"), lives: lives(resumeOffer.mission.snapshot.hearts), score: resumeOffer.mission.snapshot.score })}</p><div className="mobile-menu-only mission-resume-summary"><strong>{localizedSectorName(locale, resumeOffer.mission.sector)}</strong><p>{t("Level")} {campaignLevel(resumeOffer.mission.sector)} · {resumeOffer.mission.phase === "normal" ? `${t("Block")} ${sectorInChapter(resumeOffer.mission.sector)}/9` : resumeOffer.mission.phase === "boss" ? t("Boss") : t("Bonus round")} · {lives(resumeOffer.mission.snapshot.hearts)}</p><p>{resumeOffer.mission.snapshot.score} {t("Score")} · {resumeOffer.mission.snapshot.shards} {t("Shards")}</p></div></>}
            {resumeOffer.version === 0 && <p>{t("You can import local Shards and Standard ships once, before your first account game. Pi purchases and records are excluded. Otherwise, local items stay on this device.")}</p>}
            <div className="modal-actions">
              {resumeOffer.mission && <button type="button" className="button button-primary" onClick={resumeSavedMission}>{t("Resume")}</button>}
              <button type="button" className="button button-secondary" onClick={() => { if (resumeOffer.mission && window.matchMedia("(max-width: 600px)").matches) { setConfirmNewRun(true); return; } saveChoiceRef.current = "new"; setResumeOffer(null); void activateLoadout(); }}>{resumeOffer.mission ? <><span className="desktop-menu-only">{t("New game – replace saved run")}</span><span className="mobile-menu-only">{t("New game")}</span></> : t("Start with account inventory")}</button>
              {resumeOffer.version === 0 && <button type="button" className="button button-secondary" onClick={() => { startRequestRef.current = true; void mutateAccountInventory(resumeOffer, { action: "import", confirm: true, ...localInventory() }).then(() => { startRequestRef.current = false; saveChoiceRef.current = "new"; setResumeOffer(null); void activateLoadout(); }).catch(() => { startRequestRef.current = false; setStartError("Import not confirmed. Check your account inventory in the hangar."); }); }}>{t("Import local inventory and start")}</button>}
            </div>
          </>}
          {resumeOffer && confirmNewRun && <div className="new-run-confirmation"><p>{t("Your current mission will be replaced. Your balance and owned ships remain available.")}</p><div className="modal-actions"><button type="button" className="button button-primary" onClick={() => { setConfirmNewRun(false); saveChoiceRef.current = "new"; setResumeOffer(null); void activateLoadout(); }}>{t("Start new game")}</button><button type="button" className="button button-secondary" onClick={() => setConfirmNewRun(false)}>{t("Keep current mission")}</button></div></div>}
          {startError && <div className="modal-actions"><button className="button button-primary" type="button" onClick={() => { setStartError(""); setRecoveryError(false); void activateLoadout(); }}>{t("Try again")}</button>{recoveryError && <button className="button button-secondary" type="button" onClick={() => { if (!saveQueueRef.current?.archive()) { reportStorageFailure(); setStartError("Save failed. Please retry."); return; } saveQueueReadyRef.current = true; setRecoveryError(false); setStartError(""); setSaveNotice("Pending data set aside. Using the confirmed account save."); void activateLoadout(); }}>{t("Use confirmed save")}</button>}</div>}
          {(startError || resumeOffer) && <button className="button button-secondary mission-back-button" type="button" onClick={() => { leaveGameFullscreen(); navigate(sessionStorage.getItem(ADMIN_MODE_KEY) === "1" ? "/admin" : "/"); }}>{t("Back")}</button>}
        </div></div>}
        {!briefingVisible && (game.status === "playing" || game.status === "paused") && !levelComplete && !blockExplosionActive && !extraLifeVisible && !bossDestructionActive && !reinforcementIntro && (game.phase === "SECTOR_INTRO" || game.phase === "SECTOR_CLEAR") && <div key={`${game.section}:${game.encounter}:${game.phase}`} data-encounter={game.encounter} style={{ "--transition-duration": `${transitionDurationMs}ms` } as CSSProperties} className={`sector-banner readable-transition${game.phase === "SECTOR_INTRO" ? " sector-transition" : " sector-clear-message"}${game.encounter === "boss-intro" ? " boss-intro-banner" : ""}${levelIntro ? " level-intro-banner" : ""}${levelComplete ? " level-complete-banner" : ""}`} aria-live="polite">
          <span>{levelComplete || levelIntro ? localizedSectorName(locale, game.sector) : game.encounter === "bonus" ? game.phase === "SECTOR_CLEAR" ? t("BONUS COMPLETE") : `${t("LEVEL")} ${levelLabel} · ${localizedSectorName(locale, game.sector)}` : game.encounter !== "normal" ? `${t("LEVEL")} ${levelLabel} · ${localizedSectorName(locale, game.sector)}` : game.phase === "SECTOR_CLEAR" ? t("BLOCK LINKED") : `${t("LEVEL")} ${levelLabel} · ${localizedSectorName(locale, game.sector)}`}</span>
          <strong>{transitionHeadline}</strong>
          {game.encounter === 'boss-intro' && <small className="boss-callsign">{bossName(Math.ceil(game.sector / 10), locale)}</small>}
          {game.phase === "SECTOR_INTRO" && game.encounter === "bonus" && <small>{t("HIT THE FLYING TARGETS")}</small>}
          {game.phase === "SECTOR_CLEAR" && game.encounter === "normal" && <><small className="chain-result">{t("Block")} {game.chainBlocks}/{BLOCKS_PER_CHAIN} · {t(game.chainResult)}</small><BlockchainProgress blocks={game.chainBlocks} /></>}
          {levelComplete && <><small className="chain-result">{t("Block")} {BLOCKS_PER_CHAIN}/{BLOCKS_PER_CHAIN}</small><small className="chain-saved-label">{t("CHAIN SAVED")}</small><BlockchainProgress blocks={BLOCKS_PER_CHAIN} saved /></>}
          {game.phase === "SECTOR_CLEAR" && game.encounter === "bonus" && <><small className="chain-result">{`${game.bonusHits}/${BONUS_TARGET_COUNT} ${t("BONUS TARGETS")} · ${translateBonusResult(game.bonusResult)}`}</small><small className="crypto-explainer">{t("1 Shard per target. Completion bonus added immediately.")}</small></>}
          {game.phase === "SECTOR_CLEAR" && game.encounter === "bonus" && <small className="combo-summary">{t("Level combo bonus")}: {game.combo.level} × · +{game.combo.level * DOUBLE_KILL_SCORE} {t("Score")} · +{game.combo.level * DOUBLE_KILL_SHARDS} {t("Shards")}</small>}
          {game.phase === "SECTOR_CLEAR" && game.rewardNotice && <small className="reward-unlock" role="status">✦ {game.rewardNotice.split(" · ").map(part => t(part)).join(" · ")}</small>}
        </div>}
        {game.status === "playing" && game.encounter === "normal" && !formationStartedRef.current && (game.phase === "SECTOR_INTRO" || game.phase === "ENTRY" || game.phase === "FORMATION") && <div className="formation-data-stream" aria-hidden="true">{FORMATION_DATA_ROWS.map((row, index) => <div className="formation-data-row" key={index}><span>{row.repeat(4)}</span><span>{row.repeat(4)}</span></div>)}</div>}
        {weaponSpent && !blockExplosionActive && canShowWeaponSpentNotice(weaponSpentRef.current, { status: game.status, encounter: game.encounter, phase: game.phase, enemies: game.asteroids.length, enemyShots: stateRef.current.enemyShots.length, clearRemainingMs: (combatVarietyEnabled ? combatTiming(game.sector).clearMs : SECTION_CLEAR_MS) - clearTimerRef.current }) && <WeaponSpentNotice expiredWeaponName={weaponNames[weaponSpent.level]} onShown={markWeaponSpentShown} />}
        <BossHullView boss={game.encounter === "boss-fight" ? game.boss : null} fall={fallingBossHull} ready={bossHullReady} light={game.bossHullLight} now={performance.now()} fallDurationMs={BOSS_FALL_DURATION_MS} title={`${t("CORE WARDEN")} · ${t("Boss")}`}/>
        {game.bonusTargets.map(target => <div key={target.id} className="asteroid asteroid-small cryptoid bonus-ship cryptoid-boost" style={{ ...alignedSpritePosition(target.x, target.y, target.sprite, 55), width: 55, height: 55, transform: "translate(-50%, -50%)", "--flame-length": `${engineFlamePercent(target.visualMotion?.thrust ?? 0)}%` } as CSSProperties}><GameShipVisual sprite={target.sprite} color={target.color} variant="bonus"/></div>)}
        {game.asteroids.map(asteroid => { const sprite = asteroid.sprite; const visualSize = enemyVisualDiameter(asteroid.radius, playerDisplayDiameter, combatVarietyEnabled && asteroid.size === "small"); return <div key={asteroid.id} className={`asteroid asteroid-${asteroid.size} cryptoid${game.empMs > 0 ? " cryptoid-emp" : ""} cryptoid-${asteroid.type} cryptoid-${asteroid.shipClass}${asteroid.hitUntil && asteroid.hitUntil > performance.now() ? " cryptoid-hit" : ""}${asteroid.attackPattern !== null && asteroid.attackDelay > 0 ? " asteroid-preparing" : ""}${asteroid.cloaked ? " cryptoid-cloaked" : ""}${cryptoidMotionClass(asteroid)}`} data-phase-label={asteroid.cloaked ? t("PHASED") : undefined} title={`${cryptoidDisplayName[asteroid.type]} · ${t(({ light: "Light", medium: "Medium", heavy: "Heavy", elite: "Elite" })[asteroid.shipClass])} · ${asteroid.faction}`} style={{ ...alignedSpritePosition(asteroid.x, asteroid.y, sprite, visualSize), width: visualSize, height: visualSize, transform: "translate(-50%, -50%)", ...shipHullStyle(sprite, true), ...enemyHealthClearance(sprite), "--visual-bank": `${asteroid.visualMotion?.bank ?? 0}deg`, "--flame-length": `${engineFlamePercent(asteroid.visualMotion?.thrust ?? 0, asteroid.returnElapsed > 0 ? "return" : asteroid.entryElapsed < asteroid.entryDuration ? "launch" : asteroid.attackPattern !== null && asteroid.attackDelay <= 0 ? "boost" : "idle")}%`, "--hull-light": asteroid.hullLight ?? 0 } as CSSProperties}><GameShipVisual sprite={sprite} color={asteroid.color} variant="enemy" sites={asteroid.hullFires} hit={asteroid.hit}/>{enemyMuzzleOffsets(asteroid.muzzleBarrels ?? 1, asteroid.radius).map((offset, barrel) => <i key={`muzzle-${barrel}`} className="enemy-muzzle-flash" style={{ left: `calc(50% + ${offset}px)`, top: `calc(50% + ${asteroid.radius * .4}px)`, opacity: asteroid.muzzleAt ? Math.max(0, 1 - (performance.now() - asteroid.muzzleAt) / 100) : 0 }} aria-hidden="true" />)}<span className="health-bar" data-critical={asteroid.health / asteroid.maxHealth <= .3} role="progressbar" aria-label={t("Enemy hull")} aria-valuenow={Math.ceil(asteroid.health / asteroid.maxHealth * 100)} aria-valuemin={0} aria-valuemax={100}><b style={{ width: `${asteroid.health / asteroid.maxHealth * 100}%` }} /></span></div>; })}
        {game.powerUps.map(pickup => {
          const pickupLabel = `${t(powerUpNames[pickup.type])} · ${t(powerUpDescriptions[pickup.type])}`;
          return <div key={pickup.id} className={`power-up power-up-${pickup.type}`} role="img" aria-label={pickupLabel} title={pickupLabel} style={{ left: pickup.x, top: pickup.y }}><span aria-hidden="true">{powerUpSymbols[pickup.type]}</span></div>;
        })}
        {game.combo.remainingMs > 0 && game.status === "playing" && !blockExplosionActive && <div key={`combo-${game.combo.total}`} className={`combo-notice${game.pickupNotice ? " combo-with-pickup" : ""}`} role="status"><b>{t("DOUBLE KILL")}</b><span>+{DOUBLE_KILL_SCORE} {t("Score")} · +{DOUBLE_KILL_SHARDS} {t("Shards")}</span></div>}
        {game.pickupNotice && game.pickupNotice.type !== "weapon" && game.status === "playing" && !blockExplosionActive && <div key={game.pickupNotice.id} className={`pickup-notice pickup-notice-${game.pickupNotice.type}`} role="status"><b>{powerUpSymbols[game.pickupNotice.type]} {t(powerUpNames[game.pickupNotice.type])}</b><span>{t(pickupEffectLabels[game.pickupNotice.type])}</span></div>}
        <div ref={mountProjectiles} className="projectile-layer" style={{ display: 'contents' }} aria-hidden="true" />
        <CanvasEffectLayer enabled={combatVarietyEnabled}>{game.effects.filter(bossExplosionReady).filter(effect => effect !== fallingBossHull).map(effect => <ImpactEffectView key={effect.id} effect={effect} />)}</CanvasEffectLayer>
        {game.hearts > 0 && <div ref={playerShipRef} className={`player-ship shielded-ship${game.status === "paused" && weaponCountdown === null ? " player-ship-dialog-hidden" : ""}${game.purchasedShieldMs > 0 || (game.shieldActive && game.shieldCharges > 0 && game.shieldMs > 0) ? " player-ship-shield-active" : ""}${game.effects.some(effect => effect.target === "player" && effect.kind === "player-crash") ? " player-ship-respawn" : ""}${game.effects.some(effect => effect.target === "player" && effect.kind === "shield") ? " player-ship-shielded" : ""}`} style={{ left: `${game.player.x * 100}%`, top: `${game.player.y * 100}%`, "--ship-glow": shipSelection.color.glow, "--flame-length": `${engineFlamePercent(game.thrust)}%`, ...shipVisualOffset } as CSSProperties} aria-label={t('Your Cryptoid ship')}><GameShipVisual sprite={shipSelection.skin.sprite} color={shipSelection.color.id} stage={shipStage} variant="player" sites={game.playerHullFires} hit={game.playerHit}/></div>}
        {weaponMenuOpen && <div className={`game-overlay weapon-selection-overlay${readControlHand() === 'right' ? ' weapon-drawer-left' : ' weapon-drawer-right'}`} onPointerDown={event => event.stopPropagation()}>
          <div className="weapon-selection-dialog" role="dialog" aria-modal="true" aria-labelledby="mission-weapon-shop-title">
            <MissionWeaponShop reloadLevel={confirmedReload ?? undefined} autoReload={autoReload} onAutoReload={changeAutoReload} authenticated={accountRun} admin={adminRunRef.current} timers={game.weaponTimers} stock={weaponStock} activeLevel={game.weaponLevel} source={game.weaponSource} pickupLevel={game.pickupWeaponLevel} pickupMs={game.pickupWeaponMs} stage={shipStage} selectionBusy={weaponBusy} pendingLevel={activationRef.current?.level} selectionError={weaponError} onSelect={level => { void selectWeaponLevel(level); }} onPickup={selectPickupWeapon} onClose={resumeWeaponSelection} refreshInventory={refreshWeaponInventory} powerInventory={powerInventory} refreshPowers={refreshMissionPowers} onPaymentBusy={setWeaponShopPaymentBusy} />
          </div>
          <button type="button" className="weapon-drawer-tab" onClick={resumeWeaponSelection} disabled={weaponBusy || weaponShopPaymentBusy} aria-label={t('Back to game')}>{t('Weapons')} <span aria-hidden="true">{readControlHand() === 'right' ? '‹' : '›'}</span></button>
        </div>}
        <div className={`touch-controls touch-controls-${readControlHand()}`}>
          <div className="edge-actions" role="group" aria-label={t('Available equipment')}>
            <div className="weapon-control-wrap" data-source={game.weaponSource}>
              <div className="weapon-slot weapon-slot-main" data-source={game.weaponSource}>

                <button type="button" className="edge-action edge-action-weapon weapon-cycle mission-shop-access" disabled={game.status !== "playing"} onClick={openWeaponSelection} aria-label={`${t("Weapons")} · ${t("Active weapon")}: ${weaponNames[stageWeaponLevel(shipStage, game.weaponLevel)]}, ${t("Weapon level")} ${stageWeaponLevel(shipStage, game.weaponLevel)} / 5. ${t("Tap to choose a weapon and pause. Resume follows a 3–2–1 countdown.")}`}>
                  <span className="mission-access-icon" aria-hidden="true"><svg viewBox="0 0 32 32" fill="currentColor"><path d="M7 10 9 16 7 29 5 16ZM16 1 18.5 9 16 29 13.5 9ZM25 10 27 16 25 29 23 16Z" /></svg></span>
                  <span className="mission-access-label">{t('Weapons')}</span>
                </button>
              </div>
            </div>
            {game.purchasedShieldMs > 0 && !testnetMissionPowers && <div className="shield-control-wrap" data-active="true">
              <TimedRing remainingMs={game.purchasedShieldMs} durationMs={START_POWER_DURATION_MS.shield} />
              <div className="edge-action edge-action-shield shield-active-indicator" role="status" aria-label={`${t("BOUGHT SHIELD")} · ${Math.ceil(game.purchasedShieldMs / 1_000)}s`}>
                <span aria-hidden="true">{powerUpSymbols.shield}</span>
                <small>{t("SHIELD")}</small>
              </div>
            </div>}
            {([
              { type: "shield", remainingMs: game.shieldCharges > 0 ? game.shieldMs : 0, durationMs: POWER_UP_DURATION_MS },
              { type: "overdrive", remainingMs: dockOverdrive ? 0 : game.overdriveMs, durationMs: game.overdriveTotalMs },
              { type: "rapid", remainingMs: dockRapid ? 0 : game.rapidFireMs, durationMs: game.rapidFireTotalMs },
            ] as const).filter(power => power.remainingMs > 0).map(power => <div key={power.type} className={`power-timer power-timer-${power.type}`} role="status" aria-label={t(powerUpNames[power.type])}>
              <TimedRing remainingMs={power.remainingMs} durationMs={power.durationMs} />
              <div className="power-timer-face"><span aria-hidden="true">{powerUpSymbols[power.type]}</span><small>{t(powerUpNames[power.type])}</small></div>
            </div>)}
            {!testnetMissionPowers && game.pendingStartPower && <button type="button" className={`edge-action edge-action-${game.pendingStartPower} edge-action-purchased`} disabled={game.status !== "playing" || (game.pendingStartPower === "shield" && game.purchasedShieldMs > 0) || (game.pendingStartPower === "rapid" && game.rapidFireMs > 0) || (game.pendingStartPower === "overdrive" && game.overdriveMs > 0) || (game.pendingStartPower === "emp" && game.empMs > 0)} aria-label={`${t("Tap to activate")} ${t(powerUpNames[game.pendingStartPower])}`} onClick={activateStartPower}><span aria-hidden="true">{powerUpSymbols[game.pendingStartPower]}</span><small>{t(powerUpNames[game.pendingStartPower])}</small><em>{t("Tap to activate")}</em></button>}
          </div>
        </div>
        {testnetMissionPowers && game.status === 'playing' && <MissionPowerDock hand={readControlHand()} inventory={powerInventory}
          queued={game.pendingStartPower} attempt={powerAttempt} enabled={canUseMissionPowers(game)}
          weaponsUseful={hasPowerTargets(game)} bombUseful={!!(powerInventory?.stock.bomb || powerInventory?.pending?.power === 'bomb' || game.pendingStartPower === 'bomb') && canUseBomb(game)}
          shield={Math.ceil(game.purchasedShieldMs / 1000)} overdrive={dockOverdrive ? Math.ceil(game.overdriveMs / 1000) : 0}
          rapid={dockRapid ? Math.ceil(game.rapidFireMs / 1000) : 0} emp={Math.ceil(game.empMs / 1000)} onUse={onUsePower} />}
        {weaponCountdown !== null && <div className="game-overlay weapon-resume-countdown" role="status" aria-live="polite"><strong>{weaponCountdown}</strong></div>}
        {pauseVisible && !homePrompt && <div className="game-overlay pause-settings-overlay" role="dialog" aria-modal="true" aria-labelledby="pause-settings-title"><div className="game-modal pause-settings-modal">
          <header className="mission-pause-heading">
            <p className="eyebrow">{t('Your mission')}</p>
            <h1 id="pause-settings-title">{t('MISSION PAUSED')}</h1>
            {careerScore !== null && <p className="mission-pause-sector">{t("Career score")} {careerScore.toLocaleString(locale)} · {t("Score")} {game.score.toLocaleString(locale)}</p>}
            <p className="mission-pause-sector">{localizedSectorName(locale, game.sector)} <span>· {t("Level")} {levelLabel} · {game.encounter === "normal" ? `${t("Block")} ${sectorLabel}/${BLOCKS_PER_CHAIN}` : game.encounter === "bonus" ? t("Bonus round") : t("Boss")}</span></p>
          </header>
          {technicalPause && <p role="alert">{t("The mission was paused after a technical interruption. Try Resume to continue.")}
            {shipSaveNetwork === 'testnet' && <PauseCode reason={technicalPause} />}
          </p>}
          <button className="button button-primary pause-resume-button" type="button" disabled={pauseLeaving} onClick={() => { if (!pauseLeaveRef.current) resumeWeaponSelection(); }}>{t("Resume")} <span className="resume-icon"><CockpitIcon kind="play" /></span></button>
          <button className="button button-secondary pause-weapon-shop-button" type="button" disabled={pauseLeaving || saveRetrying} onClick={openWeaponSelection}>{t('Shop & weapons')}</button>
          <SystemSettings compactMobile idPrefix="pause" musicVolume={musicVolume} effectsVolume={effectsVolume} changeMusicVolume={changeMusicVolume} changeEffectsVolume={changeEffectsVolume} onChange={() => { clearControls(); setGame({ ...stateRef.current }); }} />
          {accountRun && saveNotice && <section className="pause-save-status" aria-label={t("Account save")}>
            <h2>{t("Account save")}</h2><p role="status">{t(saveNotice)}</p>
            {(saveRetrying || (saveNotice.startsWith("Save not") || saveNotice.startsWith("Save failed"))) && <button className="button button-secondary" type="button" disabled={saveRetrying || pauseLeaving} onClick={() => { void retryAccountSave(); }}>{saveRetrying ? t("Saving game…") : t("Retry save")}</button>}
            <p>{t("Your enemies, remaining groups, lives, weapons and earned rewards are saved so you can continue this fight.")}</p>
            <button className="button button-secondary" type="button" disabled={saveRetrying || pauseLeaving} onClick={() => { void leaveSavedMission(); }}>{pauseLeaving ? t("Checking save…") : t("Go home")}</button>
          </section>}
          {(!accountRun || !saveNotice) && <button className="button button-secondary pause-exit-button" type="button" onClick={() => {
            homePromptWasPlayingRef.current = false; setHomePrompt(true);
          }}>{t("Go home")}</button>}
          {shipSaveNetwork === 'testnet' && <PauseHistory />}
        </div></div>}
        {(game.status === "game-over" || game.status === "victory") && <div className="game-overlay game-over-overlay">
          <div className="game-modal game-over-modal" data-outcome={game.status} role="dialog" aria-label={t(game.status === "victory" ? "Victory" : "Game Over")}>
            <header className="game-outcome-heading">
              <p className="eyebrow">{t(game.status === "victory" ? "CAMPAIGN COMPLETE" : "MISSION FAILED")}</p>
              <h1>{t(game.status === "victory" ? "Victory" : "Game Over")}</h1>
              {game.status === "victory" && <p>{t("You completed the final bonus challenge.")}</p>}
            </header>
            <div className="game-over-details">
              <dl className="game-outcome-stats">
                {careerScore !== null && <div style={{ gridColumn: "1 / -1" }}><dt>{t("Career score")}</dt><dd>{careerScore.toLocaleString(locale)}</dd></div>}
                <div><dt>{t("Score")}</dt><dd>{game.score.toLocaleString(locale)}</dd></div>
                <div><dt>{t("Destroyed")}</dt><dd>{game.destroyed.toLocaleString(locale)}</dd></div>
                <div><dt>{t("Sector")}</dt><dd>{game.sector.toLocaleString(locale)}</dd></div>
                {game.status === "game-over" && <div><dt>{t("Hearts")}</dt><dd>{game.hearts.toLocaleString(locale)}</dd></div>}
              </dl>
              {game.combo.total > 0 && <p className="combo-summary">{t("Combo bonus")}: {game.combo.total} × · +{game.combo.total * DOUBLE_KILL_SCORE} {t("Score")} · +{game.combo.total * DOUBLE_KILL_SHARDS} {t("Shards")}</p>}
              {scoreSyncStatus}
              <div className="modal-actions"><button className="button button-primary" type="button" disabled={holdResult} onClick={restart}>{t("Play Again")} <span className="resume-icon"><CockpitIcon kind="play" /></span></button><button className="button button-secondary" type="button" disabled={holdResult} onClick={goHome}>{t('Home')}</button></div>
            </div>
          </div>
        </div>}
        {homePrompt && <div className="game-overlay" role="dialog" aria-modal="true" aria-labelledby="leave-mission-title"><div className="game-modal"><p className="eyebrow">{t('LEAVE MISSION?')}</p><h2 id="leave-mission-title">{t('Return to base?')}</h2><p>{accountRun ? localExitAvailable ? t("Server save not confirmed. Pending data stays on this device and will be retried at the next game start.") : t("Your enemies, remaining groups, lives, weapons and earned rewards are saved so you can continue this fight.") : storageLimited() ? t("Local saving is limited. Allow site storage or free up space without deleting game data.") : t('Your current mission will end. Your records will be saved locally.')}</p>{accountRun && !localExitAvailable && <p role="status">{t(saveNotice)}</p>}<div className="modal-actions"><button className="button button-primary" type="button" disabled={pauseLeaving || saveRetrying} onClick={() => { if (localExitAvailable) leaveWithLocalBackup(); else if (accountRun) void leaveSavedMission(); else goHome(); }}>{pauseLeaving ? t("Saving game…") : localExitAvailable ? t('Return home with local backup') : t('Leave game')}</button><button className="button button-secondary" type="button" disabled={pauseLeaving} onClick={closeHomePrompt}>{t('Keep playing')}</button>{accountRun && localExitAvailable && <button className="button button-secondary" type="button" disabled={pauseLeaving || saveRetrying} onClick={() => { void leaveSavedMission(); }}>{t('Retry save')}</button>}</div></div></div>}
        </GameSceneBoundary>
      </div>
    </main>
  );
};

export { BEST_SCORE_KEY, HIGHEST_SECTOR_KEY, TOTAL_DESTROYED_KEY };
function GameEntry() {
  const { authReady, isLoading, authError, signIn, canAdmin, isAuthenticated } = useAuth({ autoSignIn: false });
  // Decide guest/account ownership only after authentication has settled.
  // Once mounted, the mission retains its original owner until it is left.
  return <GameRoute>{authReady && !isLoading && !authError
    ? <GamePage ownerDiagnostics={canAdmin} authenticated={isAuthenticated} />
    : <GameAccessGate pending={!authReady || isLoading} error={authError} onRetry={() => { void signIn(); }} />}</GameRoute>;
}
export default GameEntry;


