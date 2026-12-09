import { useState } from "react";
import { DOUBLE_KILL_WINDOW_MS, DOUBLE_KILL_SCORE, DOUBLE_KILL_SHARDS } from "./doubleKillCombo";
import BossPortrait from "./BossPortrait";
import ShipPortrait from "./ShipPortrait";
import { bossName } from "./bossNames";
import WeaponTutorial from "./WeaponTutorial";
import BossPhaseGuide from './BossPhaseGuide';
import { useLocale } from "../i18n";
import { shipEvolutionAsset } from "./shipEvolution";
import { shipSaveNetwork } from "./shipFleet";
import { bossNftEditions } from "./bossNftEditions";
import { MAX_DIFFICULTY_LEVEL } from "./levelDifficulty";
import { RELEASED_BOSS_CARDS } from "./cardAvailability";
import type { RewardProgress } from "./rewardProgress";
import { hangarCatalog, START_POWER_DURATION_MS } from "../../../backend/src/hangarCatalog";
import { MAX_CHARGE_QUANTITY } from "../../../backend/src/chargePurchase";
import { BOSS_STICKER_COUNT } from "../../../backend/src/rewardRules";
import { shipNftEditions, shipNftMaxSupply } from "../../../backend/src/shipNftCatalog";
import { premiumBossEditions } from "../../../backend/src/premiumBossNft";

const powerSeconds = {
  shield: START_POWER_DURATION_MS.shield / 1_000,
  overdrive: START_POWER_DURATION_MS.overdrive / 1_000,
  rapid: START_POWER_DURATION_MS.rapid / 1_000,
};

const shardPurchases = "Grey Scout is free. Use earned Shards for available Standard ships.";
const fleetPaint = "Each Standard model can be acquired once. Choose a paint for an owned ship in the ship shop and press Select. Starting or resuming uses the selected ship, stage and paint.";
const bossNftPlan = "Free boss NFTs earned through confirmed wins and additional NFTs for purchase with Pi are planned for Mainnet.";

const topics = [
  {
    id: "overview", label: "Game description", title: "Defend Earth. Evolve your fleet.",
    intro: "Cryptoid Evolution is an arcade space shooter. Pilot your ship, defeat formations and bosses, collect boosts and build your fleet.",
    details: [
      "Each level has nine visible Blocks, then a boss fight and a bonus round.",
      "The campaign has {levels} levels. The Galaxy map numbers the {stages} campaign stages in order.",
      "Explore the route and discover the boss stations. The map marks planned mini-game stations.",
      "Your ship fires automatically. Move to dodge and line up your shots.",
      "Between levels, the summary shows bonus rewards, battle statistics and save status. Choose Continue game once saving is confirmed.",
      "Boss hearts restore one lost heart up to your armor limit. At full hearts, collecting one grants 50 Shards instead.",
      shardPurchases,
      fleetPaint,
      "Open Rewards to see linked Blocks, boss stickers, stars, chain milestones, bonus medals and your current service rank.",
      bossNftPlan,
    ],
  },
  {
    id: "visuals", label: "Illustrated guide", title: "Ships at a glance",
    intro: "Recognize your ship stages and the boss hulls before your mission.",
    details: ["Standard, Advanced and Elite share the same ship design, with increasingly reinforced parts.", "Each ship keeps its livery across all three editions. Pi Vanguard has a gold and violet Metallic Edition.", "Bosses have their own silhouettes, weapon turrets and engine positions. Their appearance differs from the normal ships."],
  },
  {
    id: "controls", label: "Controls", title: "Move and fire",
    intro: "Your ship fires automatically. Move to dodge and line up your shots.",
    details: [
      "On a touchscreen, steer with your thumb in the lower playfield. The ship stays visible above your touch point.",
      "Steering works on both sides of the lower playfield. Handedness only changes the button positions.",
      "On a keyboard, use the arrow keys or WASD. Move left and right, with limited room to dodge upward.",
      "The top bar shows Home, hearts, level, Shards, score, the current Block or boss number, and Pause. Open Weapons at the side to see your active weapon.",
    ],
  },
  {
    id: "route", label: "Level path", title: "Nine Blocks, boss, bonus",
    intro: "Each level has nine visible Blocks, then a boss fight and a bonus round.",
    details: [
      "A Block contains one to three planned groups. Defeat every group to link the Block. Each cleared group earns 50 points once.",
      "Reinforcements are announced before entering. Up to six enemies are visible at once; new arrivals fire only after docking. Some Blocks stay short.",
      "After Block 9, the boss arrives. Defeat it to enter the bonus round; the next level begins with a fresh chain.",
    ],
  },
  {
    id: "survival", label: "Combat & hearts", title: "Survive the attacks",
    intro: "You start with 3 hearts, or 4 with Reinforced Hull and 6 with both armor upgrades. The mission ends when all hearts are lost.",
    details: [
      "After the boss, collect the heart or Shard orb to start the bonus round.",
      "Boss hearts restore one lost heart up to your armor limit. At full hearts, collecting one grants 50 Shards instead.",
      "Avoid enemy ships and projectiles. An active shield absorbs an impact; otherwise a collision or an unguarded projectile can cost a heart.",
      "Ship stages do not absorb hits. Active shields protect separately; armor determines your maximum hearts. The larger pickup radius applies only to normal power-ups, not boss hearts or bonus targets.",
      "Enemy hulls have different strengths. Even the first boss needs sustained fire; bosses attack faster as their hull weakens.",
      "Destroy all turrets first. After the reactor opens, shoot it directly. Each reactor hit deals double damage.",
      "Escort waves return during the reactor phase. From Boss 5 onward, the next wave enters as soon as the previous one is cleared.",
      "Damaged turrets glow intense orange before exploding.",
    ],
  },
  {
    id: "boosts", label: "Weapons & boosts", title: "Use your equipment",
    intro: "Fly through glowing drops to collect boosts that activate immediately.",
    details: [
      "A collected Shield blocks the next hit. Overdrive strengthens shots, Rapid Fire speeds up shooting and Weapon Upgrade raises the weapon by one tier for 20 seconds.",
      "Weapon stages go from the free single laser to twin, rapid twin, triple and plasma fire.",
      "Nova Bomb destroys visible enemies and hostile shots and damages boss turrets. It can weaken the exposed reactor. EMP disables enemy weapons for seven seconds while ships and existing shots keep moving. Each can be used once per mission.",
      "Open the side Weapons tab to choose equipment. Closing it resumes the mission after 3–2–1.",
      "A purchased weapon charge lasts 45 seconds. Auto-reload can use another charge of the same weapon. Otherwise the game switches to a remaining weapon pickup, an enabled weapon with time left or the standard laser.",
      "On Testnet, tap a stocked power-up beside Weapons to activate it. The icons show charges and remaining time. Different timed effects can run together.",
      "Start Shield protects for {shield} seconds, Start Overdrive strengthens shots for {overdrive} seconds and Start Rapid Fire speeds up shooting for {rapid} seconds. Timers pause during mission transitions.",
      "Free boosts can appear throughout the campaign, but each type appears only once per level.",
    ],
  },
  {
    id: "earnings", label: "Rewards", title: "Shards, points and bonus targets",
    intro: "Defeated enemies earn points and in-game Shards. The HUD shows your previous Shard balance plus this mission's earnings.",
    details: [
      "Two defeats within {window} ms: +{score} Score and +{shards} Shards.",
      "Every defeat counts in only one pair. Four simultaneous defeats earn two combos; an unpaired third defeat can start the next pair. Combos also apply in boss battles and bonus rounds.",
      "Combo rewards are already included in your score and earned Shards. The bonus-round and mission summaries show the earned totals without crediting them again.",
      "Different enemy classes pay different amounts. Linking all nine Blocks awards a chain reward, and beating the boss awards more.",
      "The bonus round has 12 flying targets. Each hit earns a Shard; the result adds bonus Shards and points. At nine hits or more, a completed chain pays an extra Shard bonus.",
      "Five to eight hits earn a bronze medal, nine to eleven silver, and all twelve gold. A perfect round can also restore one lost heart.",
    ],
  },
  {
    id: "collection", label: "Collection & ranks", title: "Collect bosses and milestones",
    intro: "Open Rewards to see linked Blocks, boss stickers, stars, chain milestones, bonus medals and your current service rank.",
    details: [
      "Defeat a boss to earn its sticker when the card is released. Two and three wins earn two and three stars.",
      "Your service rank rises with completed difficulty stages up to stage 500. The newest rank replaces the previous one beside your name and appears in the Top 100.",
      "Complete chains in different levels to earn milestones at 1, 3, 10, 25 and 50 chains. The best bonus medal for each level is shown in your collection.",
      "Testnet Rewards are for testing only and will not transfer to Mainnet. Mainnet Rewards start from zero and then stay saved permanently to your account.",
      "Testnet Shards and Standard ship purchases are also for testing and do not transfer to Mainnet. Your Mainnet balance and purchased fleet start from zero.",
    ],
  },
  {
    id: "hangar", label: "Shop & hangar", title: "Expand your fleet",
    intro: shardPurchases,
    details: [
      "The ship shop offers {hulls} Standard models. Grey Scout is the free starter.",
      fleetPaint,
      "Planned ship upgrade prices are {advancedPrice} Pi for Advanced and {elitePrice} Pi for Elite.",
    ],
  },
  {
    id: "nfts", label: "NFTs", title: "NFTs",
    intro: "NFT issuance is planned for Mainnet. In-game collection cards can be saved as images.",
    details: [
      "Per boss, the Victory Edition has {victory} copies and is free after a confirmed win. The Holo Edition has {holo} copies at a planned price of {price} Pi each.",
      "Platinum and Diamond are planned to unlock for purchase after {platinumWins} and {diamondWins} confirmed wins against the same boss, respectively.",
      "Ship NFTs are planned for the free Grey Scout, eligible Standard ships acquired with Shards, and eligible Advanced and Elite upgrades. Elite requires Advanced.",
      "Planned ship upgrade prices are {advancedPrice} Pi for Advanced and {elitePrice} Pi for Elite.",
      "Each ship model has up to {standard} Standard, {advanced} Advanced and {elite} Elite NFTs.",
    ],
  },
  {
    id: "features", label: "Progress & settings", title: "Find your way around",
    intro: "The home screen opens Hangar, Shop, Weapons, Power-ups, Progress, Rewards and Top 100.",
    details: [
      "Progress shows Career Score, Best Run with its level, highest stage and defeated enemies. Rewards shows your collection and service rank. Top 100 ranks pilots by Career Score from verified completed runs. Earlier records remain available.",
      "In System, choose language, touch-control side, sensitivity and ship start height. Music, effects volume and reduced visual effects have their own controls.",
      "Confirmed rewards are saved in your Pi account. Admin test runs are excluded from collection progress.",
    ],
  },
] as const;

export type GuideTopic = (typeof topics)[number]["id"];
const destinationLabels = {
  shop: "Ship shop", hangar: "Your fleet", weapons: "Weapons", powers: "Power-ups",
  rewards: "Rewards", cards: "Card collection", galaxy: "Galaxy map", nfts: "NFTs", progress: "Progress",
} as const;
type Destination = keyof typeof destinationLabels;
const related: Partial<Record<GuideTopic, readonly Destination[]>> = {
  overview: ["shop", "cards", "galaxy", "nfts"], visuals: ["hangar", "cards"],
  boosts: ["weapons", "powers"], earnings: ["rewards"], collection: ["cards", "rewards", "nfts"],
  hangar: ["shop", "hangar"], nfts: ["nfts", "shop"], features: ["progress", "galaxy"],
};
const advancedOffer = hangarCatalog.find(offer => offer.kind === "ship_upgrade" && offer.stage === 2)!;
const eliteOffer = hangarCatalog.find(offer => offer.kind === "ship_upgrade" && offer.stage === 3)!;
type GameGuideProps = {
  onClose: () => void; initialTopic: GuideTopic; backLabel: string;
  onNavigate: (destination: Destination) => void; nftPreviewAvailable: boolean; ownerTestnet: boolean; standardModelsAvailable: number;
  bossWins: RewardProgress["bossWins"];
};

const GameGuide = ({ onClose, initialTopic, backLabel, onNavigate, nftPreviewAvailable, ownerTestnet, standardModelsAvailable, bossWins }: GameGuideProps) => {
  const { locale, t } = useLocale();
  const [selected, setSelected] = useState<GuideTopic>(initialTopic);
  const topic = topics.find(item => item.id === selected) ?? topics[0];
  const destinations = (related[topic.id] ?? []).filter(destination => destination !== "nfts" || nftPreviewAvailable);
  const number = new Intl.NumberFormat(locale).format;
  const pi = new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format;
  const values = {
    window: DOUBLE_KILL_WINDOW_MS, score: DOUBLE_KILL_SCORE, shards: DOUBLE_KILL_SHARDS,
    ...powerSeconds, levels: BOSS_STICKER_COUNT, stages: MAX_DIFFICULTY_LEVEL,
    hulls: standardModelsAvailable,
    victory: number(bossNftEditions.victory.supply), holo: number(bossNftEditions.holo.supply),
    platinumWins: number(premiumBossEditions.platinum.requiredWins), diamondWins: number(premiumBossEditions.diamond.requiredWins),
    price: pi(bossNftEditions.holo.pricePi), advancedPrice: pi(advancedOffer.pricePi), elitePrice: pi(eliteOffer.pricePi),
    standard: number(shipNftMaxSupply.Standard), advanced: number(shipNftMaxSupply.Advanced), elite: number(shipNftMaxSupply.Elite),
  };

  return <div className="info-panel" role="dialog" aria-modal="true" aria-labelledby="info-title">
    <div className="info-panel-content guide-panel-content">
      <button className="close-button" type="button" onClick={onClose} aria-label={t(backLabel)}>×</button>
      <h2 id="info-title">{t("How to Play")}</h2>
      <label className="guide-topic-picker">
        <span>{t("Guide topics")}</span>
        <select value={selected} onChange={event => setSelected(event.target.value as GuideTopic)}>
          {topics.map(item => <option key={item.id} value={item.id}>{t(item.label)}</option>)}
        </select>
      </label>
      <nav className="guide-topics" aria-label={t("Guide topics")}>
        {topics.map(item => <button key={item.id} type="button" className={selected === item.id ? "guide-topic is-active" : "guide-topic"} aria-pressed={selected === item.id} onClick={() => setSelected(item.id)}>{t(item.label)}</button>)}
      </nav>
      <section className="guide-detail" aria-live="polite" aria-labelledby="guide-section-title" key={topic.id}>
        <h3 id="guide-section-title">{t(topic.title)}</h3>
        <p>{t(topic.intro)}</p>
        {destinations.length > 0 && <nav className="guide-related" aria-label={t("Game navigation")}>
          {destinations.map(destination => <button key={destination} className="button button-secondary" type="button" onClick={() => onNavigate(destination)}>{t(destinationLabels[destination])}</button>)}
        </nav>}
        {topic.id === "visuals" && <div className="guide-ship-gallery">
          {([1, 2, 3] as const).map(stage => <figure key={stage}>
            <ShipPortrait src={shipEvolutionAsset(0, stage)} name={t(stage === 1 ? "Standard ship" : stage === 2 ? "Advanced ship" : "Elite ship")} />
            <figcaption>{t(shipNftEditions[stage - 1].toUpperCase())}</figcaption>
          </figure>)}
          <figure className="guide-boss-example">
            <BossPortrait id={1} silhouette={(bossWins[1] ?? 0) <= 0} />
            <figcaption>#01 · {bossName(1, locale)}</figcaption>
          </figure>
        </div>}
        {(topic.id === "boosts" || topic.id === "controls") && <WeaponTutorial />}
        {topic.id === "survival" && <BossPhaseGuide bossWins={bossWins} />}
        <ul>
          {topic.id === "collection" && !ownerTestnet && <li>{t("The first {count} boss cards are available to unlock.", { count: RELEASED_BOSS_CARDS })}</li>}
          {topic.details.map(detail => <li key={detail}>{t(detail, values)}</li>)}
          {topic.id === "hangar" && shipSaveNetwork === "testnet" && <>
            <li>{t("With a connected Pi account, regular Testnet pilots can buy Twin Laser and Rapid Twin charges with Test-Pi. Verified owner access also opens Triple Laser, Plasma, start power-ups, armor and ship upgrades.")}</li>
            <li>{t("Choose 1, 5 or 10 charges, or enter a quantity from 1 to {max} before confirming a Test-Pi purchase.", { max: MAX_CHARGE_QUANTITY })}</li>
          </>}
        </ul>
      </section>
      <button className="button button-secondary guide-back" type="button" onClick={onClose}><span className="guide-back-arrow" aria-hidden="true">←</span>{t(backLabel)}</button>
    </div>
  </div>;
};

export default GameGuide;
