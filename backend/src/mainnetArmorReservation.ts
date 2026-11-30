import { createHash } from "node:crypto";
import { findOffer } from "./hangarCatalog";
import { chargePayment } from "./chargePurchase";

type OfferReference = { id?: string; kind?: string } | undefined;
type ReservationResult = {
  reserved: boolean;
  error?: "already_owned" | "armor_purchase_pending" | "armor_reservation_unavailable" | "invalid_armor_reservation";
};

// These two existing permanent benefits are not consumables. The reservation
// lives on the order itself and has no TTL: an uncertain Pi approval must never
// make the same benefit available to a second payment.
const armorIds = new Set(["armor_hull_mk1", "armor_hull_mk2"]);
export function permanentArmorReservationKey(uid: unknown, offer: OfferReference, network: unknown): string | null {
  if (network !== "Pi Network" || typeof uid !== "string" || !uid ||
      offer?.kind !== "armor" || typeof offer.id !== "string" || !armorIds.has(offer.id) ||
      findOffer(offer.id)?.kind !== "armor") return null;
  return createHash("sha256").update(JSON.stringify(["Pi Network", uid, offer.id])).digest("hex");
}

export async function reserveMainnetArmorOrder(
  req: any, payment: any, offer: OfferReference, baseOrder: Record<string, unknown>,
): Promise<ReservationResult> {
  const uid = req.session?.currentUser?.uid;
  const key = permanentArmorReservationKey(uid, offer, payment?.network);
  const canonical = findOffer(offer?.id);
  const purchase = canonical && chargePayment(canonical, payment?.metadata);
  const id = payment?.identifier;
  if (!key || !canonical || canonical.kind !== "armor" ||
      String(req.headers?.["x-cryptoid-app-network"] || "").toLowerCase() === "testnet" ||
      typeof id !== "string" || !/^[a-zA-Z0-9_-]{1,100}$/.test(id) || payment.user_uid !== uid ||
      payment.direction !== "user_to_app" || payment.metadata?.productId !== canonical.id ||
      !purchase || purchase.quantity !== 1 || payment.amount !== canonical.pricePi ||
      payment.status?.cancelled || payment.status?.user_cancelled) {
    return { reserved: false, error: "invalid_armor_reservation" };
  }
  const orders = req.app?.locals?.orderCollection;
  if (!orders) return { reserved: false, error: "armor_reservation_unavailable" };
  try {
    const existing = await orders.findOne({ pi_payment_id: id });
    if (existing && (existing.user !== uid || existing.product_id !== canonical.id || existing.cancelled ||
        existing.payment_network && existing.payment_network !== "Pi Network" ||
        existing.mainnet_armor_reservation_key && existing.mainnet_armor_reservation_key !== key)) {
      return { reserved: false, error: "invalid_armor_reservation" };
    }
    // Old Mainnet orders may predate the reservation field. Preserve the prior
    // treatment of unclassified receipts, while excluding known Testnet orders.
    const otherOrder = () => orders.findOne({ user: uid, product_id: canonical.id,
      pi_payment_id: { $ne: id }, payment_network: { $ne: "Pi Testnet" },
      owner_testnet_catalog: { $ne: true }, cancelled: { $ne: true } });
    const refuseOverlap = (other: any): ReservationResult => ({ reserved: false,
      error: other.paid === true ? "already_owned" : "armor_purchase_pending" });
    const before = await otherOrder();
    if (before) return refuseOverlap(before);
    const insert = { ...baseOrder };
    delete insert.mainnet_armor_reservation_key;
    const written = await orders.updateOne({ pi_payment_id: id, user: uid, product_id: canonical.id }, {
      $setOnInsert: { ...insert, pi_payment_id: id, user: uid, product_id: canonical.id,
        payment_network: "Pi Network", paid: false, quantity: 1 },
      $set: { mainnet_armor_reservation_key: key },
    }, { upsert: true });
    if (written?.acknowledged === false || written?.matchedCount !== 1 && written?.upsertedCount !== 1) {
      return { reserved: false, error: "armor_reservation_unavailable" };
    }
    // The unique partial reservation-key index arbitrates concurrent new
    // orders. This second read also rejects a legacy unkeyed overlap observed
    // during the reservation. Keep this claim on ambiguity; only an actual
    // Pi-confirmed unpaid cancellation may remove it.
    const after = await otherOrder();
    return after ? refuseOverlap(after) : { reserved: true };
  } catch (error: any) {
    return { reserved: false, error: error?.code === 11000 ? "armor_purchase_pending" : "armor_reservation_unavailable" };
  }
}
