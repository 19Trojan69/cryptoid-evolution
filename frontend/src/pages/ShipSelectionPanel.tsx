import { paintSource } from '../locales/paint';
import type { CSSProperties } from "react";
import ShipPreview from "./ShipPreview";
import PiPrice from "../components/PiPrice";
import { allPlayerColors, fleetCount, playerColors, shipFactoryPaint, shipPaintAvailable, shipPaintForSelection, standardHullAvailable, standardShipPrice, type PlayerColorId, type ShipFleet } from "./shipFleet";
import { stagePickupRadiusBonus, type ShipStage } from "./shipEvolution";
import { standardHullInventoryColor, vanguardMetallic } from '../../../backend/src/shipLivery.ts';
import { shipNftEditions } from "../../../backend/src/shipNftCatalog";
import { shipNftCopy } from "../locales/shipNft";
import { shipNftMainnetVisible } from "./shipNftVisibility";
import { attributesForHull, shipBaseFirepower } from "./shipAttributes";

type Skin = typeof import("./shipFleet").playerSkins[number];
type ShipUpgradeOffer = { description: string; pricePi: number; shipIndex?: number; stage?: 2 | 3 };

type Props = {
  view: "shop" | "hangar";
  skin: Skin;
  focusStage: ShipStage;
  ownedStage: ShipStage;
  fleet: ShipFleet;
  shards: number;
  locale: string;
  offers: ShipUpgradeOffer[];
  adminPreview?: boolean;
  mainnetReleased?: boolean;
  ownerTestnet?: boolean;
  purchaseBusy?: boolean;
  paymentNetwork?: "mainnet" | "testnet";
  upgradesPurchasable?: boolean;
  onBuyUpgrade?: (stage: 2 | 3) => void;
  message: string;
  selectedSkinId: string;
  selectedColorId?: PlayerColorId;
  selectedStage?: ShipStage;
  previewColorId?: PlayerColorId;
  selectionConfirmed?: boolean;
  t: (source: string) => string;
  onStageChange: (stage: ShipStage) => void;
  onColorChange: (color: PlayerColorId) => void;
  onBuyStandard: () => void;
  onEquipPreview: (stage: ShipStage, color: PlayerColorId) => void;
  onOpenShop: (stage: ShipStage) => void;
};


export default function ShipSelectionPanel({
  view, skin, focusStage, ownedStage, fleet, shards, locale, offers,
  adminPreview, mainnetReleased = false, ownerTestnet = false,
  purchaseBusy, paymentNetwork = "mainnet", upgradesPurchasable = false, onBuyUpgrade, message, selectedSkinId, selectedColorId, selectedStage = 1, previewColorId, selectionConfirmed = true, t, onStageChange, onColorChange,
  onBuyStandard, onEquipPreview, onOpenShop,
}: Props) {
  const hullCount = fleetCount(fleet, skin.id);
  const stage = focusStage;
  const price = standardShipPrice(skin);
  const stageLabel = (value: ShipStage) => t(shipNftEditions[value - 1].toUpperCase());
  const shardPrice = price.toLocaleString(locale);
  const piPrice = (amount: number) => <PiPrice amount={amount} locale={locale} testnet={paymentNetwork === "testnet"} />;
  const standardAvailable = standardHullAvailable(skin.id, mainnetReleased, ownerTestnet || adminPreview);
  const offerFor = (level: ShipStage) => offers.find(offer => offer.shipIndex === skin.sprite && offer.stage === level);
  const focusedOffer = offerFor(stage);
  const nftCopy = shipNftCopy(locale);
  const nftPurchaseNote = stage > 1 ? nftCopy.upgrade : skin.price === 0 ? nftCopy.starter : nftCopy.standard;
  const advancedOffer = offerFor(2);
  const factoryPaint = shipFactoryPaint(skin.id);
  const metallic = factoryPaint.id === vanguardMetallic.id;
  const showPaint = view === "shop" && hullCount > 0 && !adminPreview;
  const selectedPaint = shipPaintForSelection(skin.id, selectedSkinId === skin.id ? selectedColorId : undefined, fleet);
  const color = showPaint && previewColorId ? shipPaintForSelection(skin.id, previewColorId, fleet) : selectedPaint;
  const basePaints = [...playerColors, factoryPaint];
  const paints = showPaint ? [...basePaints, ...allPlayerColors.filter(paint =>
    paint.id !== standardHullInventoryColor && shipPaintAvailable(skin.id, paint.id)
    && !basePaints.some(base => base.id === paint.id) && fleetCount(fleet, skin.id, paint.id) > 0)] : [];
  const description = stage === 1 ? t("Single fire. No free enemy projectile hits. An active shield protects against shots and ship collisions.") : t(focusedOffer?.description ?? "");
  const stageOwned = hullCount > 0 && ownedStage >= stage;
  const upgradeAvailable = Boolean(upgradesPurchasable && focusedOffer && onBuyUpgrade);
  const locked = stage === 1 ? !standardAvailable : !stageOwned && !upgradeAvailable;
  const status = stageOwned ? t("Stage owned") : t("Stage not owned");
  const attributes = attributesForHull(skin.id);
  const firepower = shipBaseFirepower(skin.id, stage);
  const baseline = shipBaseFirepower("grey-scout", 1);
  const compared = Math.round((firepower / shipBaseFirepower(selectedSkinId, selectedStage) - 1) * 100);
  const percent = (value: number) => new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 0 }).format(value / 100);
  const role = attributes.role === "power" ? t("Power-focused hull") : attributes.role === "rapid" ? t("Rapid-fire hull") : t("Balanced hull");
  const roleDescription = attributes.role === "power"
    ? t("Stronger individual shots are this hull's main advantage.")
    : attributes.role === "rapid" ? t("Faster automatic firing is this hull's main advantage.")
      : t("Balanced shot strength and firing cadence.");

  const equipped = selectedSkinId === skin.id && stage === selectedStage && color.id === selectedPaint.id && selectionConfirmed;
  const canEquip = Boolean(adminPreview || stageOwned);
  const showPurchase = view === "shop" && !adminPreview && (stage > 1 || !hullCount || shipNftMainnetVisible);

  return <div className="ship-one-screen ship-compact-configuration" data-stage={stage}>
    <div className="ship-version-tabs" role="group" aria-label={t("Three ship stages")}>
      {([1, 2, 3] as const).map(level => <button key={level} type="button" aria-pressed={stage === level}
        data-owned={Boolean(hullCount && ownedStage >= level)} onClick={() => onStageChange(level)}>
        <strong>{stageLabel(level)}</strong>
        <small>{hullCount && ownedStage >= level ? t("Owned") : level === 1 ? `◆ ${shardPrice}` : offerFor(level) ? piPrice(offerFor(level)!.pricePi) : t("Price unavailable")}</small>
      </button>)}
    </div>
    <div className="ship-one-hero">
      <div className="ship-one-info">
        <h3>{skin.name} <small>· {stageLabel(stage)}{metallic && ` · ${t(paintSource(factoryPaint.name))}`}</small></h3>
        <strong className="ship-stage-status" data-owned={stageOwned}>{status}{stage === 1 && hullCount > 0 ? ` ×${hullCount}` : ""}</strong>
      </div>
      <div className="ship-one-art-wrap" role="img" aria-label={`${skin.name} · ${stageLabel(stage)} · ${t(paintSource(color.name))}`}>
        <span className="ship-one-art-frame">
          <span className="ship-one-art">
            <ShipPreview sprite={skin.sprite} color={color.id} stage={stage} />
          </span>
        </span>
      </div>
      <div className="ship-configuration-summary">
        {showPaint && <div className="ship-one-colors">
          <div className="ship-one-colors-heading"><strong>{t("Color variants")}</strong><span>{t(paintSource(color.name))}</span></div>
          <div className="ship-color-dots" role="group" aria-label={t("Color variants")}>
            {paints.map(paint => <button key={paint.id} type="button" aria-pressed={paint.id === color.id}
              aria-label={t(paintSource(paint.name))} title={t(paintSource(paint.name))} style={{ "--paint": paint.glow } as CSSProperties}
              onClick={() => onColorChange(paint.id)}><span aria-hidden="true">{paint.id === color.id ? "✓" : ""}</span></button>)}
          </div>
        </div>}
        {showPurchase && <div className="ship-inline-purchase">
          {locked && <p className="ship-lock-notice"><strong>{t("Purchases locked")}</strong> · <span className="mainnet-ready-badge">{t("PLANNED FOR MAINNET")}</span></p>}
          {(stage > 1 || !hullCount) && <span className="ship-purchase-price">{stage === 1
            ? `◆ ${shardPrice} ${t("Shards")}`
            : focusedOffer ? <>{!upgradeAvailable && <>{t("Planned price")} · </>}{piPrice(focusedOffer.pricePi)}</> : t("Price unavailable")}</span>}
          {shipNftMainnetVisible && (stage === 1 || focusedOffer) && <small className="ship-nft-purchase-note">
            <strong>{`${skin.name} ${stageLabel(stage)} NFT`}</strong> · {metallic ? t(paintSource(factoryPaint.name)) : nftCopy.livery}. {nftPurchaseNote} {nftCopy.account}
          </small>}
          {stage === 1 ? !hullCount && <>
            <button className="button button-secondary ship-shard-button" type="button" onClick={onBuyStandard} aria-label={`${t("Buy ship")} · ${skin.name} · ${shardPrice} ${t("Shards")}`} aria-busy={purchaseBusy || undefined} disabled={purchaseBusy || !standardAvailable || shards < price}>
              {t("Buy ship")}
            </button>
            {standardAvailable && shards < price && <small className="ship-shortfall">◆ {(price - shards).toLocaleString(locale)} {t("more Shards needed")}</small>}
          </> : <>
            {!stageOwned && (upgradeAvailable ? <button className="button button-secondary" type="button"
              disabled={purchaseBusy || hullCount === 0 || stage === 3 && ownedStage < 2}
              onClick={() => { if (stage > 1 && hullCount > 0 && (stage === 2 || ownedStage >= 2)) onBuyUpgrade?.(stage); }}>
              {t("Buy for")} {focusedOffer && piPrice(focusedOffer.pricePi)}
            </button> : <button className="button button-secondary" type="button" disabled>{t("Purchases locked")}</button>)}
            {stage === 3 && advancedOffer && focusedOffer && <small>{t("Requires Stage 2")} · {t("Total with Advanced")}: {piPrice(advancedOffer.pricePi + focusedOffer.pricePi)}</small>}
          </>}
        </div>}
        <div className="ship-version-benefits">
          <span><b aria-hidden="true">{stage === 1 ? "Ⅰ" : stage === 2 ? "Ⅱ" : "Ⅱ+"}</b>{t(stage === 1 ? "Single laser" : "Twin Laser")}</span>
          <span><b>+{percent(stagePickupRadiusBonus(stage))}</b>{t("Power-up pickup radius")}</span>
        </div>
        <div className="ship-hull-characteristics" aria-label={t("Hull characteristics")}>
          <strong className="ship-hull-role">{role}</strong>
          <dl className="ship-hull-stats">
            <div><dt>{t("Shot damage bonus")}</dt><dd>+{percent(attributes.damageBonus)}</dd></div>
            <div><dt>{t("Fire rate bonus")}</dt><dd>+{percent(attributes.fireRateBonus)}</dd></div>
            <div><dt>{t("Base firepower")}</dt><dd>{percent(firepower / baseline * 100)}</dd></div>
          </dl>
          <p className="ship-hull-comparison" data-improved={compared > 0}>{t("Compared with equipped ship")}: <b>{compared > 0 ? "+" : ""}{percent(compared)}</b></p>
        </div>
        <details className="ship-configuration-details"><summary>{t("Ship details")}</summary>
          <p className="ship-configuration-description">{roleDescription}</p>
          <p className="ship-configuration-description">{description}</p>
          <p className="ship-configuration-description">{t("Hull bonuses also apply to weapon upgrades and power-ups.")}</p>
          <p className="ship-configuration-description">{t("Base firepower compares total damage per second before accuracy and enemy protection.")}</p>
        </details>
      </div>
    </div>
    {(view === "hangar" || adminPreview || canEquip) && <div className="ship-one-checkout">
      {adminPreview
        ? <button className="button button-secondary" type="button" onClick={() => onEquipPreview(stage, color.id)}>{t("Equip for next mission")}</button>
        : <>
          {canEquip && <button className="button button-secondary ship-equip-button" type="button" onClick={() => onEquipPreview(stage, color.id)} disabled={equipped || purchaseBusy}>{t(equipped ? "EQUIPPED" : "Select")}</button>}
          {view === "hangar" && ownedStage < 3 && <button className="button button-secondary ship-upgrade-button" type="button" onClick={() => onOpenShop(stage > ownedStage ? stage : ownedStage < 2 ? 2 : 3)}>{t("Shop")} · {stageLabel(stage > ownedStage ? stage : ownedStage < 2 ? 2 : 3)} ›</button>}
          {view === "hangar" && !canEquip && stage <= ownedStage && <button className="ship-standard-return" type="button" onClick={() => onStageChange(ownedStage)}>{stageLabel(ownedStage)} ›</button>}
        </>}
    </div>}
    {message && <p className="hangar-message" role="status">{message}</p>}
    <details className="ship-rules"><summary>{t("Shield & protection")}</summary><p>{t("Ship stages do not absorb hits. Active shields protect separately; armor determines your maximum hearts. The larger pickup radius applies only to normal power-ups, not boss hearts or bonus targets.")}</p></details>
  </div>;
}
