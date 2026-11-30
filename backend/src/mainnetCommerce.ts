import type { Request, Router } from "express";
import { inspectCheckoutEvidence } from "./mainnetEvidence";
import type { MainnetReadiness } from "./mainnetRelease";
import { rewardNetwork } from "./rewardNetwork";

export const MAINNET_COMMERCE_RELEASE_ID = "mainnet-commerce-release:v1";
export const unavailableCommerceReadiness = (): MainnetReadiness => ({
  ready: false, checks: [{ id: "readinessInspection", ready: false, reason: "readiness_inspection_unavailable" }],
});

export async function inspectMainnetCommerceReadiness(req: Request, prerequisitesOnly = false): Promise<MainnetReadiness> {
  let database = false;
  const locals = req.app.locals;
  if (locals.adminCollection && locals.orderCollection && locals.userCollection && locals.databaseClient) {
    try { await locals.databaseClient.db().command({ ping: 1, maxTimeMS: 3000 }); database = true; }
    catch { /* Unavailable storage cannot authorize either checkout or acceptance. */ }
  }
  const checks = [
    { id: "database", ready: database, reason: database ? "storage_available" : "storage_unavailable" },
    ...await inspectCheckoutEvidence(req, { commerce: true, prerequisitesOnly }),
  ];
  return { ready: checks.every(check => check.ready), checks };
}

export type CommerceRecord = {
  released: boolean; revision: number; acceptanceEpoch: number;
  acceptancePlans?: Record<string, any>;
  activeAcceptanceSlot?: string;
};
export async function readMainnetCommerceRecord(req: Request): Promise<CommerceRecord> {
  const collection = req.app.locals.adminCollection;
  if (!collection) throw new Error("commerce_database_unavailable");
  const saved = await collection.findOne({ _id: MAINNET_COMMERCE_RELEASE_ID });
  if (!saved) return { released: false, revision: 0, acceptanceEpoch: 0 };
  if (typeof saved.released !== "boolean" || !Number.isSafeInteger(saved.revision) || saved.revision < 0
    || !Number.isSafeInteger(saved.acceptanceEpoch) || saved.acceptanceEpoch < 0
    || saved.activeAcceptanceSlot !== undefined && (typeof saved.activeAcceptanceSlot !== "string" || !/^[a-f0-9]{64}$/.test(saved.activeAcceptanceSlot))
    || saved.acceptancePlans !== undefined && (!saved.acceptancePlans || typeof saved.acceptancePlans !== "object" || Array.isArray(saved.acceptancePlans))) {
    throw new Error("invalid_commerce_release_state");
  }
  return saved;
}

// Only an explicit owner operation creates the record. Public reads/approvals
// never initialize release, evidence or acceptance state.
export async function initializeCommerceRecord(req: Request) {
  try {
    await req.app.locals.adminCollection.updateOne({ _id: MAINNET_COMMERCE_RELEASE_ID }, {
      $setOnInsert: { released: false, revision: 0, acceptanceEpoch: 0 },
    }, { upsert: true });
  } catch (error: any) { if (error?.code !== 11000) throw error; }
}

export async function readMainnetCommerceRelease(req: Request, inspected: MainnetReadiness | Promise<MainnetReadiness> = inspectMainnetCommerceReadiness(req)) {
  const readiness = await inspected;
  const state = await readMainnetCommerceRecord(req);
  return { enabled: state.released && readiness.ready, released: state.released,
    revision: state.revision, ready: readiness.ready, checks: readiness.checks };
}

export async function mainnetCommercePurchasesReleased(req: Request): Promise<boolean> {
  try {
    return rewardNetwork(req) === "mainnet" && (await readMainnetCommerceRelease(req)).enabled;
  } catch { return false; }
}

// The existing parent admin router rechecks the verified owner for every request.
export function mountMainnetCommerceRelease(router: Router, inspect = inspectMainnetCommerceReadiness) {
  const safeInspect = async (req: Request) => {
    try { return await inspect(req); } catch { return unavailableCommerceReadiness(); }
  };
  router.get("/mainnet-commerce-release", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (rewardNetwork(req) !== "mainnet") return res.status(403).json({ error: "mainnet_admin_required" });
    try { return res.json(await readMainnetCommerceRelease(req, safeInspect(req))); }
    catch { return res.status(503).json({ error: "mainnet_commerce_release_unavailable" }); }
  });
  router.post("/mainnet-commerce-release", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (rewardNetwork(req) !== "mainnet") return res.status(403).json({ error: "mainnet_admin_required" });
    const { action, revision } = req.body ?? {};
    if (!["release", "hold"].includes(action) || !Number.isSafeInteger(revision) || revision < 0) {
      return res.status(400).json({ error: "invalid_release_change" });
    }
    try {
      const readiness = action === "hold" ? unavailableCommerceReadiness() : await inspect(req);
      const current = await readMainnetCommerceRecord(req);
      if (action === "release" && !readiness.ready) {
        return res.status(409).json({ error: "mainnet_commerce_not_ready", ...await readMainnetCommerceRelease(req, readiness) });
      }
      if (current.revision !== revision) {
        return res.status(409).json({ error: "release_changed", ...await readMainnetCommerceRelease(req, safeInspect(req)) });
      }
      if (action === "release" && current.released) return res.json(await readMainnetCommerceRelease(req, readiness));
      await initializeCommerceRecord(req);
      const result = await req.app.locals.adminCollection.updateOne({
        _id: MAINNET_COMMERCE_RELEASE_ID, revision, acceptanceEpoch: current.acceptanceEpoch,
      }, { $set: {
        released: action === "release", revision: revision + 1,
        // Even an already-held state must revoke unapproved acceptance plans.
        acceptanceEpoch: current.acceptanceEpoch + (action === "hold" ? 1 : 0),
        updatedAt: new Date(), updatedBy: req.session.currentUser!.uid,
      } });
      if (result.matchedCount !== 1) {
        return res.status(409).json({ error: "release_changed", ...await readMainnetCommerceRelease(req, safeInspect(req)) });
      }
      return res.json(await readMainnetCommerceRelease(req, safeInspect(req)));
    } catch { return res.status(503).json({ error: "mainnet_commerce_release_unavailable" }); }
  });
}
