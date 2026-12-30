import { GAME_DIAGNOSTICS_KEY } from './gameDiagnostics.ts';
import type { GameInterruption } from './gameLoop.ts';

const reasons = new Set<GameInterruption>([
  'frame-error', 'loop-stall', 'input-error', 'javascript-error', 'unhandled-rejection', 'render-error',
]);
const errorTypes = new Set([
  'Error', 'TypeError', 'ReferenceError', 'RangeError', 'SyntaxError', 'DOMException',
  'AbortError', 'NotAllowedError', 'NotSupportedError', 'InvalidStateError', 'NetworkError', 'SecurityError',
]);

// The browser store can be unavailable or edited. Only expose recognized codes
// and mission coordinates. Never render an exception, profile or user agent.
export function readPauseHistory(storage?: Pick<Storage, 'getItem'>) {
  try {
    const source = storage ?? window.localStorage;
    const records = JSON.parse(source.getItem(GAME_DIAGNOSTICS_KEY) ?? '[]');
    if (!Array.isArray(records)) return [];
    return records.slice(-20).reverse().flatMap(entry => {
      if (entry?.status !== 'paused' || !reasons.has(entry.reason) ||
          !Number.isInteger(entry.sector) || entry.sector < 1 || entry.sector > 500 ||
          typeof entry.at !== 'string' || !Number.isFinite(Date.parse(entry.at))) return [];
      return [{
        at: new Date(entry.at),
        sector: entry.sector as number,
        bonus: entry.encounter === 'bonus',
        reason: entry.reason as GameInterruption,
        error: errorTypes.has(entry.errorName) ? entry.errorName as string : '',
      }];
    });
  } catch { return []; }
}
