/**
 * Tries new versions of a tune until one passes the loop check. The composer is passed in, so the same retry works for the
 * built-in composer and the AI composer. The best failed attempt (fewest reasons) is returned when nothing passes.
 */
import { checkLoop, type LoopReport } from './loopCheck';
import type { MusicScore } from './types';

export interface LoopRetryResult {
  score: MusicScore;
  report: LoopReport;
  attempts: number;
}

export async function retryUntilLoops(compose: () => Promise<MusicScore>, maxAttempts = 3): Promise<LoopRetryResult> {
  const tries = Math.max(1, Math.floor(maxAttempts));
  let best: { score: MusicScore; report: LoopReport } | undefined;
  for (let attempt = 1; attempt <= tries; attempt++) {
    const score = await compose();
    const report = checkLoop(score);
    if (report.loopReady) return { score, report, attempts: attempt };
    if (!best || report.reasons.length < best.report.reasons.length) best = { score, report };
  }
  if (!best) throw new Error('No version of the tune was made.');
  return { ...best, attempts: tries };
}
