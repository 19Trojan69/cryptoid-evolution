// Memory overrides are for preferences only. Never treat a volatile copy of
// inventory, a credential or a score as a successful durable save.
const preferences = new Map<string, string>();
const listeners = new Set<() => void>();
let warning = false;
let dismissed = false;
export const storageLimited = () => warning || dismissed;
export function reportStorageFailure() {
  if (storageLimited()) return;
  warning = true;
  // Reads can run in a React state initializer. Notify after the render.
  queueMicrotask(() => listeners.forEach(notify => notify()));
}
export function dismissStorageWarning() {
  dismissed = true;
  warning = false;
  listeners.forEach(notify => notify());
}
export const hasStorageWarning = () => warning;
export function watchStorage(notify: () => void) {
  listeners.add(notify);
  return () => { listeners.delete(notify); };
}
export function readPreference(key: string) {
  if (preferences.has(key)) return preferences.get(key)!;
  try { return localStorage.getItem(key); }
  catch { reportStorageFailure(); return null; }
}
export function savePreference(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
    preferences.delete(key);
  } catch {
    preferences.set(key, value);
    reportStorageFailure();
  }
}
export function seedPreference(key: string, value: string) {
  try {
    if (!preferences.has(key) && localStorage.getItem(key) === null) localStorage.setItem(key, value);
  } catch { reportStorageFailure(); }
}
