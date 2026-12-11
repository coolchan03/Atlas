/**
 * A cap on how much one run may spend. The app does not see provider bills, so spend is estimated as tokens: about four characters
 * per token of what the run produced and read back. A run that goes past its cap is stopped between rounds, with a plain reason.
 * Pure.
 */

/** Default estimated tokens for one run (a long research run fits; a runaway loop does not). */
export const RUN_TOKEN_BUDGET = 400_000;

const CHARS_PER_TOKEN = 4;

export const estimateTokens = (text: string): number => Math.ceil(text.length / CHARS_PER_TOKEN);

export type BudgetVerdict = { ok: true } | { ok: false; reason: string };

export function createCostBrake(budget: number = RUN_TOKEN_BUDGET) {
  const limit = Math.max(1, Math.floor(budget));
  let spent = 0;
  return {
    /** Adds what one round produced or read back, then says whether the run may go on. */
    record(text: string): BudgetVerdict {
      spent += estimateTokens(text);
      if (spent <= limit) return { ok: true };
      return { ok: false, reason: `This run used about ${spent.toLocaleString('en-US')} tokens, past its limit of ${limit.toLocaleString('en-US')}. Stopped to keep the cost down. Ask to continue to start a new run.` };
    },
    spent: () => spent,
  };
}
