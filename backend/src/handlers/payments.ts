import { Router } from "express";
import { platformAPIClientForRequest } from "../services/platformAPIClient";
import { findOffer, purchasePrerequisite } from "../hangarCatalog";
import "../types/session";
import { canUseOwnerTestnetCatalog, isAdminMode, ownerTestnetOrderScope } from "../adminAccess";
import { isNonNftMainnetOffer, testPiPurchaseAllowed } from "../paymentPolicy";
import { paymentSnapshot } from "../paymentRecords";
import { readPaymentReceipt } from "../paymentReceipt";
import { capturePurchaseQuote } from "../purchaseQuote";
import { chargePayment } from "../chargePurchase";
import { loadPlayerSave } from "./progress";
import { shipForSprite } from "../playerSave";
import { mainnetPurchasesReleased } from "../mainnetRelease";
import { mainnetCommercePurchasesReleased } from "../mainnetCommerce";
import { claimMainnetCommerceAcceptance } from "../mainnetCommerceAcceptance";
import { permanentArmorReservationKey, reserveMainnetArmorOrder } from "../mainnetArmorReservation";

// A Pi-confirmed network must match the app inventory selected for this request.
// A browser network hint is never proof of the network of a payment.
const expectedNetwork = (req: any) => String(req.headers?.["x-cryptoid-app-network"] || "").toLowerCase() === "testnet" ? "Pi Testnet" : "Pi Network";
const networkMatches = (req: any, payment: any, order?: any) => payment?.network === expectedNetwork(req) &&
  (!order?.payment_network || order.payment_network === payment.network) &&
  (!order?.to_address || order.to_address === payment.to_address);

const identifier = (value: unknown) => typeof value === "string" && /^[a-zA-Z0-9_-]{1,100}$/.test(value) ? value : null;
const fetchPayment = async (req: any, id: string) => (await platformAPIClientForRequest(req).get(`/v2/payments/${id}`)).data;
const prerequisiteMessage = (prerequisite: string) => prerequisite === "armor_hull_mk1"
  ? "Reinforced Hull required before Titanium Plating"
  : "Advanced stage required before Elite";

const ownsStandardHull = async (req: any, offer: ReturnType<typeof findOffer>, network: "mainnet" | "testnet" = "testnet") => {
  if (offer?.kind !== "ship_upgrade") return true;
  const save = await loadPlayerSave(req.app.locals.userCollection, req.session.currentUser.uid, network);
  return Object.values(save.fleet[shipForSprite(offer.shipIndex)] || {}).some(count => count > 0);
};


// A genuinely approved acceptance payment keeps its exact original quote/plan
// during expiry, Hold and deployment changes. Client hints cannot invent that
// receipt provenance, and completion can never switch its variant or plan.
const acceptanceOrderMatches = (order: any, payment: any) => {
  const stored = order?.mainnet_acceptance_plan_id;
  const supplied = payment?.metadata?.mainnetAcceptancePlanId;
  if (stored === undefined && supplied === undefined) return true;
  return typeof stored === "string" && stored === supplied && payment.network === "Pi Network"
    && order.product_id === "weapon_twin" && payment.metadata?.productId === "weapon_twin"
    && order.quantity === 1 && order.weapon_model === 2 && order.power_model === undefined
    && payment.metadata?.quantity === 1 && payment.metadata?.weaponModel === 2 && payment.metadata?.powerModel === undefined
    && payment.amount === 0.15;
};

const paymentFailureDiagnostic = (error: any) => {
  if (error instanceof Error && error.message === "PI_TESTNET_API_KEY is not configured") {
    return { code: "testnet_api_key_missing" };
  }

  const status = Number(error?.response?.status);
  // Do not copy upstream response bodies or Axios request configuration into a
  // public error or log: either may contain credentials or private data.
  return {
    code: status ? "pi_api_error" : "server_error",
    ...(Number.isInteger(status) && status >= 400 && status <= 599 ? { piStatus: status } : {}),
  };
};

export default function mountPaymentsEndpoints(router: Router) {
  router.post("/approve", async (req, res) => {
    if (isAdminMode(req)) return res.status(403).json({ error: "Switch to normal mode for real Pi purchases" });
    const uid = req.session.currentUser?.uid;
    const id = identifier(req.body?.paymentId);
    if (!uid) return res.status(401).json({ error: "session_missing", stage: "approval", message: "Pi session is missing on the payment server" });
    if (!id) return res.status(400).json({ error: "invalid_payment_id", stage: "approval", message: "Pi did not provide a valid payment id" });
    try {
      const payment = await fetchPayment(req, id);
      const offer = findOffer(payment.metadata?.productId);
      const purchase = offer && chargePayment(offer, payment.metadata);
      if (!offer || !purchase || !networkMatches(req, payment) || payment.identifier !== id || payment.user_uid !== uid || payment.direction !== "user_to_app" || payment.amount !== purchase.amount || payment.status?.cancelled || payment.status?.user_cancelled) {
        return res.status(400).json({ error: "payment_catalog_mismatch", stage: "approval", message: "Payment data does not match the signed-in user or catalog" });
      }
      const ownerTestnet = await canUseOwnerTestnetCatalog(req);
      const orders = req.app.locals.orderCollection;
      const existing = await orders.findOne({ pi_payment_id: id });
      if (existing && (existing.user !== uid || existing.product_id !== offer.id || existing.cancelled || !networkMatches(req, payment, existing))) return res.status(409).json({ error: "payment_conflict", stage: "approval", message: "Payment is already assigned or cancelled" });
      const mainnet = payment.network === "Pi Network";
      if (!mainnet && !testPiPurchaseAllowed(offer, payment.network, ownerTestnet)) {
        return res.status(403).json({ error: "testnet_policy_rejected", stage: "approval", network: payment.network, message: "This Test-Pi purchase is not enabled for this account" });
      }
      let acceptancePlanId: string | null = null;
      let mainnetApprovedRetry = false, requiresAcceptance = false;
      if (mainnet) {
        if (existing && !acceptanceOrderMatches(existing, payment)) return res.status(409).json({ error: "payment_conflict", stage: "approval" });
        const approvedRetry = Boolean(existing && payment.status?.developer_approved);
        mainnetApprovedRetry = approvedRetry;
        if (!approvedRetry) {
          if (payment.metadata?.mainnetAcceptancePlanId !== undefined) requiresAcceptance = true;
          else if (!(isNonNftMainnetOffer(offer) && await mainnetCommercePurchasesReleased(req))
            && !await mainnetPurchasesReleased(req)) {
            return res.status(403).json({ error: "mainnet_release_pending", stage: "approval", network: payment.network, message: "Mainnet purchases await the owner's release" });
          }
          if (!process.env.PI_MAINNET_WALLET_ADDRESS || payment.to_address !== process.env.PI_MAINNET_WALLET_ADDRESS.trim()) {
            return res.status(403).json({ error: "mainnet_wallet_unverified", stage: "approval" });
          }
        }
      }
      const terms = {
        quantity: purchase.quantity,
        weapon_model: payment.metadata?.weaponModel === 2 ? 2 : 1,
        ...(payment.metadata?.powerModel === 1 ? { power_model: 1 } : {}),
      };
      if (existing?.quantity !== undefined && (existing.quantity !== terms.quantity || (existing.weapon_model ?? 1) !== terms.weapon_model || existing.power_model !== terms.power_model)) {
        return res.status(409).json({ error: "payment_conflict", stage: "approval", message: "Payment quantity or product model changed" });
      }
      if (!existing && (offer.kind === "armor" || offer.kind === "ship_upgrade") && await orders.findOne({ user: uid, product_id: offer.id, paid: true, cancelled: { $ne: true }, ...ownerTestnetOrderScope(req) })) return res.status(409).json({ error: "already_owned", stage: "approval", message: "Permanent upgrade already owned" });
      const prerequisite = purchasePrerequisite(offer);
      if (prerequisite && !await orders.findOne({ user: uid, product_id: prerequisite, paid: true, cancelled: { $ne: true }, ...ownerTestnetOrderScope(req) })) return res.status(403).json({ error: "prerequisite_missing", stage: "approval", prerequisite, message: prerequisiteMessage(prerequisite) });
      if ((ownerTestnet || mainnet) && !await ownsStandardHull(req, offer, mainnet ? "mainnet" : "testnet")) return res.status(403).json({ error: "standard_ship_required", stage: "approval" });
      // Complete quote I/O before admitting the short-lived acceptance plan.
      const purchaseQuote = !existing ? await capturePurchaseQuote(payment) : undefined;
      if (requiresAcceptance) {
        acceptancePlanId = await claimMainnetCommerceAcceptance(req, payment);
        if (!acceptancePlanId) return res.status(403).json({ error: "mainnet_acceptance_not_authorized", stage: "approval" });
      }
      const baseOrder = { pi_payment_id: id, product_id: offer.id, user: uid, username: req.session.currentUser?.username || null,
        paid: false, ...terms, ...(ownerTestnet ? { owner_testnet_catalog: true } : {}), created_at: new Date(),
        ...(mainnet ? { payment_network: payment.network, to_address: payment.to_address, payment_amount_pi: payment.amount } : {}),
        ...(acceptancePlanId ? { mainnet_acceptance_plan_id: acceptancePlanId, mainnet_acceptance_code_revision: process.env.VERCEL_GIT_COMMIT_SHA || process.env.CRYPTOID_CODE_REVISION } : {}) };
      if (mainnet && offer.kind === "armor" && !existing?.paid && !mainnetApprovedRetry) {
        const reservation = await reserveMainnetArmorOrder(req, payment, offer, { ...baseOrder, purchaseQuote });
        if (!reservation.reserved) return res.status(409).json({ error: reservation.error, stage: "approval" });
      } else if (!existing) {
        await orders.updateOne({ pi_payment_id: id }, { $setOnInsert: { ...baseOrder, purchaseQuote } }, { upsert: true });
      }
      if (!payment.status?.developer_approved) {
        // The last admission rechecks real prerequisites, exact bindings, expiry
        // and the atomic Hold epoch after all quote/order I/O. A dispatched Pi
        // request may finish after Hold; a later unapproved retry must re-enter.
        if (requiresAcceptance && await claimMainnetCommerceAcceptance(req, payment) !== acceptancePlanId) {
          return res.status(403).json({ error: "mainnet_acceptance_not_authorized", stage: "approval" });
        }
        await platformAPIClientForRequest(req).post(`/v2/payments/${id}/approve`);
      }
      await orders.updateOne({ pi_payment_id: id, user: uid, paid: false }, { $set: { ...paymentSnapshot(payment, offer.name), ...terms, approved_at: new Date() } });
      return res.json({ approved: true });
    } catch (error) {
      const diagnostic = paymentFailureDiagnostic(error);
      console.error("Payment approval failed", diagnostic);
      return res.status(502).json({ error: "payment_approval_failed", stage: "approval", diagnostic });
    }
  });

  const complete = async (req: any, res: any, id: string, suppliedTxid?: string) => {
    const uid = req.session.currentUser?.uid;
    if (!uid) return res.status(401).json({ error: "Sign in first" });
    try {
      const orders = req.app.locals.orderCollection;
      const order = await orders.findOne({ pi_payment_id: id, user: uid });
      if (!order || order.cancelled) return res.status(404).json({ error: "Approved order not found" });
      if (order.payment_network && order.payment_network !== expectedNetwork(req)) return res.status(400).json({ error: "payment_network_mismatch" });
      if (order.paid) return res.json({ completed: true });
      const payment = await fetchPayment(req, id);
      const offer = findOffer(order.product_id);
      const purchase = offer && chargePayment(offer, payment.metadata);
      const txid = payment.transaction?.txid;
      const ownerTestnet = await canUseOwnerTestnetCatalog(req);
      const mainnet = payment.network === "Pi Network";
      if (!mainnet && !testPiPurchaseAllowed(offer, payment.network, ownerTestnet)) return res.status(403).json({ error: "This Test-Pi purchase is not enabled for this account" });
      if (!offer || !purchase || !networkMatches(req, payment, order) || !acceptanceOrderMatches(order, payment) || purchase.quantity !== (order.quantity ?? 1) || (payment.metadata?.weaponModel === 2 ? 2 : 1) !== (order.weapon_model ?? 1) || payment.metadata?.powerModel !== order.power_model || payment.identifier !== id || payment.user_uid !== uid || payment.metadata?.productId !== offer.id || payment.direction !== "user_to_app" || payment.amount !== purchase.amount || !payment.status?.developer_approved || payment.status?.cancelled || payment.status?.user_cancelled || !payment.status?.transaction_verified || !txid || (suppliedTxid && suppliedTxid !== txid)) {
        return res.status(400).json({ error: "Payment not verified" });
      }
      const prerequisite = purchasePrerequisite(offer);
      if (prerequisite && !await orders.findOne({ user: uid, product_id: prerequisite, paid: true, cancelled: { $ne: true }, ...ownerTestnetOrderScope(req) })) return res.status(403).json({ error: prerequisiteMessage(prerequisite), prerequisite });
      if ((ownerTestnet || mainnet) && !await ownsStandardHull(req, offer, mainnet ? "mainnet" : "testnet")) return res.status(403).json({ error: "standard_ship_required" });
      if (!payment.status?.developer_completed) {
        await platformAPIClientForRequest(req).post(`/v2/payments/${id}/complete`, { txid });
        const confirmed = await fetchPayment(req, id);
        if (confirmed?.identifier !== id || confirmed.user_uid !== uid || !networkMatches(req, confirmed, order) ||
            confirmed.metadata?.productId !== offer.id || confirmed.direction !== "user_to_app" ||
            confirmed.amount !== purchase.amount || !confirmed.status?.developer_completed ||
            !confirmed.status?.developer_approved || !confirmed.status?.transaction_verified ||
            confirmed.status?.cancelled || confirmed.status?.user_cancelled || confirmed.transaction?.txid !== txid ||
            confirmed.metadata?.quantity !== payment.metadata?.quantity ||
            confirmed.metadata?.weaponModel !== payment.metadata?.weaponModel ||
            confirmed.metadata?.powerModel !== payment.metadata?.powerModel || !acceptanceOrderMatches(order, confirmed)) {
          return res.status(409).json({ error: "payment_completion_not_confirmed" });
        }
      }
      // Credit only after Pi has confirmed /complete (or reported already completed).
      const receipt = await readPaymentReceipt(payment);
      const receiptQuote = receipt.wallet_received_at
        ? await capturePurchaseQuote({ ...payment, created_at: receipt.wallet_received_at.toISOString() })
        : null;
      await orders.updateOne({ pi_payment_id: id, user: uid, paid: false, cancelled: { $ne: true } }, { $set: { paid: true, txid, completed_at: new Date(), ...paymentSnapshot(payment, offer.name), ...receipt, ...(receiptQuote ? { receiptQuote } : {}) } });
      return res.json({ completed: true });
    } catch (error) {
      console.error("Payment completion failed", paymentFailureDiagnostic(error));
      return res.status(502).json({ error: "Payment could not be confirmed" });
    }
  };

  router.post("/complete", (req, res) => {
    const id = identifier(req.body?.paymentId);
    if (!id || typeof req.body?.txid !== "string") return res.status(400).json({ error: "Invalid payment" });
    return complete(req, res, id, req.body.txid);
  });
  router.post("/incomplete", (req, res) => {
    const id = identifier(req.body?.payment?.identifier);
    if (!id) return res.status(400).json({ error: "Invalid payment" });
    return complete(req, res, id);
  });
  router.post("/cancelled_payment", async (req, res) => {
    const uid = req.session.currentUser?.uid;
    const id = identifier(req.body?.paymentId);
    if (!uid) return res.status(401).json({ error: "Sign in first" });
    if (!id) return res.status(400).json({ error: "Invalid payment" });
    try {
      const payment = await fetchPayment(req, id);
      if (!networkMatches(req, payment) || payment.identifier !== id || payment.user_uid !== uid || !payment.status?.user_cancelled && !payment.status?.cancelled) return res.status(400).json({ error: "Payment is not cancelled" });
      const offer = findOffer(payment.metadata?.productId);
      const reservationKey = offer && permanentArmorReservationKey(uid, offer, payment.network);
      const orders = req.app.locals.orderCollection;
      // Only Pi-authoritative cancellation retires an unpaid armor reservation.
      // Keep the immutable acceptance plan even if its payment was cancelled.
      if (reservationKey && (payment.direction !== "user_to_app" || payment.status?.developer_completed || payment.status?.transaction_verified)) {
        return res.status(409).json({ error: "armor_cancellation_not_final" });
      }
      if (reservationKey) await orders.updateOne({ pi_payment_id: id, user: uid, product_id: offer!.id, payment_network: "Pi Network",
        paid: false, mainnet_armor_reservation_key: reservationKey }, {
        $set: { cancelled: true, cancelled_at: new Date() }, $unset: { mainnet_armor_reservation_key: "" },
      });
      await orders.updateOne({ pi_payment_id: id, user: uid, paid: false }, { $set: { cancelled: true, cancelled_at: new Date() } });
      return res.json({ cancelled: true });
    } catch (error) { return res.status(502).json({ error: "Could not verify cancellation" }); }
  });
}
