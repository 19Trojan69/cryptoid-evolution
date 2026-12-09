import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { axiosClient } from "../lib/axiosClient";
import { PI_AUTH_ATTEMPT_KEY } from "../config/piOAuth";
import { usePayments } from "../hooks/usePayments";
import { useLocale } from "../i18n";
import { useAdminLocale } from "../adminLocale";
import PiPrice from "../components/PiPrice";
import { shipSaveNetwork } from "./shipFleet";
import { readinessLabel, readinessReason, type ReadinessCheck } from "./mainnetReadinessCopy";

type CommerceStatus = { enabled: boolean; released: boolean; revision: number; ready: boolean; checks: ReadinessCheck[] };
type AcceptancePlan = {
  id: string; status: "open" | "claimed" | "expired" | "revoked";
  productId: "weapon_twin"; quantity: 1; weaponModel: 2; amount: 0.15; network: "Pi Network";
  appId: string; walletAddress: string; codeRevision: string; expiresAt: string; paymentId?: string;
};
type AcceptanceStatus = { available: boolean; checks: ReadinessCheck[]; plan: AcceptancePlan | null };
type Snapshot = { scope: string; checkedAt: number; status: CommerceStatus; acceptance: AcceptanceStatus };
type Props = { accountId?: string; canAdmin: boolean; adminMode: boolean; onRequireAuth: () => void };

const validChecks = (checks: unknown): checks is ReadinessCheck[] => Array.isArray(checks)
  && checks.every(check => typeof check?.id === "string" && typeof check?.ready === "boolean");
const validStatus = (value: CommerceStatus) => value && typeof value.enabled === "boolean"
  && typeof value.released === "boolean" && typeof value.ready === "boolean"
  && Number.isSafeInteger(value.revision) && value.revision >= 0 && validChecks(value.checks)
  && (!value.ready || value.checks.length > 0 && value.checks.every(check => check.ready))
  && (!value.enabled || value.released && value.ready);
const validPlan = (plan: AcceptancePlan | null) => plan === null || Boolean(plan
  && typeof plan.id === "string" && /^[a-f0-9]{32}$/.test(plan.id)
  && ["open", "claimed", "expired", "revoked"].includes(plan.status)
  && plan.productId === "weapon_twin" && plan.quantity === 1 && plan.weaponModel === 2 && plan.amount === 0.15
  && plan.network === "Pi Network" && typeof plan.appId === "string" && plan.appId.length > 0 && plan.appId.length <= 128
  && typeof plan.walletAddress === "string" && /^G[A-Z2-7]{55}$/.test(plan.walletAddress)
  && typeof plan.codeRevision === "string" && /^[a-f0-9]{40}$/.test(plan.codeRevision)
  && typeof plan.expiresAt === "string" && Number.isFinite(Date.parse(plan.expiresAt))
  && (plan.paymentId === undefined || typeof plan.paymentId === "string"));
const validAcceptance = (value: AcceptanceStatus) => value && typeof value.available === "boolean"
  && validChecks(value.checks) && validPlan(value.plan)
  && (!value.available || value.checks.length > 0 && value.checks.every(check => check.ready));

export default function AdminMainnetCommerce({ accountId, canAdmin, adminMode, onRequireAuth }: Props) {
  const { t, locale } = useLocale();
  const { t: adminText } = useAdminLocale();
  const authEpoch = sessionStorage.getItem(PI_AUTH_ATTEMPT_KEY);
  const scope = `${shipSaveNetwork}:${accountId ?? ""}:${canAdmin}:${adminMode}:${authEpoch ?? ""}`;
  const scopeRef = useRef(scope);
  useLayoutEffect(() => { scopeRef.current = scope; }, [scope]);
  const mounted = useRef(true);
  const requestVersion = useRef(0);
  const actionPending = useRef(false);
  const startedPlanRef = useRef<string | null>(null);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [quoteChecked, setQuoteChecked] = useState(false);
  const [startedPlan, setStartedPlan] = useState<string | null>(null);
  const [recoveryConfirmed, setRecoveryConfirmed] = useState<string | null>(null);
  const status = snapshot?.scope === scope ? snapshot.status : null;
  const acceptance = snapshot?.scope === scope ? snapshot.acceptance : null;
  const plan = acceptance?.plan ?? null;
  const current = useCallback(() => mounted.current && scopeRef.current === scope
    && sessionStorage.getItem(PI_AUTH_ATTEMPT_KEY) === authEpoch, [scope, authEpoch]);
  const { orderProduct, isLoading, paymentStatus } = usePayments({
    isAuthenticated: Boolean(accountId && canAdmin && !adminMode && shipSaveNetwork === "mainnet"),
    accountId, network: shipSaveNetwork, onRequireAuth,
  });

  const load = useCallback(async (signal?: AbortSignal) => {
    if (!accountId || !canAdmin || shipSaveNetwork !== "mainnet") return;
    const version = ++requestVersion.current;
    const [{ data: nextStatus }, { data: nextAcceptance }] = await Promise.all([
      axiosClient.get<CommerceStatus>("/admin/mainnet-commerce-release", { signal }),
      axiosClient.get<AcceptanceStatus>("/admin/mainnet-commerce-acceptance", { signal }),
    ]);
    if (signal?.aborted || !current() || version !== requestVersion.current) return;
    if (!validStatus(nextStatus) || !validAcceptance(nextAcceptance)) throw new Error("Invalid Mainnet commerce status");
    setSnapshot({ scope, checkedAt: Date.now(), status: nextStatus, acceptance: nextAcceptance });
    setQuoteChecked(false);
  }, [accountId, canAdmin, scope, current]);

  useEffect(() => {
    mounted.current = true;
    actionPending.current = false; startedPlanRef.current = null;
    const controller = new AbortController();
    const versionRef = requestVersion;
    void Promise.resolve().then(() => {
      if (controller.signal.aborted || !current()) return;
      setSnapshot(null); setError(""); setBusy(false); setQuoteChecked(false); setStartedPlan(null); setRecoveryConfirmed(null);
      return load(controller.signal);
    }).catch(() => {
      if (!controller.signal.aborted && current()) setError("The requested change was not confirmed. Refresh the current status.");
    });
    return () => { mounted.current = false; versionRef.current++; controller.abort(); };
  }, [load, current]);

  const change = async (action: "release" | "hold" | "prepare") => {
    if (!current() || !canAdmin || !accountId || !status || actionPending.current || isLoading) return;
    if (action === "release" && (!status.ready || status.released)) return;
    if (action === "prepare" && (!acceptance?.available || plan?.status === "claimed" || plan?.status === "open" && Date.parse(plan.expiresAt) > Date.now())) return;
    actionPending.current = true; setBusy(true); setError(""); setQuoteChecked(false);
    try {
      if (action === "prepare") await axiosClient.post("/admin/mainnet-commerce-acceptance", { action: "prepare", confirm: true });
      else await axiosClient.post("/admin/mainnet-commerce-release", { action, revision: status.revision });
      if (current()) await load();
    } catch {
      if (current()) {
        setError("The requested change was not confirmed. Refresh the current status.");
        try { await load(); } catch { if (current()) setSnapshot(null); }
      }
    } finally {
      if (current()) { actionPending.current = false; setBusy(false); }
    }
  };

  const pay = async () => {
    if (current() && plan && Date.parse(plan.expiresAt) <= Date.now()) {
      setSnapshot(previous => previous?.scope === scope ? { ...previous, checkedAt: Date.now() } : previous);
      setQuoteChecked(false);
      return;
    }
    if (!current() || adminMode || !canAdmin || !accountId || busy || isLoading || !quoteChecked || !plan
      || !validPlan(plan) || plan.status !== "open" || plan.paymentId || startedPlanRef.current === plan.id
      || !acceptance?.available || Date.parse(plan.expiresAt) <= Date.now() || shipSaveNetwork !== "mainnet") return;
    startedPlanRef.current = plan.id; setStartedPlan(plan.id); setQuoteChecked(false);
    await orderProduct("Cryptoid Twin Laser · 1 × 45s · Pi", plan.amount, {
      productId: plan.productId, quantity: plan.quantity, weaponModel: plan.weaponModel, mainnetAcceptancePlanId: plan.id,
    }, async () => { if (current()) await load(); }, async () => {
      if (!current() || adminMode || Date.parse(plan.expiresAt) <= Date.now()) return false;
      try {
        const { data: fresh } = await axiosClient.get<AcceptanceStatus>("/admin/mainnet-commerce-acceptance");
        if (!current() || !validAcceptance(fresh) || !fresh.available || !fresh.plan
          || fresh.plan.status !== "open" || fresh.plan.paymentId || Date.parse(fresh.plan.expiresAt) <= Date.now()) return false;
        const fields = ["id", "productId", "quantity", "weaponModel", "amount", "network", "appId", "walletAddress", "codeRevision", "expiresAt"] as const;
        return fields.every(field => fresh.plan![field] === plan[field]);
      } catch {
        if (current()) setError("The requested change was not confirmed. Refresh the current status.");
        return false;
      }
    });
    if (current()) {
      try { await load(); }
      catch { if (current()) setError("The requested change was not confirmed. Refresh the current status."); }
    }
  };

  const resume = async () => {
    if (!current() || adminMode || !canAdmin || !accountId || actionPending.current || isLoading
      || shipSaveNetwork !== "mainnet" || plan?.status !== "claimed"
      || !plan.paymentId || !/^[a-zA-Z0-9_-]{1,100}$/.test(plan.paymentId)) return;
    actionPending.current = true; setBusy(true); setError(""); setRecoveryConfirmed(null);
    try {
      // Reconcile only the existing payment, including after expiry or hold.
      // This path never calls the Pi SDK or creates another payment.
      const { data } = await axiosClient.post("/payments/incomplete", { payment: { identifier: plan.paymentId } });
      if (!current()) return;
      if (data?.completed !== true) throw new Error("Existing payment not confirmed");
      setRecoveryConfirmed(scope);
      await load();
    } catch {
      if (current()) setError("The requested change was not confirmed. Refresh the current status.");
    } finally {
      if (current()) { actionPending.current = false; setBusy(false); }
    }
  };

  const planOpen = Boolean(plan?.status === "open" && !plan.paymentId && Date.parse(plan.expiresAt) > (snapshot?.checkedAt ?? 0));
  const canPrepare = Boolean(acceptance?.available && (!plan || plan.status === "expired" || plan.status === "revoked" || plan.status === "open" && !planOpen));
  const checks = status?.checks ?? acceptance?.checks ?? [];
  return <section className="admin-panel" aria-labelledby="mainnet-commerce-title">
    <h2 id="mainnet-commerce-title">{t("Ordinary Mainnet purchases")}</h2>
    <p><strong>{t(status ? status.enabled ? "Ordinary Pi purchases released" : "Ordinary Pi purchases on hold" : "Checking Mainnet status…")}</strong></p>
    <p>{t("Weapons, power-ups and armor have a separate release. Ships and NFTs keep their own release.")}</p>
    <p>{t("No NFT is included in these weapon, power-up or armor purchases.")}</p>
    <ul>{checks.map(check => <li key={check.id}>{adminText(readinessLabel(check.id))} · <strong>{adminText(check.ready ? "Bereit" : "Offen")}</strong><p>{adminText(readinessReason(check))}</p></li>)}</ul>
    <div className="admin-actions">
      <button type="button" className="admin-button" disabled={busy || isLoading || !status || !status.ready || status.released} onClick={() => void change("release")}>{t("Release ordinary purchases")}</button>
      <button type="button" className="admin-button" disabled={busy || isLoading || !status} onClick={() => void change("hold")}>{t("Hold ordinary purchases")}</button>
      <button type="button" className="admin-button" disabled={busy || isLoading} onClick={() => {
        setError(""); void load().catch(() => { if (current()) setError("The requested change was not confirmed. Refresh the current status."); });
      }}>{t("Refresh status")}</button>
    </div>
    <h3>{t("Controlled Mainnet payment check")}</h3>
    <p>{t("This checks one Twin Laser charge for 0.15 Pi. It does not open the public shop.")}</p>
    <p>{t("Preparing a check never starts a payment. Payment requires a separate click and wallet confirmation.")}</p>
    {plan ? <dl>
      <dt>{t("Payment check")}</dt><dd>{plan.id}</dd>
      <dt>{t("Twin Laser")}</dt><dd>1 × <PiPrice amount={plan.amount} locale={locale} /></dd>
      <dt>{t("Mainnet")}</dt><dd>{plan.network}</dd>
      <dt>{t("App")}</dt><dd>{plan.appId}</dd>
      <dt>{t("Wallet")}</dt><dd>{plan.walletAddress}</dd>
      <dt>{t("Source revision")}</dt><dd>{plan.codeRevision}</dd>
      <dt>{t("Valid until")}</dt><dd>{new Date(plan.expiresAt).toLocaleString(locale)}</dd>
    </dl> : <p>{t("No payment check has been prepared.")}</p>}
    {plan?.status === "claimed" && <><p role="status">{t("A payment is already assigned to this check. Resume that payment instead of starting another.")}</p><button type="button" className="admin-button" disabled={busy || isLoading || adminMode || !plan.paymentId} onClick={() => void resume()}>{t("Resume")}</button></>}
    {plan?.status === "revoked" && <p role="status">{t("This payment check was revoked. Review the current status before preparing another.")}</p>}
    {plan && (plan.status === "expired" || plan.status === "open" && !planOpen) && <p role="status">{t("This payment check has expired. Refresh before preparing another.")}</p>}
    {!acceptance?.available && plan?.status !== "claimed" && <p>{t("Payment-check prerequisites are still open.")}</p>}
    {adminMode && <p>{t("Switch off Admin test mode before paying. Your check remains saved.")}</p>}
    {planOpen && <label><input type="checkbox" checked={quoteChecked} disabled={busy || isLoading || adminMode || startedPlan === plan?.id} onChange={event => setQuoteChecked(event.target.checked)} />{t("I checked the app, wallet, network and price above.")}</label>}
    <div className="admin-actions">
      <button type="button" className="admin-button" disabled={busy || isLoading || !status || !canPrepare} onClick={() => void change("prepare")}>{t("Prepare one payment check")}</button>
      <button type="button" className="admin-button" disabled={busy || isLoading || !status || !planOpen} onClick={() => void change("hold")}>{t("Cancel payment check")}</button>
      <button type="button" className="admin-button" disabled={busy || isLoading || adminMode || !canAdmin || !accountId || !acceptance?.available || !planOpen || !quoteChecked || startedPlan === plan?.id} onClick={() => void pay()}>{t("Pay 0.15 Pi for one Twin Laser charge")}</button>
    </div>
    {recoveryConfirmed === scope && <p role="status">{t("purchase confirmed.")}</p>}
    {paymentStatus && <p role="status">{t(paymentStatus)}</p>}
    {error && <p className="admin-error" role="alert">{t(error)}</p>}
  </section>;
}
