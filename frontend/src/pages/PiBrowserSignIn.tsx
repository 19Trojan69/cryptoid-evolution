import { useEffect, useRef, useState } from "react";
import { getPiOAuthConfiguration, PI_AUTH_ATTEMPT_KEY, PI_OAUTH_STATE_KEY, validatePiOAuthTransaction } from "../config/piOAuth";
import { useLocale } from "../i18n";
import { shipSaveNetwork } from "./shipFleet";

const readSignIn = () => {
  const configuration = getPiOAuthConfiguration(window.location.origin, shipSaveNetwork);
  if (configuration?.network !== "mainnet") return null;
  const attempt = sessionStorage.getItem(PI_AUTH_ATTEMPT_KEY);
  const transaction = validatePiOAuthTransaction(sessionStorage.getItem(PI_OAUTH_STATE_KEY), attempt, configuration, attempt);
  return transaction ? { configuration, transaction } : null;
};

export default function PiBrowserSignIn() {
  const { t } = useLocale();
  const [initial] = useState(readSignIn);
  const submitted = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    // Safari may restore this page, including its disabled controls, from its
    // back/forward cache when the player leaves Pi sign-in with Back.
    const restore = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      submitted.current = false;
      setSubmitting(false);
    };
    window.addEventListener("pageshow", restore);
    return () => window.removeEventListener("pageshow", restore);
  }, []);
  const available = Boolean(initial);
  const continueSignIn = () => {
    if (submitted.current) return;
    // Recheck age and the active attempt after the player has read the notice.
    // Keep the original transaction intact for the existing OAuth callback.
    const pending = readSignIn();
    if (!pending || pending.transaction.state !== initial?.transaction.state) {
      setError("Sign-in verification failed. Start Pi sign-in again.");
      return;
    }
    submitted.current = true;
    setSubmitting(true);
    try {
      if (typeof window.Pi?.signIn !== "function") throw new Error("Pi SDK unavailable");
      window.Pi.signIn({
        clientId: pending.configuration.clientId,
        redirectUri: pending.configuration.redirectUri,
        scopes: ["username", "wallet_address"],
        state: pending.transaction.state,
      });
    } catch {
      submitted.current = false;
      setSubmitting(false);
      setError("Could not sign in with Pi. Please retry.");
    }
  };
  const goBack = () => {
    if (submitted.current) return;
    const pending = readSignIn();
    if (pending && pending.transaction.state === initial?.transaction.state) sessionStorage.removeItem(PI_OAUTH_STATE_KEY);
    window.location.replace(initial?.transaction.returnTo ?? "/");
  };

  return <main className="app-shell landing-shell">
    <div className="signin-overlay">
      <section className="signin-modal" aria-labelledby="browser-signin-title" aria-busy={submitting}>
        <h1 id="browser-signin-title">{t("Sign in with Pi")}</h1>
        {available && <p>{t("Confirm your sign-in in Pi Browser. Then switch back to Safari or Chrome to continue playing in the same browser tab.")}</p>}
        {(!available || error) && <p role="alert">{t(error || "Sign-in verification failed. Start Pi sign-in again.")}</p>}
        <div className="modal-actions">
          {available && <button className="button button-primary" type="button" onClick={continueSignIn} disabled={submitting}>{t("Sign in with Pi")} <span aria-hidden="true">↗</span></button>}
          <button className="text-button" type="button" onClick={goBack} disabled={submitting}>{t(available ? "Maybe later" : "Go home")}</button>
        </div>
      </section>
    </div>
  </main>;
}
