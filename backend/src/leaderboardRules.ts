import type { PlayerSave } from './playerSave';

export const TOP_LIMIT = 100;

// A server-started run bounds obvious fabricated submissions. Gameplay still
// executes in the browser; this is not a full authoritative anti-cheat system.
export const validRunScore = (score: unknown, startedAt: number, now: number) =>
  Number.isSafeInteger(score) && typeof score === "number" && score >= 0 &&
  Number.isFinite(startedAt) && now >= startedAt && now - startedAt <= 8 * 60 * 60 * 1000 &&
  (score === 0 || now - startedAt >= 5_000) &&
  score <= 300 + Math.floor((now - startedAt) / 1000) * 80;

export function validResumedBonusScore(score: number, run: { id: string; startedAt: number; scoreBase?: number }, player: PlayerSave | undefined, now: number) {
  const start = player?.lastStart;
  const base = run.scoreBase ?? 0;
  const earned = score - base;
  if (!Number.isSafeInteger(score) || !Number.isSafeInteger(earned) || earned < 0
    || player?.activeRunId !== run.id || start?.runMeta?.id !== run.id || start.startPhase !== 'bonus'
    || !Number.isInteger(start.startSector) || start.startSector < 10 || start.startSector > 500
    || start.startSector % 10 !== 0 || start.checkpoint?.score !== base) return false;
  const hits = start.combat?.state?.bonusHits ?? 0;
  if (!Number.isInteger(hits) || hits < 0 || hits > 12) return false;
  const remaining = 12 - hits;
  // One allowance per resumed bonus, anchored to the server's starting save.
  // It covers remaining targets, possible doubles and the completion award.
  const bonus = remaining * 150 + Math.ceil(remaining / 2) * 50 + 3_000;
  return validRunScore(Math.max(0, earned - bonus), run.startedAt, now);
}

// A resumed finale has a fixed number of targets. Waiting must not unlock extra
// points. An unpaired hit can carry over, so allow one double on an odd delta.
// A medal is only paid with the completed bonus, never at a combat checkpoint.
export function validResumedFinalBonus(score: number, run: { id: string; startedAt: number; scoreBase?: number },
  player: PlayerSave | undefined, now: number, hits: number | undefined, completed: boolean, spawned = 12) {
  if (!player || player.lastStart?.startSector !== 500 || player.mission?.sector !== 500 || player.mission.phase !== "bonus"
    || typeof hits !== "number" || !Number.isInteger(hits) || hits < 0 || hits > 12
    || !Number.isInteger(spawned) || spawned > 12 || hits > spawned
    || !validResumedBonusScore(score, run, player, now)) return false;
  const previous = player.lastStart.combat?.state?.bonusHits ?? 0;
  const saved = player.mission.combat?.state.bonusHits ?? previous;
  if (!Number.isInteger(saved) || saved < previous || hits < saved) return false;
  const payout = !completed ? 0 : hits === 12 ? 3000 : hits >= 9 ? 1500 : hits >= 5 ? 750 : 0;
  const allowance = (delta: number) => delta * 150 + Math.ceil(delta / 2) * 50 + payout;
  return score - (run.scoreBase ?? 0) <= allowance(hits - previous)
    && score - player.mission.snapshot.score <= allowance(hits - saved);
}
