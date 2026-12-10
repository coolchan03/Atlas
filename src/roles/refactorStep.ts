/**
 * The refactor role's step. It plans a rename or a file move from a goal (a JSON object), reviews the plan, and
 * returns the reviewed edits as text. Nothing is applied here: a role has no one to say yes to a write, so the
 * person applies the plan after reading it. The model is not called for this step.
 *
 * Goal: {"op":"rename","from":"oldName","to":"newName","files":["src/a.ts"]}
 *   or  {"op":"move","from":"src/a.ts","to":"src/b.ts","files":["src/c.ts"]}
 */
import { planMove, planRename, type RefactorPlan } from '../coding/refactorPlan';
import { reviewRename } from '../coding/refactorReview';
import type { StepResult } from './roleRunner';

/** The profile id that marks a role as a refactor role (start_role with kind "refactor"). */
export const REFACTOR_ROLE_ID = 'refactor';

export interface RefactorGoal { op: 'rename' | 'move'; from: string; to: string; files: string[] }

export function parseRefactorGoal(goal: string): RefactorGoal {
  let raw: Record<string, unknown>;
  try { raw = JSON.parse(goal) as Record<string, unknown>; } catch { throw new Error('A refactor goal must be a JSON object with op, from, to and files.'); }
  const { op, from, to, files } = raw;
  if (op !== 'rename' && op !== 'move') throw new Error('op must be "rename" or "move".');
  if (typeof from !== 'string' || !from.trim() || typeof to !== 'string' || !to.trim()) throw new Error('from and to are needed.');
  if (!Array.isArray(files) || files.length === 0 || !files.every((f) => typeof f === 'string')) throw new Error('files must be a non-empty list of paths.');
  return { op, from: from.trim(), to: to.trim(), files: files as string[] };
}

/** One line per edit group, so the reviewer and the person see what would change. */
export function describePlan(plan: RefactorPlan): string {
  const files = new Set(plan.edits.map((e) => e.file)).size;
  const lines = [`${plan.edits.length} edit${plan.edits.length === 1 ? '' : 's'} in ${files} file${files === 1 ? '' : 's'}. Not applied yet.`];
  for (const r of plan.renamedFiles) lines.push(`Move ${r.from} to ${r.to}.`);
  for (const e of plan.edits) lines.push(`${e.file}:${e.line}  ${e.after.trim()}`);
  for (const w of plan.warnings) lines.push(`Note: ${w}`);
  return lines.join('\n');
}

/** Plans and reviews one refactor. `readText` is the device boundary: it returns a file's text. */
export async function runRefactorStep(goal: string, readText: (path: string) => Promise<string>): Promise<StepResult> {
  const g = parseRefactorGoal(goal);
  const files: Record<string, string> = {};
  for (const path of g.files) files[path] = await readText(path);
  const plan = g.op === 'rename' ? planRename(files, g.from, g.to) : planMove(files, g.from, g.to);
  const reviewed = g.op === 'rename'
    ? await reviewRename({ files, plan, to: g.to })
    : { plan, review: { status: 'clean' as const, rounds: [] } };
  const text = describePlan(reviewed.plan);
  if (reviewed.review.status === 'clean') return { outcome: { kind: 'done' }, result: text };
  return { outcome: { kind: 'failed', error: 'The review still found problems after the rounds allowed.' }, result: text };
}
