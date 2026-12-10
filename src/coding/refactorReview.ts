/**
 * Reviews a planned rename before a person sees it. The reviewer finds files where the new name already
 * exists: renaming there would merge two different names. The fix drops those files from the plan and says so.
 * Pure: the files and the plan are passed in. The review loop (reviewLoop.ts) bounds the rounds.
 */
import type { FileEdit, RefactorPlan } from './refactorPlan';
import { runReviewLoop, type Finding, type ReviewLoopResult } from './reviewLoop';

const COLLIDE = 'collide:';

export interface ReviewedPlan { plan: RefactorPlan; review: ReviewLoopResult }

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Files that have edits and already contain the new name as a whole word. */
function collisions(files: Record<string, string>, edits: FileEdit[], to: string): Finding[] {
  const re = new RegExp(`(?<![\\w$])${escapeRe(to)}(?![\\w$])`);
  const touched = [...new Set(edits.map((e) => e.file))];
  return touched
    .filter((file) => re.test(files[file] ?? ''))
    .map((file) => ({ id: `${COLLIDE}${file}`, text: `"${to}" already appears in ${file}; renaming there would merge two names.` }));
}

/** Reviews the plan, dropping colliding files, until a review finds nothing or the rounds run out. */
export async function reviewRename(input: { files: Record<string, string>; plan: RefactorPlan; to: string }, maxRounds = 2): Promise<ReviewedPlan> {
  const { files, to } = input;
  let current = input.plan;
  const review = await runReviewLoop(
    maxRounds,
    async () => collisions(files, current.edits, to),
    async (findings) => {
      const dropped = new Set(findings.map((f) => f.id.slice(COLLIDE.length)));
      current = {
        ...current,
        edits: current.edits.filter((e) => !dropped.has(e.file)),
        warnings: [...current.warnings, ...findings.map((f) => `Left out: ${f.text}`)],
      };
    },
  );
  return { plan: current, review };
}
