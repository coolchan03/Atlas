/**
 * Stopping a manual model comparison can itself fail. These helpers keep that failure visible and make sure a
 * new benchmark cannot start until the previous model has confirmed that it stopped.
 */
import type { CompareModel, CompareRunner } from './types';

export interface StopResult {
  ok: boolean;
  error?: string;
}

/** Asks the runner to stop and reports whether the engine confirmed it. Never throws. */
export async function stopComparison(
  runner: Pick<CompareRunner, 'stop'>,
  model: CompareModel | null,
): Promise<StopResult> {
  try {
    await runner.stop(model);
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error && error.message ? error.message : 'The model did not confirm that it stopped.',
    };
  }
}

/** A benchmark may start only when no run is active, no stop is pending and the last stop was confirmed. */
export function canStartBenchmark(state: { busy: boolean; stopPending: boolean; stopUnverified: boolean }): boolean {
  return !state.busy && !state.stopPending && !state.stopUnverified;
}
