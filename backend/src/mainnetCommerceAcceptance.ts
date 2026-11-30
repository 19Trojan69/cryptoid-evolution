import { createHash, randomBytes } from "node:crypto";
import type { Request, Router } from "express";
import { canAdmin } from "./adminAccess";
import { chargePayment } from "./chargePurchase";
import { findOffer } from "./hangarCatalog";
import { mainnetConfiguration, type MainnetConfiguration } from "./mainnetEvidence";
import { initializeCommerceRecord, inspectMainnetCommerceReadiness, MAINNET_COMMERCE_RELEASE_ID,
  readMainnetCommerceRecord, unavailableCommerceReadiness } from "./mainnetCommerce";
import { rewardNetwork } from "./rewardNetwork";

const PLAN_LIFETIME_MS = 10 * 60_000;
const paymentIdentifier = (value: unknown): value is string => typeof value === "string" && /^[a-zA-Z0-9_-]{1,100}$/.test(value);
const bindingSlot = (binding: MainnetConfiguration) => createHash("sha256").update(JSON.stringify(binding)).digest("hex");
type AcceptancePlan = MainnetConfiguration & {
  id: string; network: "Pi Network"; productId: "weapon_twin"; quantity: 1; weaponModel: 2; amount: number;
  epoch: number; createdAt: Date; validUntil: Date; paymentId?: string; claimedAt?: Date;
};

const canonicalQuote = () => {
  const offer = findOffer("weapon_twin");
  const purchase = offer && chargePayment(offer, { quantity: 1, weaponModel: 2 });
  // A catalog change requires a new reviewed acceptance design, not an
  // unnoticed change to what the owner's confirmation purchases.
  return offer?.kind === "weapon" && offer.pricePi === 0.15 && purchase?.amount === 0.15 ? purchase : null;
};
function validPlan(value: any, binding: MainnetConfiguration): value is AcceptancePlan {
  const created = value?.createdAt instanceof Date ? value.createdAt.getTime() : NaN;
  const expires = value?.validUntil instanceof Date ? value.validUntil.getTime() : NaN;
  return Boolean(value && /^[a-f0-9]{32}$/.test(value.id) && Object.entries(binding).every(([key, entry]) => value[key] === entry)
    && value.network === "Pi Network" && value.productId === "weapon_twin" && value.quantity === 1 && value.weaponModel === 2
    && value.amount === 0.15 && Number.isSafeInteger(value.epoch) && value.epoch >= 0
    && Number.isFinite(created) && created <= Date.now() && expires > created && expires - created === PLAN_LIFETIME_MS
    && (value.paymentId === undefined || paymentIdentifier(value.paymentId)));
}
const planStatus = (plan: AcceptancePlan, epoch: number, active = true) => plan.paymentId ? "claimed"
  : !active || plan.epoch !== epoch ? "revoked" : plan.validUntil.getTime() <= Date.now() ? "expired" : "open";
const publicPlan = (plan: AcceptancePlan, epoch: number, active: boolean) => ({
  id: plan.id, status: planStatus(plan, epoch, active), productId: plan.productId, quantity: plan.quantity, weaponModel: plan.weaponModel,
  amount: plan.amount, network: plan.network, appId: plan.appId, walletAddress: plan.walletAddress,
  codeRevision: plan.codeRevision, expiresAt: plan.validUntil.toISOString(), ...(plan.paymentId ? { paymentId: plan.paymentId } : {}),
});

async function acceptanceContext(req: Request) {
  const binding = mainnetConfiguration();
  const readiness = await inspectMainnetCommerceReadiness(req, true);
  const owner = Boolean(binding && req.session.currentUser?.uid === binding.ownerUid && await canAdmin(req));
  const state = await readMainnetCommerceRecord(req);
  const slot = binding && bindingSlot(binding);
  const plan = slot ? state.acceptancePlans?.[slot] : undefined;
  if (plan && (!binding || !validPlan(plan, binding))) throw new Error("invalid_acceptance_plan");
  const activeSlot = state.activeAcceptanceSlot;
  const previous = activeSlot && activeSlot !== slot ? state.acceptancePlans?.[activeSlot] : undefined;
  let previousUnresolved = false;
  if (activeSlot && activeSlot !== slot) {
    if (!previous || typeof previous.ownerUid !== "string" || !validPlan(previous, {
      appId: previous.appId, walletAddress: previous.walletAddress, codeRevision: previous.codeRevision,
      ownerUid: previous.ownerUid, keyFingerprint: previous.keyFingerprint,
    })) throw new Error("invalid_previous_acceptance_plan");
    if (previous.paymentId) {
      const order = await req.app.locals.orderCollection.findOne({ pi_payment_id: previous.paymentId, user: previous.ownerUid,
        payment_network: "Pi Network", product_id: "weapon_twin", quantity: 1, weapon_model: 2,
        payment_amount_pi: 0.15, to_address: previous.walletAddress, mainnet_acceptance_plan_id: previous.id });
      // A claimed-but-unsettled old revision/key cannot silently make a second
      // checkout possible. Missing orders and uncertain approvals remain held.
      previousUnresolved = !order || !(order.cancelled === true && order.paid === false
        || order.paid === true && /^[a-f0-9]{64}$/i.test(order.txid) && Number.isFinite(new Date(order.completed_at).getTime()));
    } else previousUnresolved = previous.epoch === state.acceptanceEpoch && previous.validUntil.getTime() > Date.now();
  }
  return { binding, readiness, owner, state, slot, previous, previousUnresolved, plan: plan as AcceptancePlan | undefined };
}
const status = (context: Awaited<ReturnType<typeof acceptanceContext>>) => ({
  available: context.readiness.ready && context.owner && Boolean(canonicalQuote()) && !context.plan?.paymentId && !context.previousUnresolved,
  checks: context.readiness.checks,
  ...(context.previousUnresolved ? { blockedReason: "previous_acceptance_unresolved" } : {}),
  plan: context.plan ? publicPlan(context.plan, context.state.acceptanceEpoch, context.state.activeAcceptanceSlot === context.slot) : null,
});

// Both routes are mounted after the existing fresh verified-owner middleware.
// Merely viewing status never creates or renews a plan, approval or receipt.
export function mountMainnetCommerceAcceptance(router: Router) {
  router.get("/mainnet-commerce-acceptance", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (rewardNetwork(req) !== "mainnet") return res.status(403).json({ error: "mainnet_admin_required" });
    try { return res.json(status(await acceptanceContext(req))); }
    catch { return res.status(503).json({ error: "mainnet_acceptance_unavailable", available: false,
      checks: unavailableCommerceReadiness().checks, plan: null }); }
  });
  router.post("/mainnet-commerce-acceptance", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (rewardNetwork(req) !== "mainnet") return res.status(403).json({ error: "mainnet_admin_required" });
    if (req.body?.action !== "prepare" || req.body?.confirm !== true || Object.keys(req.body).some(key => !["action", "confirm"].includes(key))) {
      return res.status(400).json({ error: "confirm_mainnet_acceptance" });
    }
    try {
      const context = await acceptanceContext(req);
      if (!status(context).available) return res.status(409).json({ error: "mainnet_acceptance_not_available", ...status(context) });
      const { binding, state, slot, plan } = context;
      if (!binding || !slot) throw new Error("acceptance_binding_missing");
      if (plan && planStatus(plan, state.acceptanceEpoch, state.activeAcceptanceSlot === slot) === "open") return res.json(status(context));
      const now = new Date();
      const next: AcceptancePlan = { ...binding, id: randomBytes(16).toString("hex"), network: "Pi Network",
        productId: "weapon_twin", quantity: 1, weaponModel: 2, amount: 0.15, epoch: state.acceptanceEpoch,
        createdAt: now, validUntil: new Date(now.getTime() + PLAN_LIFETIME_MS) };
      await initializeCommerceRecord(req);
      const path = `acceptancePlans.${slot}`;
      const result = await req.app.locals.adminCollection.updateOne({
        _id: MAINNET_COMMERCE_RELEASE_ID, revision: state.revision, acceptanceEpoch: state.acceptanceEpoch,
        ...(plan ? { [`${path}.id`]: plan.id, [`${path}.paymentId`]: { $exists: false } } : { [path]: { $exists: false } }),
        ...(state.activeAcceptanceSlot ? { activeAcceptanceSlot: state.activeAcceptanceSlot,
          ...(context.previous ? { [`acceptancePlans.${state.activeAcceptanceSlot}.paymentId`]: context.previous.paymentId ?? { $exists: false } } : {}),
        } : { activeAcceptanceSlot: { $exists: false } }),
      }, { $set: { [path]: next, activeAcceptanceSlot: slot } });
      if (result.matchedCount !== 1) return res.status(409).json({ error: "mainnet_acceptance_changed", ...status(await acceptanceContext(req)) });
      return res.json(status(await acceptanceContext(req)));
    } catch { return res.status(503).json({ error: "mainnet_acceptance_unavailable", available: false,
      checks: unavailableCommerceReadiness().checks, plan: null }); }
  });
}

// The only first-payment exception: same normal checkout, exact authoritative
// Pi metadata, verified owner and all commerce prerequisites except its own
// future checkout evidence. It does not make either public release ready.
export async function claimMainnetCommerceAcceptance(req: Request, payment: any): Promise<string | null> {
  if (rewardNetwork(req) !== "mainnet" || !paymentIdentifier(payment?.identifier) || !canonicalQuote()) return null;
  const metadata = payment.metadata;
  if (!metadata || Object.keys(metadata).sort().join(",") !== "mainnetAcceptancePlanId,productId,quantity,weaponModel"
    || metadata.productId !== "weapon_twin" || metadata.quantity !== 1 || metadata.weaponModel !== 2
    || typeof metadata.mainnetAcceptancePlanId !== "string") return null;
  const context = await acceptanceContext(req);
  const { binding, plan, state, slot } = context;
  if (!binding || !plan || !slot || !context.owner || !context.readiness.ready || plan.id !== metadata.mainnetAcceptancePlanId
    || payment.user_uid !== binding.ownerUid || payment.network !== "Pi Network" || payment.direction !== "user_to_app"
    || payment.to_address !== binding.walletAddress || payment.amount !== 0.15 || payment.status?.cancelled || payment.status?.user_cancelled) return null;
  const path = `acceptancePlans.${slot}`;
  const result = await req.app.locals.adminCollection.updateOne({
    _id: MAINNET_COMMERCE_RELEASE_ID, acceptanceEpoch: state.acceptanceEpoch, activeAcceptanceSlot: slot,
    [`${path}.id`]: plan.id, [`${path}.epoch`]: state.acceptanceEpoch, [`${path}.validUntil`]: { $gt: new Date() },
    $or: [{ [`${path}.paymentId`]: { $exists: false } }, { [`${path}.paymentId`]: payment.identifier }],
  }, { $set: { [`${path}.paymentId`]: payment.identifier, ...(!plan.paymentId ? { [`${path}.claimedAt`]: new Date() } : {}) } });
  return result.matchedCount === 1 ? plan.id : null;
}
