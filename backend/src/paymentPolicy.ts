// During Testnet testing only the first two purchased weapon tiers are enabled.
// Triple and Plasma remain MAINNET READY; their higher tiers can still appear
// through collected in-game weapon upgrades.
const TESTNET_WEAPON_IDS = new Set(["weapon_twin", "weapon_rapid_twin"]);
const OWNER_TESTNET_WEAPON_IDS = new Set([...TESTNET_WEAPON_IDS, "weapon_triple", "weapon_plasma"]);

// A new catalog kind or future product is never implicitly included in the
// independently released commerce scope. Ship/NFT offers keep the legacy gate.
const NON_NFT_MAINNET_KINDS: Readonly<Record<string, string>> = Object.freeze({
  weapon_twin: "weapon", weapon_rapid_twin: "weapon", weapon_triple: "weapon", weapon_plasma: "weapon",
  start_shield: "power", start_rapid: "power", start_overdrive: "power", start_emp: "power", start_bomb: "power",
  armor_hull_mk1: "armor", armor_hull_mk2: "armor",
});
export const isNonNftMainnetOffer = (offer: { id?: string; kind: string } | undefined) =>
  Boolean(offer && typeof offer.id === "string" && Object.prototype.hasOwnProperty.call(NON_NFT_MAINNET_KINDS, offer.id)
    && NON_NFT_MAINNET_KINDS[offer.id] === offer.kind);

export const isTestnetWeaponPurchaseEnabled = (offer: { id?: string; kind: string } | undefined, ownerTestnet = false) =>
  offer?.kind === "weapon" && typeof offer.id === "string" &&
  (ownerTestnet === true ? OWNER_TESTNET_WEAPON_IDS : TESTNET_WEAPON_IDS).has(offer.id);

export const testPiPurchaseAllowed = (offer: { id?: string; kind: string } | undefined, network: unknown, ownerTestnet = false) =>
  network === "Pi Testnet" && Boolean(offer && (isTestnetWeaponPurchaseEnabled(offer, ownerTestnet) ||
    ownerTestnet === true && ["power", "armor", "ship_upgrade"].includes(offer.kind)));

// Both flags are presentation hints only; the server verifies the corresponding
// independent persisted release and readiness before approving a payment.
export const piPurchaseAllowed = (
  offer: { id?: string; kind: string } | undefined,
  network: "Pi Network" | "Pi Testnet",
  options: { ownerTestnet?: boolean; mainnetReleased?: boolean; mainnetCommerceReleased?: boolean } = {},
) => network === "Pi Testnet"
  ? testPiPurchaseAllowed(offer, network, options.ownerTestnet)
  : options.mainnetReleased === true && Boolean(offer && ["weapon", "power", "armor", "ship_upgrade"].includes(offer.kind))
    || options.mainnetCommerceReleased === true && isNonNftMainnetOffer(offer);
