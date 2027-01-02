import { readPreference, savePreference } from "../lib/browserStorage.ts";
import { requestGameFrame, cancelGameFrame } from '../lib/frameScheduler';
import ServiceBadge from "../components/ServiceBadge";
import useModalNavigation from "../hooks/useModalNavigation";
import CareerDashboard from "./CareerDashboard";
import FeedbackHub from "./FeedbackHub";
import PilotProfile from "./PilotProfile";
import PilotAvatar, { type Avatar } from "../components/PilotAvatar";
import { bossCardAvailable } from './cardAvailability';
import CardReveal from './CardReveal';
import { availableShipCards, unseenShipCards, type CardReward } from './cardRevealRules';
import { mergeCardReveals, rememberCard, readCardReveals, syncCardReveals } from './cardRevealMemory';
import { primeCardSound } from './cardSound';
import Collection from "./Collection";
import SystemSettings from "./SystemSettings";
import { applySavedDisplaySettings, type SettingsSection } from './displaySettings';
import { useCallback, useEffect, useRef, useState } from "react";
import QuickAccessMenu, { type QuickAction } from "../components/QuickAccessMenu";
import type { GuideTopic } from "./GameGuide";
import { Link, useLocation, useNavigate } from "react-router-dom";
import Header from "../components/Header";
import BlockchainIcon from "../components/BlockchainIcon";
import PiPrice from "../components/PiPrice";
import SignIn from "../components/SignIn";

import { useAuth } from "../hooks/useAuth";
import { accountSelection, loadAccountSave, localInventory, mutateAccountInventory, type AccountSave } from "../lib/accountSave";
import { usePayments } from "../hooks/usePayments";
import { axiosClient, PI_ACCESS_TOKEN_KEY } from "../lib/axiosClient.ts";
import { BEST_SCORE_KEY, HIGHEST_SECTOR_KEY, TOTAL_DESTROYED_KEY } from "../lib/localRecordKeys";
import { buyStandardShip, fleetCount, ownedShipInventoryColor, playerSkins, readShipFleet, selectedShip, shardBalance, shipFactoryPaint, shipSaveNetwork, standardHullAvailable, ADMIN_SHIP_SKIN_KEY, ADMIN_SHIP_STAGE_KEY, ADMIN_START_SECTOR_KEY, SHARD_BALANCE_KEY, SHIP_COLORS_KEY, SHIP_FLEET_KEY, SHIP_OWNED_KEY, SHIP_SKIN_KEY, type ShipFleet } from "./shipFleet";
import { ownedShipStage, selectedShipStage, type ShipStage } from "./shipEvolution";
import { standardHullInventoryColor } from '../../../backend/src/shipLivery.ts';

import FleetShipPanel from "./FleetShipPanel";
import "./shopPurchase.css";
import "../metallic.css";
import { saveGuestShipPurchase } from "./shipFleet";
import TermsDialog from "../components/TermsDialog";
import { shipNftMainnetVisible } from "./shipNftVisibility";
import { hangarCatalog, purchasePrerequisite } from "../../../backend/src/hangarCatalog";
import { piPurchaseAllowed } from "../../../backend/src/paymentPolicy";
import { primeGameAudio } from "./gameAudio";
import { EFFECTS_VOLUME_KEY, MUSIC_STORAGE_KEY, MUSIC_VOLUME_KEY, readEffectsVolume, readMusicVolume, resetAudioVolumeDefaults } from "./musicPreferences";
import { handoffGameMusic, MusicPlayer } from "./musicPlayback";
import CinematicHome from "./CinematicHome";
import GameGuide from "./GameGuide";
import WeaponTutorial from "./WeaponTutorial";
import TestPiPurchase from "./TestPiPurchase";
import WeaponPurchase from './WeaponPurchase';
import WeaponPreview from './WeaponPreview';
import BossPortrait from "./BossPortrait";
import BossDossier from './BossDossier';
import { bossDossierLabel } from './bossLore';
import { bossName } from './bossNames';
import { useLocale } from "../i18n";
import { requestGameFullscreen } from "./gameFullscreen";
import { MAX_DIFFICULTY_LEVEL } from "./levelDifficulty";
import PowerPreview from "./PowerPreview";
import { BOSS_STICKER_COUNT, CHAIN_MILESTONES, emptyRewardProgress, rankForLevel, readRewardProgress, REWARD_PROGRESS_KEY, rewardRank, type RewardProgress } from "./rewardProgress";

type Offer = { id: string; kind: "weapon" | "power" | "armor" | "ship_upgrade"; name: string; description: string; pricePi: number; shipIndex?: number; stage?: 2 | 3 };
type Inventory = { testnetCatalogAccess?: boolean; weaponStock?: Record<string, number>; ownedWeapons: string[]; ownedArmor: string[]; ownedShipUpgrades?: string[]; consumables: { id: string; count: number }[]; equippedWeapon: string | null; selectedPower: string | null };
type Leader = { avatar?: Avatar; rank: number; username: string; score: number; careerScore?: number; bestRun?: { score: number; level: number | null }; runLevel?: number | null; profileLevel?: number; serviceRank: { name: string; symbol: string } };
type PersonalScores = { careerScore: number; bestRun: { score: number; level: number | null } };
type CardRevealQueue = { owner: string; adminMode: boolean; cards: CardReward[] };

const shopTabs = [
  ["hangar", "Hangar", "◇"],
  ["shop", "Shop", "▱"],
  ["weapons", "Weapons", "⌁"],
  ["powers", "Power-ups", "✦"],
  ["progress", "Progress", "↗"],
  ["rewards", "Rewards", "✧"],
  ["leaders", "Top 100", "#"],
] as const;

const adminFleet: ShipFleet = Object.fromEntries(playerSkins.map(skin => [skin.id, { [standardHullInventoryColor]: 1 }]));

const Shop = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { locale, t } = useLocale();
  const entryPanel = location.state?.openCollection === true || location.state?.openQuickMenu === true
    || location.state?.openShopView === "shop" || location.state?.openShopView === "hangar";
  const number = (value: number) => new Intl.NumberFormat(locale).format(value);
  const {
    user, canAdmin, adminMode, setAdminPreview, isAuthenticated, showSignIn, signIn, signOut,
    closeSignIn, requireAuth, isLoading: isAuthLoading, authReady, authError,
  } = useAuth();
  const ownerTestnet = isAuthenticated && canAdmin && !adminMode && shipSaveNetwork === "testnet";
  const piPrice = (amount: number, testnet = false) => <PiPrice amount={amount} locale={locale} testnet={testnet} />;
  const [activePanel, setActivePanel] = useState<"how" | "progress" | null>(null);
  const [systemMenuOpen, setSystemMenuOpen] = useState(false);
  const [quickGroup, setQuickGroup] = useState<string | null>(() => location.state?.openQuickMenu ? "mission" : null);
  const [settingsSection, setSettingsSection] = useState<SettingsSection | undefined>();
  const [guideTopic, setGuideTopic] = useState<GuideTopic>("controls");
  const [guideFromSystem, setGuideFromSystem] = useState(false);
  const [quickTarget, setQuickTarget] = useState<string | null>(null);
  const closeQuickMenu = useCallback(() => setQuickGroup(null), []);
  const [shopView, setShopView] = useState<"hangar" | "shop" | "weapons" | "powers" | "progress" | "rewards" | "leaders" | null>(() => location.state?.openShopView === "shop" ? "shop" : location.state?.openShopView === "hangar" ? "hangar" : null);
  const [termsOpen, setTermsOpen] = useState(false);
  const [newCardQueue, setNewCardQueue] = useState<CardRevealQueue | null>(null);
  const newCards = newCardQueue?.owner === (user?.uid ?? 'guest') && newCardQueue.adminMode === adminMode
    ? newCardQueue.cards : [];
  const [feedbackOpen,setFeedbackOpen]=useState(false);
  const [leaderRefresh,setLeaderRefresh]=useState(0);
  const [pilotOpen,setPilotOpen]=useState<string|null>(null);
  const [collectionOpen, setCollectionOpen] = useState(() => location.state?.openCollection === true);
  const [selectedBoss, setSelectedBoss] = useState<number | null>(null);
  const returnToMenu = () => { setShopView(null); setSystemMenuOpen(false); setActivePanel(null); setTermsOpen(false); setQuickTarget(null); setQuickGroup("mission"); };
  const closeGuide = () => {
    if (guideFromSystem) { setActivePanel(null); setSystemMenuOpen(true); }
    else returnToMenu();
  };
  const [leaders, setLeaders] = useState<Leader[]>([]);
  const [leaderRules, setLeaderRules] = useState<"career" | 1 | 2>("career");
  const [leaderPage, setLeaderPage] = useState(0);
  const [leadersStatus, setLeadersStatus] = useState<"loading" | "ready" | "error">("loading");
  const [personalBest, setPersonalBest] = useState<number | null>(null);
  const [personalScores, setPersonalScores] = useState<PersonalScores | null>(null);
  const leaderboardUserId = user?.uid;
  const [musicEnabled, setMusicEnabled] = useState(() => readPreference(MUSIC_STORAGE_KEY) !== "off");
  const [musicNeedsTap, setMusicNeedsTap] = useState(false);
  const musicEnabledRef = useRef(musicEnabled);
  const [musicVolume, setMusicVolume] = useState(readMusicVolume);
  const [effectsVolume, setEffectsVolume] = useState(readEffectsVolume);
  useEffect(() => { resetAudioVolumeDefaults(); }, []);
  const homeMusicRef = useRef<MusicPlayer | null>(null);
  const musicHandedOffRef = useRef(false);
  const startHomeMusic = useCallback((fromGesture = false) => {
    let music = homeMusicRef.current;
    if (!music || !musicEnabledRef.current || musicHandedOffRef.current || document.hidden || !readMusicVolume()) return;
    if (music.homeNeedsRenewal) {
      music.pause();
      if (!fromGesture) { setMusicNeedsTap(true); return; }
      const next = music.freshPausedPlayer();
      if (!next) { setMusicNeedsTap(true); return; }
      homeMusicRef.current = next;
      music.close();
      music = next;
    }
    const current = music;
    void current.play().then(ok => {
      if (homeMusicRef.current === current && !musicHandedOffRef.current && musicEnabledRef.current && !document.hidden)
        setMusicNeedsTap(current.homeNeedsRenewal || (!ok && !current.playing));
    });
  }, []);
  useEffect(() => {
    homeMusicRef.current = new MusicPlayer("/audio/light-the-void.mp3", readMusicVolume());
    const resumeOnGesture = (event: Event) => {
      if (event.target instanceof Element && event.target.closest(".home-music-toggle")) return;
      startHomeMusic(true);
    };
    document.addEventListener("pointerdown", resumeOnGesture, true);
    document.addEventListener("pointerup", resumeOnGesture, true);
    document.addEventListener("touchend", resumeOnGesture, true);
    document.addEventListener("keydown", resumeOnGesture, true);
    const pauseHome = () => {
      if (!musicHandedOffRef.current && /iPhone|iPad|iPod/.test(navigator.userAgent)) homeMusicRef.current?.pause();
    };
    const resumeWhenVisible = () => { if (document.hidden) pauseHome(); else startHomeMusic(); };
    window.addEventListener("pagehide", pauseHome);
    window.addEventListener("pageshow", resumeWhenVisible);
    document.addEventListener("visibilitychange", resumeWhenVisible);
    startHomeMusic();
    return () => {
      document.removeEventListener("pointerdown", resumeOnGesture, true);
      document.removeEventListener("pointerup", resumeOnGesture, true);
      document.removeEventListener("touchend", resumeOnGesture, true);
      document.removeEventListener("keydown", resumeOnGesture, true);
      window.removeEventListener("pageshow", resumeWhenVisible);
      window.removeEventListener("pagehide", pauseHome);
      document.removeEventListener("visibilitychange", resumeWhenVisible);
      if (!musicHandedOffRef.current) homeMusicRef.current?.close();
      homeMusicRef.current = null;
    };
  }, [startHomeMusic]);
  useEffect(() => { if (homeMusicRef.current) homeMusicRef.current.setVolume(musicVolume); }, [musicVolume]);
  const changeEffectsVolume = (value: number) => {
    savePreference(EFFECTS_VOLUME_KEY, String(value));
    setEffectsVolume(value);
  };
  const changeMusicVolume = (value: number) => {
    savePreference(MUSIC_VOLUME_KEY, String(value));
    setMusicVolume(value);
  };
  const toggleHomeMusic = () => {
    if (musicEnabledRef.current && (musicNeedsTap || homeMusicRef.current?.homeNeedsRenewal)) {
      startHomeMusic(true);
      return;
    }
    const next = !musicEnabledRef.current;
    musicEnabledRef.current = next;
    savePreference(MUSIC_STORAGE_KEY, next ? "on" : "off");
    setMusicEnabled(next);
    if (next) startHomeMusic(true);
    else { homeMusicRef.current?.pause(); setMusicNeedsTap(false); }
  };
  useEffect(() => {
    const sync = () => {
      if (document.hidden || musicHandedOffRef.current) return;
      const music = homeMusicRef.current;
      music?.checkHomeProgress(performance.now());
      setMusicNeedsTap(musicEnabledRef.current && readMusicVolume() > 0 && (!music?.playing || music.homeNeedsRenewal));
    };
    const timer = window.setInterval(sync, 500);
    return () => window.clearInterval(timer);
  }, []);
  const musicLabel = t(musicEnabled && musicVolume > 0 ? musicNeedsTap ? "Tap for music" : "Music on" : "Music off");
  useEffect(() => {
    if (shopView !== "leaders" && shopView !== "progress") return;
    let current = true;
    setPersonalBest(null); setPersonalScores(null);
    if (shopView === "leaders") {
      axiosClient.get<{ leaders: Leader[]; network?: string }>(leaderRules === "career" ? "/leaderboard/top?sort=career" : `/leaderboard/top?rules=${leaderRules}`).then(({ data }) => {
        if (!Array.isArray(data?.leaders) || leaderRules === "career" && (!data.network || data.leaders.some(entry => !Number.isSafeInteger(entry.careerScore) || !entry.bestRun))) throw new Error("Career leaderboard API unavailable");
        if (current) { setLeaders(data.leaders); setLeaderPage(0); setLeadersStatus("ready"); }
      }).catch(() => { if (current) setLeadersStatus("error"); });
    }
    if (leaderboardUserId) axiosClient.get<{ bestScore: number } & PersonalScores>(`/leaderboard/me?rules=${leaderRules === 1 ? 1 : 2}`).then(({ data }) => {
      if (!Number.isSafeInteger(data.careerScore) || !data.bestRun) throw new Error("Career score API unavailable");
      if (current) { setPersonalBest(data.bestScore); setPersonalScores({ careerScore: data.careerScore, bestRun: data.bestRun }); }
    }).catch(() => { if (current) { setPersonalBest(null); setPersonalScores(null); } });
    return () => { current = false; };
  }, [shopView, leaderRules, leaderboardUserId, leaderRefresh]);
  useEffect(applySavedDisplaySettings, []);
  useEffect(() => {
    if (!systemMenuOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === "Escape" && !document.querySelector('dialog[open]')) { setSystemMenuOpen(false); } };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [systemMenuOpen]);
  useEffect(() => {
    if (!shopView) return;
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === "Escape" && !document.querySelector('dialog[open]')) setShopView(null); };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [shopView, leaderRules]);
  const [records] = useState(() => ({ bestScore: Number(readPreference(BEST_SCORE_KEY) || 0), highestSector: Number(readPreference(HIGHEST_SECTOR_KEY) || 0), totalDestroyed: Number(readPreference(TOTAL_DESTROYED_KEY) || 0) }));
  const [rewardProgress, setRewardProgress] = useState<RewardProgress>(emptyRewardProgress);
  const [rewardStatus, setRewardStatus] = useState<"loading" | "ready" | "error">("loading");
  const [rewardOwner, setRewardOwner] = useState<string | null>(null);
  const [rewardNetwork, setRewardNetwork] = useState<"testnet" | "mainnet">(() => window.location.hostname.includes("testnet") ? "testnet" : "mainnet");
  const latestRewardLevel = Math.max(1, ...Object.keys(rewardProgress.linkedBlocks ?? {}).map(Number));
  useEffect(() => { setSelectedBoss(null); }, [shopView, user?.uid]);
  const rewardUserId = user?.uid;
  const bossWins = authReady && rewardStatus === "ready" && rewardOwner === (rewardUserId ?? null) ? rewardProgress.bossWins : {};
  const rewardsVisible = shopView === 'rewards';
  useEffect(() => {
    if (!rewardUserId) {
      setRewardProgress(readRewardProgress(readPreference(REWARD_PROGRESS_KEY)));
      setRewardOwner(null);
      setRewardStatus("ready");
      return;
    }
    let active = true;
    setRewardStatus("loading");
    axiosClient.get<{ progress: RewardProgress; network: "testnet" | "mainnet" }>("/rewards/me")
      .then(({ data }) => { if (active) { setRewardProgress(data.progress); setRewardNetwork(data.network); setRewardOwner(rewardUserId); setRewardStatus("ready"); } })
      .catch(() => { if (active) setRewardStatus("error"); });
    return () => { active = false; };
  }, [rewardUserId, rewardsVisible]);
  const [adminError, setAdminError] = useState("");
  const [startSector, setStartSector] = useState(1);
  const [selected, setSelected] = useState(selectedShip);
  const [shopTarget, setShopTarget] = useState<{ skin: string; stage: ShipStage } | null>(null);
  const [fleet, setFleet] = useState(() => readShipFleet(localStorage.getItem(SHIP_FLEET_KEY), localStorage.getItem(SHIP_OWNED_KEY), localStorage.getItem(SHIP_COLORS_KEY)));
  const [accountState, setAccountState] = useState<{ owner: string; save: AccountSave } | null>(null);
  const [accountError, setAccountError] = useState("");
  const [accountBusy, setAccountBusy] = useState(false);
  const [importConfirmed, setImportConfirmed] = useState(false);
  const account = user && !adminMode && accountState?.owner === user.uid ? accountState.save : null;
  const visibleFleet = adminMode ? adminFleet : account?.fleet ?? fleet;
  const [shards, setShards] = useState(() => shardBalance(localStorage.getItem(SHARD_BALANCE_KEY)));
  const displayedShards = account?.balance ?? shards;
  const displayedRecords = user && !adminMode ? { highestSector: account?.highestSector || 1, totalDestroyed: account?.totalDestroyed || 0 } : records;
  const accountUid = user?.uid;
  const inventoryOwnerRef = useRef(accountUid);
  inventoryOwnerRef.current = accountUid;
  const inventoryRequestVersion = useRef(0);
  const inventoryContextRef = useRef({ owner: accountUid, adminMode, active: false });
  const continueNewCard = () => {
    if (inventoryOwnerRef.current !== accountUid || (user && inventoryContextRef.current.adminMode !== adminMode)) return;
    setNewCardQueue(queue => queue && queue === newCardQueue ? { ...queue, cards: queue.cards.slice(1) } : queue);
  };
  const firstNewCardKey = newCards[0]?.key;
  useEffect(() => {
    if (!firstNewCardKey || adminMode) return;
    const owner = accountUid ?? 'guest';
    rememberCard(owner, firstNewCardKey);
    void syncCardReveals(owner).catch(() => { /* Retried when this account is next loaded. */ });
  }, [firstNewCardKey, accountUid, adminMode]);
  useEffect(() => {
    setAccountBusy(false);
    if (!accountUid || adminMode) return;
    let active = true;
    void loadAccountSave().then(save => {
      if (!active) return;
      setAccountState({ owner: accountUid, save }); setAccountError("");
      mergeCardReveals(accountUid, save.cardReveals || []);
      void syncCardReveals(accountUid).catch(() => {});
      const choice = accountSelection(save); setSelected(choice);
    }).catch(() => { if (active) setAccountError("Save unavailable. Local data is unchanged; account purchases are locked until connected."); });
    return () => { active = false; };
  }, [accountUid, adminMode]);
  const accountCommand = async (command: object) => {
    if (!account || !user || accountBusy) return;
    const owner = user.uid;
    setAccountBusy(true); setAccountError("");
    const applyConfirmed = (save: AccountSave) => {
      if (inventoryOwnerRef.current !== owner) return;
      setAccountState({ owner, save });
      setSelected(accountSelection(save));
      mergeCardReveals(owner, save.cardReveals || []);
      const acquired = availableShipCards(playerSkins, save.fleet, save.usedShipSkins || [], inventory?.ownedShipUpgrades || [], ownerTestnet)
        .filter(card => card.ship && !fleetCount(account.fleet as ShipFleet, card.ship as typeof playerSkins[number]['id']));
      if (acquired.length) setNewCardQueue({ owner, adminMode: false, cards: unseenShipCards(acquired, mergeCardReveals(owner, [])) });
    };
    try {
      const save = await mutateAccountInventory(account, command);
      if (inventoryOwnerRef.current !== owner) return;
      applyConfirmed(save);
      setHangarMessage("Saved to your Pi account.");
    } catch {
      if (inventoryOwnerRef.current !== owner) return;
      setAccountError("Not confirmed. Refresh inventory. Confirmed purchases will not be repeated.");
      // A lost response is not a failed purchase. Reconcile authoritative ownership and
      // equipment together, and present a genuinely new card once after reconciliation.
      try { applyConfirmed(await loadAccountSave()); } catch { /* No local fallback for account balances. */ }
    } finally { if (inventoryOwnerRef.current === owner) setAccountBusy(false); }
  };
  const [hangarMessage, setHangarMessage] = useState<string | { ship: string; status: string; count?: number }>("");
  const hangarMessageText = typeof hangarMessage === "string" ? hangarMessage ? t(hangarMessage) : "" : `${hangarMessage.ship} · ${t(hangarMessage.status)}${hangarMessage.count ? ` ×${hangarMessage.count}` : ""}`;
  const [offers, setOffers] = useState<Offer[]>(() => [...hangarCatalog]);
  const [catalogReady, setCatalogReady] = useState(false);
  const [mainnetReleased, setMainnetReleased] = useState(false);
  const [catalogFailed, setCatalogFailed] = useState(false);
  const [catalogAttempt, setCatalogAttempt] = useState(0);
  const [storedInventory, setInventory] = useState<Inventory | null>(null);
  const inventory = shipSaveNetwork === "testnet" && !user ? null : storedInventory;
  const signOutFromShop = () => {
    // Testnet clears stock on the existing account-change effect, once sign-out is confirmed.
    if (shipSaveNetwork !== "testnet") setInventory(null);
    void signOut();
  };
  const previewShip = selected;
  const adminWeaponStage = adminMode && shopView === "weapons" ? Number(sessionStorage.getItem(ADMIN_SHIP_STAGE_KEY)) : 0;
  const previewStage: ShipStage = adminMode
    ? (adminWeaponStage === 2 || adminWeaponStage === 3 ? adminWeaponStage : 1)
    : selectedShipStage(previewShip.skin.sprite, inventory?.ownedShipUpgrades, account?.shipStage);
  const [loadoutMessage, setLoadoutMessage] = useState("");
  const [shipQuery, setShipQuery] = useState("");
  const [shipFilter, setShipFilter] = useState<"all" | "owned" | "available">("all");
  const standardModelsAvailable = playerSkins.filter(skin => standardHullAvailable(skin.id, shipNftMainnetVisible, ownerTestnet || adminMode)).length;
  const shipSearchOptions = playerSkins.filter(skin => {
    const owned = fleetCount(visibleFleet, skin.id) > 0;
    return (shopView === "shop" || owned) && skin.name.toLocaleLowerCase(locale).includes(shipQuery.trim().toLocaleLowerCase(locale)) &&
      (shopTarget?.skin === skin.id || shipFilter === "all" || (shipFilter === "owned" ? owned : standardHullAvailable(skin.id, shipNftMainnetVisible, ownerTestnet || adminMode)));
  });
  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      const current = selectedShip();
      setSelected(current);
      setInventory(null);
    });
    return () => { active = false; };
  }, [adminMode, user?.uid]);
  useEffect(() => {
    if (shopView !== "shop" || !shopTarget) return;
    const frame = requestGameFrame(() => document.getElementById(`fleet-${shopTarget.skin}`)?.scrollIntoView({ block: "start" }));
    return () => cancelGameFrame(frame);
  }, [shopView, shopTarget]);
  const enterGame = () => {
    if (!authReady || isAuthLoading) return;
    primeCardSound();
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    if (adminMode) sessionStorage.setItem(ADMIN_START_SECTOR_KEY, String(Number.isInteger(startSector) ? Math.min(MAX_DIFFICULTY_LEVEL, Math.max(1, startSector)) : 1));
    else sessionStorage.removeItem(ADMIN_START_SECTOR_KEY);
    if (musicEnabledRef.current && homeMusicRef.current) {
      handoffGameMusic(homeMusicRef.current);
      musicHandedOffRef.current = true;
    }
    primeGameAudio(); requestGameFullscreen(); navigate("/game");
  };

  const purchaseStandard = (previewSkin: typeof playerSkins[number]) => {
    primeCardSound();
    if (adminMode) return;
    if (!standardHullAvailable(previewSkin.id, shipNftMainnetVisible, ownerTestnet)) { setHangarMessage("MAINNET READY"); return; }
    if (user) {
      if (!account) { setAccountError("Account save is loading or unavailable."); return; }
      if (shipSaveNetwork === "testnet" && !sessionStorage.getItem(PI_ACCESS_TOKEN_KEY)) { void signIn(); return; }
      void accountCommand({ action: "buy", skin: previewSkin.id, color: standardHullInventoryColor }); return;
    }
    if (shipNftMainnetVisible) { requireAuth(); return; }
    const currentFleet = readShipFleet(localStorage.getItem(SHIP_FLEET_KEY), localStorage.getItem(SHIP_OWNED_KEY), localStorage.getItem(SHIP_COLORS_KEY));
    const currentBalance = shardBalance(localStorage.getItem(SHARD_BALANCE_KEY));
    setShards(currentBalance);
    const owned = fleetCount(currentFleet, previewSkin.id);
    if (owned) {
      setFleet(currentFleet);
      setHangarMessage({ ship: previewSkin.name, status: "Owned", count: owned });
      return;
    }
    const purchase = buyStandardShip(previewSkin.id, currentFleet, currentBalance);
    if (!purchase) { setHangarMessage("Not enough Shards yet. Earn them by defeating Cryptoids."); return; }
    try { saveGuestShipPurchase(localStorage, previewSkin.id, purchase); }
    catch { setHangarMessage("Could not save loadout. Please retry."); return; }
    setFleet(purchase.fleet);
    setNewCardQueue({ owner: 'guest', adminMode: false, cards: unseenShipCards([{key:`${previewSkin.id}-1`,ship:previewSkin.id,stage:1}],readCardReveals('guest')) });

    setShards(purchase.balance);
    setHangarMessage({ ship: previewSkin.name, status: "Owned", count: fleetCount(purchase.fleet, previewSkin.id) });
  };
  const equipShip = (skin: typeof playerSkins[number], stage: ShipStage) => {
    const inventoryColor = ownedShipInventoryColor(visibleFleet, skin.id);
    if (!inventoryColor) return;
    const color = shipFactoryPaint(skin.id);
    if (adminMode) {
      sessionStorage.setItem(ADMIN_SHIP_SKIN_KEY, skin.id);
      sessionStorage.setItem(ADMIN_SHIP_STAGE_KEY, String(stage));
      setSelected({ skin, color });
      setHangarMessage({ ship: skin.name, status: "Admin center" });
      return;
    }
    if (user) {
      if (!account) { setAccountError("Account save is loading or unavailable."); return; }
      void accountCommand({ action: "select", skin: skin.id, color: inventoryColor, shipStage: stage }); return;
    }
    try { localStorage.setItem(SHIP_SKIN_KEY, skin.id); }
    catch { setHangarMessage("Could not save loadout. Please retry."); return; }
    setSelected({ skin, color });
    setHangarMessage({ ship: skin.name, status: "EQUIPPED" });
  };
  const toggleAdmin = async () => {
    try { await setAdminPreview(!adminMode); setAdminError(""); }
    catch { setAdminError("Could not change admin mode. Sign in again."); }
  };

  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("pi_signin") !== "1") return;
    if (url.searchParams.get("return_to") === "admin") sessionStorage.setItem("cryptoid_pi_return_to", "/admin");
    url.searchParams.delete("pi_signin");
    url.searchParams.delete("return_to");
    history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
    void signIn();
  }, [signIn]);

  const { orderProduct, isLoading, paymentDiagnostic, activeProductId, paymentStatus } = usePayments({
    isAuthenticated, accountId: user?.uid, network: shipSaveNetwork,
    onRequireAuth: requireAuth,
  });
  const refreshInventory = async () => {
    const owner = user?.uid;
    const context = inventoryContextRef.current;
    if (!context.active || context.owner !== owner || context.adminMode !== adminMode) return;
    const version = ++inventoryRequestVersion.current;
    const current = () => context.active && inventoryContextRef.current === context
      && inventoryOwnerRef.current === owner && inventoryRequestVersion.current === version;
    try {
      const { data } = await axiosClient.get<Inventory>("/hangar/inventory");
      if (!Array.isArray(data.ownedWeapons) || !Array.isArray(data.ownedArmor) || !Array.isArray(data.consumables)) throw new Error("Invalid inventory");
      if (!current()) return;

      if(user&&!adminMode&&account&&inventory){
        const before=availableShipCards(playerSkins,account.fleet,account.usedShipSkins||[],inventory?.ownedShipUpgrades||[],ownerTestnet).map(c=>c.key);
        const acquired=availableShipCards(playerSkins,account.fleet,account.usedShipSkins||[],data.ownedShipUpgrades||[],ownerTestnet).filter(c=>!before.includes(c.key));
        if(acquired.length)setNewCardQueue({ owner: user.uid, adminMode: false, cards: unseenShipCards(acquired,readCardReveals(user.uid)) });
      }
      setInventory(data);
    }
    catch { if (current()) setLoadoutMessage('Connect your Pi account to see your saved loadout.'); }
  };
  useEffect(() => {
    const request = new AbortController();
    setCatalogFailed(false);
    void axiosClient.get<{ offers: Offer[]; mainnetReleased?: boolean }>("/hangar/catalog", { signal: request.signal }).then(({ data }) => {
      if (request.signal.aborted) return;
      if (!Array.isArray(data.offers)) throw new Error("Invalid catalog");
      setOffers(data.offers);
      setMainnetReleased(shipSaveNetwork === "mainnet" && data.mainnetReleased === true);
      setCatalogReady(true);
    }).catch(() => { if (!request.signal.aborted) { setCatalogFailed(true); setMainnetReleased(false); } });
    return () => request.abort();
  }, [catalogAttempt]);
  useEffect(() => {
    if (!isAuthenticated) return;
    let active = true;
    const owner = accountUid;
    const contextRef = inventoryContextRef;
    const context = { owner, adminMode, active: true };
    contextRef.current = context;
    const requestVersionRef = inventoryRequestVersion;
    const version = ++requestVersionRef.current;
    const current = () => active && context.active && contextRef.current === context
      && inventoryOwnerRef.current === owner && requestVersionRef.current === version;
    axiosClient.get<Inventory>("/hangar/inventory").then(({ data }) => {
      if (!Array.isArray(data.ownedWeapons) || !Array.isArray(data.ownedArmor) || !Array.isArray(data.consumables)) throw new Error("Invalid inventory");
      if (current()) setInventory(data);
    }).catch(() => { if (current()) setLoadoutMessage('Connect your Pi account to see your saved loadout.'); });
    return () => { active = false; context.active = false; requestVersionRef.current++; };
  }, [isAuthenticated, adminMode, accountUid]);
  const equip = async (weapon: string | null, power: string | null) => {
    if (!isAuthenticated) { requireAuth(); return; }
    const owner = user?.uid;
    const context = inventoryContextRef.current;
    const current = () => context.active && inventoryContextRef.current === context && inventoryOwnerRef.current === owner;
    if (!current() || context.adminMode !== adminMode) return;
    try {
      await axiosClient.post("/hangar/equip", { weapon, power });
      if (!current()) return;
      await refreshInventory();
      if (!current()) return;
      setLoadoutMessage('Loadout saved for the next mission.');
    } catch { if (current()) setLoadoutMessage('Could not save loadout. Please retry.'); }
  };

  const buyPiOffer = (offer: { id: string; name?: string; kind: string; pricePi: number }, batch?: { quantity: number; total: number }) => {
    if (adminMode || !catalogReady || isLoading || !piPurchaseAllowed(offer, shipSaveNetwork === "mainnet" ? "Pi Network" : "Pi Testnet", { ownerTestnet, mainnetReleased })) return;
    if (!isAuthenticated) { requireAuth(); return; }
    const owner = user?.uid;
    const context = inventoryContextRef.current;
    const current = () => context.active && inventoryContextRef.current === context && inventoryOwnerRef.current === owner;
    if (!current() || context.adminMode !== adminMode) return;
    const units = batch ? `${batch.quantity} × · ` : '';
    void orderProduct(`Cryptoid ${offer.name ? t(offer.name) : offer.id} · ${units}${shipSaveNetwork === "testnet" ? "Test-Pi" : "Pi"}`, batch?.total ?? offer.pricePi, {
      productId: offer.id,
      ...(batch ? { quantity: batch.quantity, powerModel: 1 } : {}),
    }, async () => {
      if (!current()) return;
      await refreshInventory();
      if (!current()) return;
      setLoadoutMessage("purchase confirmed.");
    });
  };


  useEffect(() => {
    if (!shopView || !quickTarget) return;
    const frame = requestGameFrame(() => { const target = document.querySelector<HTMLElement>(`.shop-modal ${quickTarget}`); if (target) { target.scrollIntoView({ behavior: "instant", block: "start" }); target.setAttribute("tabindex", "-1"); target.focus({ preventScroll: true }); } });
    return () => cancelGameFrame(frame);
  }, [shopView, quickTarget, rewardStatus]);

  const verifiedAdmin = authReady && isAuthenticated && canAdmin && !isAuthLoading;
  const nftPreviewPath = shipSaveNetwork === "testnet"
    ? (verifiedAdmin ? "/admin/nfts" : undefined)
    : (shipNftMainnetVisible ? "/nfts" : undefined);
  const homeNftPath = nftPreviewPath ?? (verifiedAdmin ? "/admin/nft-bosses" : undefined);
  const openQuickAction = (action: QuickAction) => {
    closeQuickMenu();
    setQuickTarget(null);
    if (action === "galaxy") { navigate("/galaxy", { state: { fromQuick: true, owner: user?.uid } }); return; }
    const guides: Partial<Record<QuickAction, GuideTopic>> = { overview: "overview", visuals: "visuals", "guide-controls": "controls", route: "route", combat: "survival", boosts: "boosts", earnings: "earnings", collection: "collection" };
    if (guides[action]) { setGuideFromSystem(false); setGuideTopic(guides[action]); setActivePanel("how"); return; }
    const settings: Partial<Record<QuickAction, SettingsSection>> = { language: "language", controls: "controls", audio: "audio", display: "display", vibration: "display" };
    if (settings[action]) { setSettingsSection(settings[action]); setSystemMenuOpen(true); return; }
    const fleetViews: Partial<Record<QuickAction, NonNullable<typeof shopView>>> = { hangar: "hangar", shop: "shop", upgrades: "shop", weapons: "weapons", armor: "weapons", powers: "powers", progress: "progress", rewards: "rewards", leaders: "leaders", ranks: "rewards", bosses: "rewards", medals: "rewards", chains: "rewards" };
    const view = fleetViews[action];
    if (view) {
      if (view === "hangar" || view === "shop") setShopTarget(null);
      if (view === "leaders") setLeadersStatus("loading");
      const targets: Partial<Record<QuickAction, string>> = { upgrades: ".ship-version-tabs", armor: ".hangar-offer-armor", ranks: "#reward-ranks", bosses: "#reward-bosses", medals: "#reward-medals", chains: "#reward-chains" };
      setQuickTarget(targets[action] ?? null);
      setShopView(view); return;
    }
    if (action === "feedback") { setFeedbackOpen(true); return; }
    if (action === "profile") { if(user)setPilotOpen("");else requireAuth(); return; }
    if (action === "play") enterGame();
    else if (action === "signin") signIn();
    else if (action === "signout") signOutFromShop();
    else if (action === "admin") navigate("/admin");
    else if (action === "exit-admin") void toggleAdmin();
    else if (action === "privacy") navigate("/privacy");
    else if (action === "terms") setTermsOpen(true);
  };

  const homePaused = Boolean(newCards.length || collectionOpen || shopView || systemMenuOpen || activePanel || termsOpen || quickGroup || showSignIn || feedbackOpen || pilotOpen !== null);
  const modalLayer = pilotOpen !== null ? "profile" : collectionOpen ? "collection" : newCards.length ? "card" : showSignIn ? "signin" : feedbackOpen ? "feedback" : termsOpen ? "terms" : activePanel ? "guide" : systemMenuOpen ? "settings" : shopView ? shopView : quickGroup ? "quick" : null;
  useEffect(() => {
    if (!entryPanel) return;
    // The panel is already open. Consume the link's state before guarding Back.
    const state = { ...location.state };
    delete state.openCollection;
    delete state.openQuickMenu;
    delete state.openShopView;
    void navigate(location.pathname + location.search + location.hash, { replace: true, state, preventScrollReset: true });
  }, [entryPanel, location, navigate]);
  useModalNavigation(entryPanel ? null : modalLayer, () => {
    if (pilotOpen !== null) setPilotOpen(null);
    else if (collectionOpen) setCollectionOpen(false);
    else if (newCards.length) continueNewCard();
    else if (showSignIn) closeSignIn();
    else if (feedbackOpen) setFeedbackOpen(false);
    else if (termsOpen) setTermsOpen(false);
    else if (activePanel === "how") closeGuide();
    else if (activePanel) setActivePanel(null);
    else if (systemMenuOpen) setSystemMenuOpen(false);
    else if (shopView) setShopView(null);
    else closeQuickMenu();
  });
  return (
    <main data-shop-area={shopView ?? "home"} className="app-shell landing-shell cinematic-home" data-home-paused={homePaused} onPointerDownCapture={primeCardSound}>
      {newCards[0] && <CardReveal key={user?.uid ?? "guest"} reward={newCards[0]} remaining={newCards.length} onContinue={continueNewCard}/>}
      {collectionOpen && <Collection key={user?.uid ?? "guest"} uid={user?.uid} onClose={() => setCollectionOpen(false)} nftPreviewPath={nftPreviewPath} />}
      <Header
        user={user}
        onOpenProfile={() => openQuickAction("profile")}
        serviceRank={user && rewardStatus === "ready" && rewardOwner === user.uid ? rankForLevel(rewardProgress.highestLevel) : undefined}
        canAdmin={canAdmin}
        adminMode={adminMode}
        onToggleAdmin={() => { void toggleAdmin(); }}
        onSignIn={signIn}
        onSignOut={signOutFromShop}
        isLoading={isAuthLoading}
        authPending={!authReady}
        onOpenQuickAccess={() => setQuickGroup(current => current === null ? "mission" : null)}
        quickAccessOpen={quickGroup !== null}
      />
      {adminError && <p role="alert" className="hangar-message">{t(adminError)}</p>}
      {authError && <p role="alert" className="hangar-message">{t(authError)}</p>}
      {accountError && <p role="alert" className="hangar-message">{t(accountError)}</p>}
      {adminMode && <div className="admin-preview-banner" role="status">{t("Admin test mode: purchases and records are not saved.")}</div>}

      <CinematicHome
        paused={homePaused}
        busy={!authReady || isAuthLoading}
        rankName={!user || rewardStatus === "ready" && rewardOwner === user.uid ? rankForLevel(rewardProgress.highestLevel).name : undefined}
        musicEnabled={musicEnabled}
        musicLabel={musicLabel}
        onPlay={enterGame}
        onShop={() => openQuickAction("shop")}
        onCareer={() => openQuickAction("progress")}
        onCards={() => setCollectionOpen(true)}
        nftLink={homeNftPath && <Link className="cinematic-nft-link" to={homeNftPath}>
          <BlockchainIcon kind="collection" />
          <span>{t("NFTs")}</span>
          <span className="cinematic-nft-arrow" aria-hidden="true">→</span>
        </Link>}
        onGalaxy={() => navigate("/galaxy", { state: { owner: user?.uid } })}
        onCommunity={() => openQuickAction("feedback")}
        onTerms={() => setTermsOpen(true)}
        onSound={toggleHomeMusic}
      >
          {adminMode && <div className="admin-level-picker" aria-label={t("Admin test start")}><label>{t("Level")} <select value={Math.floor((startSector - 1) / 10) + 1} onChange={event => setStartSector((Number(event.target.value) - 1) * 10 + (startSector - 1) % 10 + 1)}>{Array.from({ length: MAX_DIFFICULTY_LEVEL / 10 }, (_, index) => <option key={index} value={index + 1}>{index + 1}</option>)}</select></label><label>{t("Start at")} <select value={(startSector - 1) % 10 + 1} onChange={event => setStartSector((Math.floor((startSector - 1) / 10) * 10) + Number(event.target.value))}>{Array.from({ length: 9 }, (_, index) => <option key={index} value={index + 1}>{t("Block")} {index + 1}</option>)}<option value="10">{t("Boss")}</option></select></label></div>}
      </CinematicHome>

      {feedbackOpen && <FeedbackHub key={user?.uid ?? "guest"} signedIn={!!user} onSignIn={()=>{setFeedbackOpen(false);requireAuth();}} onProfile={username => setPilotOpen(username)} onClose={()=>{setFeedbackOpen(false);returnToMenu();}}/>}
      {pilotOpen !== null && <PilotProfile key={`${user?.uid}-${pilotOpen}`} username={pilotOpen || undefined} onClose={()=>setPilotOpen(null)} onSaved={()=>setLeaderRefresh(n=>n+1)}/>}
      {quickGroup !== null && <QuickAccessMenu onClose={closeQuickMenu} onAction={openQuickAction} signedIn={Boolean(user)} canAdmin={Boolean(canAdmin)} adminMode={adminMode} username={user?.username} busy={isAuthLoading || !authReady} />}

      {systemMenuOpen && <div className="system-menu-overlay" role="dialog" aria-modal="true" aria-labelledby="system-menu-title">
        <section className="system-menu-panel">
          <button className="text-button menu-return" type="button" onClick={returnToMenu}>← {t("Back to quick access")}</button>
          <button className="close-button" type="button" onClick={() => setSystemMenuOpen(false)} aria-label={t('Close menu')}>×</button>
          <p className="eyebrow">{t('SYSTEM / SETTINGS')}</p>
          <div className="system-menu-title-row"><h2 id="system-menu-title">{t('System menu')}</h2><button className="system-guide-link" type="button" onClick={() => { setSystemMenuOpen(false); setGuideFromSystem(true); setGuideTopic("controls"); setActivePanel('how'); }}><span aria-hidden="true">?</span>{t('Game guide')}</button></div>
          <SystemSettings key={settingsSection ?? "overview"} compactMobile idPrefix="home" initialSection={settingsSection} musicVolume={musicVolume} effectsVolume={effectsVolume} changeMusicVolume={changeMusicVolume} changeEffectsVolume={changeEffectsVolume} />
        </section>
      </div>}

      {shopView && <div className="shop-overlay" role="dialog" aria-modal="true" aria-label={t('Shop and hangar')}>
        <div className="shop-modal">
        <div className="shop-modal-header"><button className="text-button menu-return" type="button" onClick={returnToMenu} aria-label={t("Back to quick access")}>← {t("Back")}</button><strong>{t(shopTabs.find(([view]) => view === shopView)?.[1] ?? "Shop / Hangar")}</strong><button className="close-button" type="button" onClick={() => setShopView(null)} aria-label={t('Close shop')}>×</button></div>
        {(["hangar", "shop", "weapons", "powers"] as const).some(view => view === shopView) && <nav className="shop-category-nav" aria-label={t("Shop")}>
          {([["shop", "Ships"], ["weapons", "Weapons"], ["powers", "Power-ups"]] as const).map(([view, label]) => <button key={view} type="button" aria-current={view === shopView ? "page" : undefined} onClick={() => openQuickAction(view)}>{t(label)}</button>)}
        </nav>}
          <div key={shopView} className="shop-modal-body">
      {shopView === "progress" && <CareerDashboard progress={!user || rewardStatus === "ready" && rewardOwner === user.uid ? rewardProgress : null} scores={user ? personalScores : null} records={!user || account ? displayedRecords : null} accountId={user?.uid} localBest={!user ? records.bestScore : undefined} loading={!!user && rewardStatus === "loading"}/>}

      {shopView === "rewards" && <section className="dashboard-grid rewards-dashboard" aria-label={t("Rewards")}>
        <p className="reward-network-notice" role="note">{rewardNetwork === "testnet" ? t("TESTNET REWARDS: Your progress here is for testing only. It will not transfer to Mainnet. Mainnet rewards start from zero and are saved permanently to your account.") : t("MAINNET REWARDS: Your collection starts from zero here and is saved permanently to your account. Testnet progress is separate.")}</p>
        {user ? <p className="reward-account">@{user.username} · {t("Account rewards")}</p> : <p className="reward-account">{t("Sign in to save rewards to your Pi account. Earlier local awards remain on this device.")}</p>}
        {user && rewardStatus === "loading" && <p role="status">{t("Loading rewards…")}</p>}
        {user && rewardStatus === "error" && <p role="alert">{t("Rewards unavailable. Open this tab again to retry.")}</p>}
        {(!user || (rewardStatus === "ready" && rewardOwner === user.uid)) && <>
        <article className="status-card reward-collection">
          <div className="card-heading"><span>{t("RANK & COLLECTION")}</span><span className="card-icon">✦</span></div>
          <div className="reward-rank-current"><ServiceBadge name={rankForLevel(rewardProgress.highestLevel).name} size="large"/><div><small>{t("Current service rank")} · {t("Campaign stage")} {rewardProgress.highestLevel}/500</small><h3>{t(rewardRank(rewardProgress))}</h3></div></div>
          <p>{Object.keys(rewardProgress.bossWins).filter(id=>bossCardAvailable(Number(id), ownerTestnet)).length}/{BOSS_STICKER_COUNT} {t("Boss stickers")} · {rewardProgress.completedChains.length} {t("Chains")} · {rewardProgress.perfectBonuses} {t("Perfect bonus rounds")}</p>
          <div id="reward-ranks" className="reward-rank-path" aria-label={t("Service ranks")}>{[1, 11, 51, 101, 201, 301, 401, 500].map(level => { const tier = rankForLevel(level); return <span key={level} className={rewardProgress.highestLevel >= level ? "earned" : ""}><ServiceBadge name={tier.name} size="medium" locked={rewardProgress.highestLevel < level}/><small>{t(tier.name)}<br />{t("Campaign stage")} {level}</small></span>; })}</div>
          <h4>{t("Linked Blocks")} · {t("Level")} {latestRewardLevel}</h4>
          <div className="reward-blocks" aria-label={t("Linked Blocks")}>{Array.from({ length: 9 }, (_, index) => <span key={index} className={index < (rewardProgress.linkedBlocks?.[latestRewardLevel] ?? 0) ? "earned" : ""}>{index + 1}</span>)}</div>
          <div id="reward-chains" className="reward-milestones" aria-label={t("Chain milestones")}>{CHAIN_MILESTONES.map(target => <span key={target} className={rewardProgress.completedChains.length >= target ? "earned" : ""} title={`${target} ${t("Chains")}`}>◆ {target}</span>)}</div>
          <h4 id="reward-bosses">{t("Boss stickers")}</h4>
          <div className="boss-sticker-grid">{Array.from({ length: BOSS_STICKER_COUNT }, (_, index) => {
            const id = index + 1;
            const available = bossCardAvailable(id, ownerTestnet);
            const stars = available ? bossWins[id] ?? 0 : 0;
            return <button type="button" key={id} disabled={!stars} onClick={() => setSelectedBoss(id)} className={`boss-sticker${stars ? " boss-sticker-earned" : ""}`} title={t("Boss {id}: {status}", { id, status: stars ? t("{stars}/3 stars", {stars}) : !available ? t("MAINNET READY") : t("Not defeated yet") })} aria-haspopup={stars ? 'dialog' : undefined} aria-label={`${bossName(id, locale)} · ${t("Boss {id}: {status}", { id, status: stars ? t("{stars}/3 stars", {stars}) : !available ? t("MAINNET READY") : t("Locked") })}`}>
              {stars ? <BossPortrait id={id} silhouette={false} /> : <span className="boss-sticker-silhouette" aria-hidden="true"><BossPortrait id={id} silhouette /></span>}
              <small>#{String(id).padStart(2, "0")} · {bossName(id, locale)}</small>{!!stars && <b>{"★".repeat(stars)}</b>}
              {!available && <small className="mainnet-ready-badge">{t("MAINNET READY")}</small>}{!!stars && <span className="boss-sticker-open">{bossDossierLabel(locale)}</span>}
            </button>;
          })}</div>
          {selectedBoss !== null && bossCardAvailable(selectedBoss, ownerTestnet) && <BossDossier id={selectedBoss} stars={bossWins[selectedBoss] ?? 0} onClose={() => setSelectedBoss(null)} />}
          <h4 id="reward-medals">{t("Bonus medals")}</h4>
          <p>{Object.values(rewardProgress.bonusMedals).filter(medal => medal === "gold").length} {t("Gold")} · {Object.values(rewardProgress.bonusMedals).filter(medal => medal === "silver").length} {t("Silver")} · {Object.values(rewardProgress.bonusMedals).filter(medal => medal === "bronze").length} {t("Bronze")}</p>
          <div className="reward-medal-grid">{Object.entries(rewardProgress.bonusMedals).map(([level, medal]) => <span key={level} className={`reward-medal reward-medal-${medal}`}>✦ <b>{t("Level")} {level}</b> · {t(medal)}</span>)}</div>
          <small>{user ? t("Awards are saved to your Pi account immediately. Admin test runs do not count.") : t("Local awards on this device. Sign in for account rewards.")}</small>
        </article>
        </>}
      </section>}

      {shopView === "leaders" && <section className="leaderboard-section" aria-labelledby="leaders-heading">
        <p className="eyebrow">{t("GLOBAL RECORDS")}</p>
        <h2 id="leaders-heading">{t("Top 100")}</h2>
        <div className="leaderboard-tabs" role="group" aria-label={t("Top 100")}>{(["career", 2, 1] as const).map(rule => <button className="button button-secondary" type="button" key={rule} aria-pressed={leaderRules === rule} onClick={() => {
          if (leaderRules === rule) return;
          setLeadersStatus("loading");
          setLeaderRules(rule);
        }}>{t(rule === "career" ? "Career Score" : rule === 2 ? "Mission high scores" : "Earlier record archive")}</button>)}</div>
        <p className="leaderboard-explanation" key={leaderRules}>{t(leaderRules === "career" ? "Sum of verified completed missions, sorted by total career points." : leaderRules === 2 ? "Highest saved mission score under the current rules, including saved checkpoints. Sorted by score." : "Earlier high scores under the old rules, sorted by score. Their network and run level were not recorded.")}</p>
        {leaderRules === 1 && <p className="leaderboard-archive-notice">{t("Historical archive · preserved original records")}</p>}
        <details className="leaderboard-glossary"><summary>{t("Ranking explained")}</summary><dl>
          <div><dt>{t("Best Run")}</dt><dd>{t("Highest score from a verified completed mission.")}</dd></div>
          <div><dt>{t("Mission high scores")}</dt><dd>{t("Highest saved mission score; the mission may still be in progress.")}</dd></div>
          <div><dt>{t("Run level")}</dt><dd>{t("Level reached in that recorded mission; unavailable for older records.")}</dd></div>
          <div><dt>{t("Profile level")}</dt><dd>{t("Highest campaign level in the player's career. Separate from the record's run level.")}</dd></div>
        </dl></details>
        {leaderRules === "career" && personalScores ? <p className="leaderboard-personal">{t("Career Score")}: <strong>{personalScores.careerScore.toLocaleString(locale)}</strong> · {t("Best Run")}: <strong>{personalScores.bestRun.score.toLocaleString(locale)}</strong> · {t("Run level")}: {personalScores.bestRun.level == null ? t("Not recorded") : number(personalScores.bestRun.level)}</p> : leaderRules !== "career" && personalBest !== null && <p className="leaderboard-personal">{t("Your personal best")}: <strong>{number(personalBest)}</strong></p>}
        {leadersStatus === "loading" && <p role="status">{t("Loading scores…")}</p>}
        {leadersStatus === "error" && <div role="alert"><p>{t("Leaderboard unavailable. Try again later.")}</p><button type="button" className="button button-secondary" onClick={() => { setLeadersStatus("loading"); setLeaderRefresh(n => n + 1); }}>{t("Retry")}</button></div>}
        {leadersStatus === "ready" && user && !leaders.some(entry => entry.username === user.username) && <p>{t("Your account is not in this Top 100.")}</p>}
        {leadersStatus === "ready" && (leaders.length ? <><ol className="leaderboard-list" start={leaderPage * 5 + 1}>{leaders.slice(leaderPage * 5, leaderPage * 5 + 5).map(entry => <li key={entry.rank} data-own={user?.username === entry.username} aria-current={user?.username === entry.username ? "true" : undefined}>
          <div className="leader-identity"><span className="leader-place">{number(entry.rank)}</span><button className="leader-profile-link" type="button" aria-label={`${t("Pilot profile")} · @${entry.username}`} onClick={()=>setPilotOpen(entry.username)}><PilotAvatar avatar={entry.avatar??null} name=""/><span className="leader-profile-copy"><strong>@{entry.username}{user?.username === entry.username && <small> · {t("You")}</small>}</strong><small>{t("Pilot profile")} →</small></span></button><span className="leader-rank"><ServiceBadge name={entry.serviceRank?.name ?? "Rookie"}/><small>{t(entry.serviceRank?.name ?? "Rookie")}</small></span></div>
          <dl className="leader-metrics leader-primary-metrics"><div><dt>{t(leaderRules === "career" ? "Career Score" : "Mission high scores")}</dt><dd>{number(entry.score)}</dd></div><div><dt>{t("Profile level")}</dt><dd>{entry.profileLevel == null ? t("Not recorded") : number(entry.profileLevel)}</dd></div></dl>
          <details className="leader-record-details"><summary>{t("Mission details")}</summary><dl className="leader-metrics">{leaderRules === "career" && <div><dt>{t("Best Run")}</dt><dd>{number(entry.bestRun?.score ?? 0)}</dd></div>}<div><dt>{t("Run level")}</dt><dd>{entry.runLevel == null ? t("Not recorded") : number(entry.runLevel)}</dd></div></dl></details>
        </li>)}</ol>{leaders.length > 5 && <nav className="leaderboard-pages" aria-label={t("Top 100")}><button type="button" disabled={leaderPage === 0} onClick={() => setLeaderPage(page => Math.max(0, page - 1))}>{t("Previous page")}</button><span role="status">{number(leaderPage + 1)} / {number(Math.ceil(leaders.length / 5))}</span><button type="button" disabled={(leaderPage + 1) * 5 >= leaders.length} onClick={() => setLeaderPage(page => page + 1)}>{t("Next page")}</button></nav>}</> : <p>{t("No records yet. Complete a mission to be first.")}</p>)}
      </section>}

      {(shopView === "hangar" || shopView === "shop") && <section className={`ship-selector ship-selector-${shopView}`} aria-labelledby="hangar-heading">
        {shipSaveNetwork === "testnet" && !ownerTestnet && !adminMode && <p className="testnet-shop-notice" role="note">{t("Testnet: Grey Scout is free. Nova Wing and Solar Lance can be bought with Shards. Other ship purchases are locked until Mainnet.")}</p>}
        {shipSaveNetwork === "testnet" && <p className="ship-mainnet-notice" role="note">{t("Advanced and Elite upgrades will be available in the Mainnet app. The corresponding NFT is included.")}</p>}
        <div className="ship-panel-heading"><h2 id="hangar-heading">{t(shopView === "hangar" ? "Your fleet" : "Available ships")}</h2><strong className="shard-balance">◆ {number(displayedShards)} <small>{t("Shards")}</small></strong></div>
        <div className="fleet-toolbar">
          <label>{t("Find a ship")}<input type="search" value={shipQuery} placeholder={t("Search ship name")} onChange={event => { setShipQuery(event.target.value); setShopTarget(null); }} /></label>
          <div className="fleet-filters" role="group" aria-label={t("Available ships")}>{(["all", "owned", "available"] as const).map(filter => <button type="button" key={filter} aria-pressed={shipFilter === filter} onClick={() => { setShipFilter(filter); setShopTarget(null); }}>{t(filter === "all" ? "All ships" : filter === "owned" ? "Owned ships" : "Available with Shards")}</button>)}</div>
          {(shipQuery || shipFilter !== "all") && <button className="fleet-reset" type="button" onClick={() => { setShipQuery(""); setShipFilter("all"); }}>{t("Reset filters")}</button>}
          <p role="status">{number(shipSearchOptions.length)} · {t("Available ships")}</p>
        </div>
        <div className="fleet-notes">
          <details className="ship-earnings"><summary>{t("Shards & purchase rules")}</summary><p className="testnet-shop-notice" role="note">{t(shipSaveNetwork === "testnet" ? "Testnet progress stays separate from Mainnet." : "Mainnet progress stays separate from Testnet.")}</p><p>{shipSaveNetwork === "testnet" ? t("TESTNET SHARDS: Earn and spend Shards on available Standard ships here for testing. Shards and ship purchases do not transfer to Mainnet; there you start from zero.") : t("MAINNET SHARDS: Shards and ship purchases start from zero here. Testnet balances and ships are separate.")}</p><p>{t("The ship shop offers {hulls} Standard models. Grey Scout is the free starter.", { hulls: standardModelsAvailable })}</p><p>{t("At level 1, defeats earn Shards by enemy class: light 2, medium 4–5, elite 6, heavy 8, boss 16. Rewards grow with level. Bonus targets earn 1 each, plus a completion reward that grows with level. The HUD shows your previous Shard balance plus this mission's earnings.")}</p></details>
          {user && !adminMode && <details className="fleet-account-save" open={account?.version === 0 && !account.legacyImported || undefined}>
            <summary>{t("Account save")}</summary><div className="hangar-message" role="status">
          {account ? <>{t("Account inventory saved")} · {new Date(account.updatedAt).toLocaleString(locale)}. {account.mission && <>{t("Resume available at section {section} ({phase}).", { section: account.mission.sector, phase: t(account.mission.phase === "normal" ? "Block" : account.mission.phase === "boss" ? "Boss" : "Bonus round") })}</>}</> : t("Loading account save…")}
          {account && account.version === 0 && !account.legacyImported && <div>
            <p>{t("You can import local Shards and Standard ships once, before your first account game. Pi purchases and records are excluded. Otherwise, local items stay on this device.")}</p>
            <label><input type="checkbox" checked={importConfirmed} onChange={e => setImportConfirmed(e.target.checked)} />{t("Assign this local inventory to my Pi account.")}</label>
            <button type="button" className="button button-secondary" disabled={!importConfirmed || accountBusy} onClick={() => { void accountCommand({ action: "import", confirm: true, ...localInventory() }); }}>{t("Import local inventory once")}</button>
          </div>}
          </div></details>}
        </div>
        {!shipSearchOptions.length && <p role="status">{t("No ships match these filters.")}</p>}
        <div className="fleet-scroll-list">
          {shipSearchOptions.map(skin => <article id={`fleet-${skin.id}`} key={`${shopView}:${skin.id}`} className="fleet-list-entry">
            <FleetShipPanel view={shopView} skin={skin} ownedStage={ownedShipStage(skin.sprite, inventory?.ownedShipUpgrades)} fleet={visibleFleet} shards={displayedShards} locale={locale} adminPreview={adminMode} ownerTestnet={ownerTestnet}
              offers={offers.filter(offer => offer.kind === "ship_upgrade")} selectedSkinId={selected.skin.id} selectedStage={selectedShipStage(selected.skin.sprite, inventory?.ownedShipUpgrades, account?.shipStage)} selectionConfirmed={!user || adminMode || account?.shipStage !== undefined}
              message={typeof hangarMessage === "object" && hangarMessage.ship === skin.name ? hangarMessageText : ""} t={t}
              requestedStage={shopTarget?.skin === skin.id ? shopTarget.stage : undefined}
              purchaseBusy={accountBusy || isLoading || Boolean(user && !account)}
              onBuy={() => purchaseStandard(skin)}
              paymentNetwork={shipSaveNetwork}
              upgradesPurchasable={!adminMode && catalogReady && (shipSaveNetwork === "mainnet" ? mainnetReleased : ownerTestnet)}
              onBuyUpgrade={stage => { const offer = offers.find(item => item.kind === "ship_upgrade" && item.shipIndex === skin.sprite && item.stage === stage); if (offer) buyPiOffer(offer); }}
              onEquip={stage => equipShip(skin, stage)}
              onStage={stage => { if (adminMode) sessionStorage.setItem(ADMIN_SHIP_STAGE_KEY, String(stage)); }}
              onUpgrade={stage => { setShipQuery(""); setShipFilter("all"); setShopTarget({ skin: skin.id, stage }); setShopView("shop"); }} />
          </article>)}
        </div>
      </section>}

      {(shopView === "weapons" || shopView === "powers") && <section className="upgrade-section" aria-labelledby="upgrade-heading">
        {catalogFailed && <div>
          <p role="status">{t("Hangar catalog unavailable. Try again when the server is online.")}</p>
          <button type="button" className="text-button" onClick={() => setCatalogAttempt(attempt => attempt + 1)}>{t("Retry")}</button>
        </div>}
        <div className="section-heading"><div><p className="eyebrow">{t('POWER LAB')}</p><h2 id="upgrade-heading">{t('Weapons and start power-ups')}</h2></div><span className="section-line" /></div>
        {shopView === "weapons" ? <>
          <p className="testnet-shop-notice">{ownerTestnet ? t('Admin Testnet: earn Shards for all 20 ships. Paid items use Test-Pi only.') : shipSaveNetwork === "testnet" ? t("Testnet: Twin Laser and Rapid Twin can be bought with Test-Pi. Triple Laser and Plasma purchases are locked.") : mainnetReleased ? t("45 seconds per charge") : t("Pi purchases are currently locked. Collect weapon upgrades in game.")}</p>
          <p>{(shipSaveNetwork === "testnet" || mainnetReleased) ? t("45 seconds per charge") : t("The single laser is free. Collect other weapons as power-ups during the mission.")}</p>
          <WeaponTutorial />
        </> : <p>{t("Fly through glowing drops to collect boosts that activate immediately.")}</p>}
        {([shopView === "weapons" ? "weapon" : "power"] as const).map(kind => <div key={kind} className="hangar-offers"><h3>{t(kind === "weapon" ? "Time-limited weapons" : "One-mission start bonuses")}</h3><div className="hangar-offer-grid">
          {offers.filter(offer => offer.kind === kind).map(offer => {
            const count = inventory?.consumables.find(item => item.id === offer.id)?.count ?? 0;
            const testnetWeaponEnabled = kind !== "weapon" || piPurchaseAllowed(offer, shipSaveNetwork === "mainnet" ? "Pi Network" : "Pi Testnet", { ownerTestnet, mainnetReleased });
            const owned = kind === "weapon" ? (inventory?.weaponStock?.[offer.id] || 0) > 0 : count > 0;
            const selected = kind === "weapon" ? false : inventory?.selectedPower === offer.id;
            const lockedWeapon = kind === "weapon" && !testnetWeaponEnabled;
            const powerPurchasable = kind === "power" && piPurchaseAllowed(offer, shipSaveNetwork === "mainnet" ? "Pi Network" : "Pi Testnet", { ownerTestnet, mainnetReleased });
            return <article key={offer.id} className={`hangar-offer hangar-offer-${kind}${selected ? " hangar-offer-selected" : ""}`}>{kind === "weapon" ? <WeaponPreview offerId={offer.id} sprite={previewShip.skin.sprite} color={previewShip.color.id} stage={previewStage} /> : <PowerPreview offerId={offer.id} />}<h4>{t(offer.name)}</h4><p>{t(offer.description)}</p><span className="offer-purchase-price">{lockedWeapon || kind === "power" && !powerPurchasable ? <>{t("Planned price")}: {piPrice(offer.pricePi)}</> : piPrice(offer.pricePi, shipSaveNetwork === "testnet")}</span><span className={lockedWeapon || kind === "power" && !powerPurchasable ? "mainnet-ready-badge" : undefined}>{lockedWeapon ? t("MAINNET READY") : kind === "weapon" ? t("45 seconds per charge") : powerPurchasable ? t(shipSaveNetwork === "testnet" ? "Buy with Test-Pi" : "Buy with Pi") : t("MAINNET READY")}</span><strong>{kind === "weapon" && owned ? t("Owned — activate in game") : lockedWeapon ? t("Locked") : selected ? t("EQUIPPED") : owned ? kind === "power" ? `${count} ${t("AVAILABLE")}` : t("Owned — activate in game") : kind === "power" && !powerPurchasable ? t("Locked") : t("NOT OWNED")}</strong>{lockedWeapon && !owned && <p className="testnet-shop-notice">{shipSaveNetwork === "testnet" ? t("Available only as a weapon pickup on Testnet.") : t("Available only as a weapon pickup.")}</p>}<div>
              {kind === "weapon" && lockedWeapon && owned && <p className="weapon-stock-count">{t("Charges")}: <strong>{inventory?.weaponStock?.[offer.id]}</strong></p>}
              {powerPurchasable && <WeaponPurchase network={shipSaveNetwork} id={offer.id} price={offer.pricePi} count={count} disabled={isLoading || !catalogReady || adminMode}
                pending={isLoading && activeProductId === offer.id} status={activeProductId === offer.id ? paymentStatus : undefined}
                diagnostic={activeProductId === offer.id ? paymentDiagnostic : undefined}
                onBuy={(quantity, total) => buyPiOffer(offer, { quantity, total })} />}
              {owned && kind === "power" ? <button className="button button-secondary" type="button" disabled={Boolean(selected)} onClick={() => equip(null, offer.id)}>{t(selected ? "Selected" : "Equip for next mission")}</button> : null}
              {kind === "weapon" && !lockedWeapon && <WeaponPurchase network={shipSaveNetwork} id={offer.id} price={offer.pricePi} count={inventory?.weaponStock?.[offer.id] || 0} pending={isLoading && activeProductId === offer.id} status={activeProductId === offer.id ? paymentStatus : undefined} diagnostic={activeProductId === offer.id ? paymentDiagnostic : undefined} disabled={adminMode || isLoading || !catalogReady} onBuy={(quantity, total) => { const context = inventoryContextRef.current; if (!context.active || context.adminMode !== adminMode) return; void orderProduct(`Cryptoid ${t(offer.name)} · ${quantity} × 45s · ${shipSaveNetwork === "testnet" ? "Test-Pi" : "Pi"}`, total, { productId: offer.id, quantity, weaponModel: 2 }, async () => { if (!context.active || inventoryContextRef.current !== context || inventoryOwnerRef.current !== user?.uid) return; setLoadoutMessage("purchase confirmed."); await refreshInventory(); }); }} />}
            </div></article>;
          })}
        </div></div>)}
        {shopView === "weapons" && <div className="hangar-offers"><h3>{t("Permanent armor")}</h3><p>{t("Armor is always active from mission start, needs no shield and remains yours across all future missions. Each upgrade adds to your maximum hearts.")}</p><p>{t("Applies to all your ships, including Advanced and Elite.")}</p><p>{t("You start with 3 hearts, or 4 with Reinforced Hull and 6 with both armor upgrades. The mission ends when all hearts are lost.")}</p><p>{t("Boss hearts restore one lost heart up to your armor limit. At full hearts, collecting one grants 50 Shards instead.")}</p><div className="hangar-offer-grid">
          {offers.filter(offer => offer.kind === "armor").map(offer => {
            const owned = inventory?.ownedArmor.includes(offer.id);
            const prerequisite = offers.find(item => item.id === purchasePrerequisite(offer));
            const purchasable = piPurchaseAllowed(offer, shipSaveNetwork === "mainnet" ? "Pi Network" : "Pi Testnet", { ownerTestnet, mainnetReleased });
            return <article key={offer.id} className={`hangar-offer hangar-offer-armor${owned ? " hangar-offer-selected" : ""}`}>
              <div className="offer-preview power-preview power-preview-shield" aria-hidden="true"><span className="preview-grid" /><span className="power-preview-orbit"><i>♥</i></span><small>{t("Permanent hull")}</small></div>
              <h4>{t(offer.name)}</h4><p>{t(offer.description)}</p>
              {prerequisite && <p><strong>{t("Requires Reinforced Hull")}</strong></p>}
              <span className="offer-purchase-price">{!purchasable && `${t("Planned price")}: `}{piPrice(offer.pricePi, purchasable && shipSaveNetwork === "testnet")}</span>
              {prerequisite && <span className="offer-purchase-price">{t("Total with Reinforced Hull")}: {piPrice(Math.round((prerequisite.pricePi + offer.pricePi) * 100) / 100, purchasable && shipSaveNetwork === "testnet")}</span>}
              <span className={!owned && !purchasable ? "mainnet-ready-badge" : undefined}>{owned || purchasable ? t("Permanent · every mission") : t("MAINNET READY")}</span>
              <strong>{owned ? t("OWNED") : purchasable ? t("NOT OWNED") : t("Locked")}</strong>
              {purchasable && !owned && <TestPiPurchase network={shipSaveNetwork} price={offer.pricePi} disabled={adminMode || isLoading || !catalogReady || Boolean(prerequisite && !inventory?.ownedArmor.includes(prerequisite.id))} reason={prerequisite && !inventory?.ownedArmor.includes(prerequisite.id) ? "Requires Reinforced Hull" : undefined} pending={isLoading && activeProductId === offer.id} status={activeProductId === offer.id ? paymentStatus : undefined} diagnostic={activeProductId === offer.id ? paymentDiagnostic : undefined} onBuy={() => buyPiOffer(offer)} />}
            </article>;
          })}
        </div></div>}
        {inventory?.selectedPower && <button className="text-button" type="button" onClick={() => equip(inventory.equippedWeapon, null)}>{t('Save bonus for a later mission')}</button>}
        {paymentDiagnostic && !activeProductId && <p className="testnet-shop-notice" role="alert"><strong>{t("Payment diagnostics:")}</strong> {t("Payment could not be confirmed. Check your account and retry.")}</p>}
        {loadoutMessage && <p role="status">{t(loadoutMessage)}</p>}
      </section>}
          </div>
        </div>
      </div>}

      {activePanel === "how" && <GameGuide initialTopic={guideTopic} backLabel={guideFromSystem ? "Back to system" : "Back to quick access"}
        onClose={closeGuide} nftPreviewAvailable={Boolean(nftPreviewPath)} ownerTestnet={ownerTestnet} standardModelsAvailable={standardModelsAvailable}
        bossWins={bossWins}
        onNavigate={destination => {
          setActivePanel(null);
          if (destination === "cards") setCollectionOpen(true);
          else if (destination === "nfts") { if (nftPreviewPath) navigate(nftPreviewPath); }
          else openQuickAction(destination);
        }} />}
      {activePanel === "progress" && <div className="info-panel" role="dialog" aria-modal="true" aria-labelledby="info-title">
        <div className="info-panel-content">
          <button className="text-button menu-return" type="button" onClick={returnToMenu}>← {t("Back to quick access")}</button>
          <button className="close-button" type="button" onClick={() => setActivePanel(null)} aria-label={t('Close')}>×</button>
          <p className="eyebrow">{t("MISSION LOG")}</p>
          <h2 id="info-title">{t("Your Progress")}</h2>
          <CareerDashboard progress={!user || rewardStatus === "ready" && rewardOwner === user.uid ? rewardProgress : null} scores={user ? personalScores : null} records={!user || account ? displayedRecords : null} accountId={user?.uid} localBest={!user ? records.bestScore : undefined} loading={!!user && rewardStatus === "loading"}/>
          <button className="button button-primary" type="button" onClick={() => setActivePanel(null)}>{t("Close")}</button>
        </div>
      </div>}

      {showSignIn && <SignIn onSignIn={signIn} onModalClose={closeSignIn} onBack={() => { closeSignIn(); returnToMenu(); }} disabled={isAuthLoading} />}
      {termsOpen && <TermsDialog onClose={() => setTermsOpen(false)} onBack={returnToMenu} />}
    </main>
  );
};

export default Shop;
