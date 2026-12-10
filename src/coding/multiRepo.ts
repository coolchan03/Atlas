/**
 * Multi-repo task: a task lists its repositories and runs one step per repo, in the listed order. The run stops at
 * the first failure so later repos are not changed against a broken earlier one. Pure over an injected runner.
 */
export interface RepoStep { repo: string; action: string }
export interface RepoOutcome { repo: string; ok: boolean; message: string }
export interface MultiRepoResult { complete: boolean; outcomes: RepoOutcome[]; notRun: string[] }

export async function runMultiRepo(
  steps: readonly RepoStep[],
  run: (step: RepoStep) => Promise<{ ok: boolean; message: string }>,
): Promise<MultiRepoResult> {
  const outcomes: RepoOutcome[] = [];
  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];
    let res: { ok: boolean; message: string };
    try {
      res = await run(step);
    } catch (e) {
      res = { ok: false, message: e instanceof Error ? e.message : 'The step threw.' };
    }
    outcomes.push({ repo: step.repo, ok: res.ok, message: res.message });
    if (!res.ok) return { complete: false, outcomes, notRun: steps.slice(i + 1).map((s) => s.repo) };
  }
  return { complete: true, outcomes, notRun: [] };
}
