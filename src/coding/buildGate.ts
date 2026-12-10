/**
 * Build gate: runs build steps in order and reports "pass" only when every step ran and exited 0. A step that
 * throws, or never reports an exit code, counts as a failure. Pure over an injected runner.
 */
export interface BuildStep { id: string; command: string }
export interface StepResult { id: string; exitCode: number | null; error?: string }
export type GateVerdict = { ok: true } | { ok: false; failedAt: string; reason: string };

export async function runBuildGate(
  steps: readonly BuildStep[],
  run: (step: BuildStep) => Promise<StepResult>,
): Promise<GateVerdict> {
  if (steps.length === 0) return { ok: false, failedAt: '(none)', reason: 'No build steps were given, so nothing passed.' };
  for (const step of steps) {
    let result: StepResult;
    try {
      result = await run(step);
    } catch (e) {
      return { ok: false, failedAt: step.id, reason: e instanceof Error ? e.message : 'The step threw.' };
    }
    if (result.exitCode === null || result.exitCode === undefined) {
      return { ok: false, failedAt: step.id, reason: result.error ?? 'No exit code was reported.' };
    }
    if (result.exitCode !== 0) return { ok: false, failedAt: step.id, reason: `Exit code ${result.exitCode}.` };
  }
  return { ok: true };
}
