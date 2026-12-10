/**
 * Review loop: review, fix, re-review, for at most `maxRounds`. Stops early when a review finds nothing. Pure over
 * injected review and fix functions. Reports "unresolved" when the bound is reached with findings still open.
 */
export interface Finding { id: string; text: string }
export interface ReviewRound { round: number; findings: Finding[] }
export interface ReviewLoopResult { status: 'clean' | 'unresolved'; rounds: ReviewRound[] }

export async function runReviewLoop(
  maxRounds: number,
  review: () => Promise<Finding[]>,
  fix: (findings: Finding[]) => Promise<void>,
): Promise<ReviewLoopResult> {
  if (!Number.isInteger(maxRounds) || maxRounds < 1) throw new Error('maxRounds must be a whole number of at least 1.');
  const rounds: ReviewRound[] = [];
  for (let round = 1; round <= maxRounds; round++) {
    const findings = await review();
    rounds.push({ round, findings });
    if (findings.length === 0) return { status: 'clean', rounds };
    if (round < maxRounds) await fix(findings);
  }
  return { status: 'unresolved', rounds };
}
