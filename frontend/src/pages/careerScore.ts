// A completed run is banked by the server exactly once. Checkpoints, including
// resumed ones, already contain every point earned in the current run.
export function careerTotal(banked: number | null, run: number): number | null {
  if (banked === null || !Number.isSafeInteger(banked) || banked < 0 ||
      !Number.isSafeInteger(run) || run < 0 || !Number.isSafeInteger(banked + run)) return null;
  return banked + run;
}

export async function readCareerBase(network: 'testnet' | 'mainnet', read: () => Promise<{ data: unknown }>): Promise<number | null> {
  try {
    const { data } = await read();
    if (!data || typeof data !== 'object' || !('network' in data) || data.network !== network ||
        !('careerScore' in data) || typeof data.careerScore !== 'number') return null;
    return careerTotal(data.careerScore, 0);
  } catch {
    // A missing leaderboard must never prevent flight or be treated as a saved zero.
    return null;
  }
}
