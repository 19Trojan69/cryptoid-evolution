import { requestGameFrame, cancelGameFrame } from '../lib/frameScheduler';
import { useCallback, useEffect, useRef, useState } from "react";
import { useBlocker, useLocation, useNavigate } from "react-router-dom";

// One same-page history entry protects all nested overlays on this route.
// Back dismisses only the top layer; it never resumes a hidden game underneath.
export default function useModalNavigation(layer: string | null, onBack: () => void) {
  const location = useLocation();
  const navigate = useNavigate();
  const active = layer !== null;
  const requested = useRef(false);
  const leavingRoute = useRef(false);
  const previousFocus = useRef<HTMLElement | null>(null);
  const backAction = useRef(onBack);
  useEffect(() => { backAction.current = onBack; }, [onBack]);
  const closeTop = useCallback(() => {
    const dialogs = Array.from(document.querySelectorAll<HTMLDialogElement>("dialog[open]"));
    const dialog = dialogs.at(-1);
    if (dialog) dialog.dispatchEvent(new Event("cancel", { cancelable: true }));
    else backAction.current();
  }, []);
  const blocker = useBlocker(({ currentLocation, nextLocation, historyAction }) => {
    if (historyAction !== "POP" && currentLocation.pathname !== nextLocation.pathname) {
      leavingRoute.current = true;
    }
    return active && historyAction === "POP";
  });
  const [closing, setClosing] = useState<typeof blocker | null>(null);
  useEffect(() => {
    if (blocker.state !== "blocked") return;
    if (closing !== blocker) {
      // Let the top layer close first. A nested or busy dialog may keep the guard.
      setClosing(blocker);
      closeTop();
      return;
    }
    setClosing(null);
    const target = blocker.location;
    if (!active && location.state?.cryptoidModalGuard && !target.state?.cryptoidModalGuard &&
        target.pathname === location.pathname && target.search === location.search && target.hash === location.hash) {
      // React Router first reverses a blocked POP. Its proceed() waits for that
      // traversal. A competing navigate(-1) can skip the game entirely in WebKit.
      blocker.proceed();
    } else blocker.reset();
  }, [active, blocker, closeTop, closing, location]);
  useEffect(() => {
    if (blocker.state !== "unblocked") return;
    // Closing the menu and starting a route transition can happen together.
    // Do not pop the guard while that transition is loading: it would cancel it.
    if (leavingRoute.current) return;
    if (active && !location.state?.cryptoidModalGuard && !requested.current) {
      requested.current = true;
      void navigate(location.pathname + location.search + location.hash, {
        state: { ...location.state, cryptoidModalGuard: true }, preventScrollReset: true,
      });
    } else if (!active && location.state?.cryptoidModalGuard) {
      requested.current = false;
      void navigate(-1);
    } else if (!active) requested.current = false;
  }, [active, location, navigate, blocker.state]);
  useEffect(() => {
    if (!active) return;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = overflow; };
  }, [active]);
  useEffect(() => {
    if (!layer) {
      if (previousFocus.current?.isConnected) previousFocus.current.focus({ preventScroll: true });
      previousFocus.current = null;
      return;
    }
    previousFocus.current ??= document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const topPanel = () => Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]')).filter(element => element.getClientRects().length > 0).at(-1);
    const controls = (panel?: HTMLElement) => Array.from(panel?.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex="0"]') ?? []).filter(element => element.getClientRects().length > 0 && !element.closest("[hidden]"));
    const frame = requestGameFrame(() => {
      if (document.querySelector("dialog[open]")) return;
      const panel = topPanel();
      if (panel && !panel.contains(document.activeElement)) controls(panel)[0]?.focus({ preventScroll: true });
    });
    const key = (event: KeyboardEvent) => {
      // Native dialogs already trap focus and dispatch their own cancel event.
      if (document.querySelector("dialog[open]")) return;
      if (event.key === "Escape") { event.preventDefault(); event.stopImmediatePropagation(); closeTop(); }
      if (event.key !== "Tab") return;
      const elements = controls(topPanel());
      const first = elements[0], last = elements.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    document.addEventListener("keydown", key, true);
    return () => { cancelGameFrame(frame); document.removeEventListener("keydown", key, true); };
  }, [layer, closeTop]);
}
