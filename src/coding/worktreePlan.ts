/**
 * Separate worktree helper: names the worktree folder and the branch for a coding task. Pure. It does not create
 * the worktree; the caller runs `git worktree add <path> -b <branch>` after showing the plan.
 */
export type BranchKind = 'feat' | 'fix' | 'chore' | 'docs' | 'test';

export interface WorktreePlan { branch: string; path: string; command: string }

/** A branch-safe slug: lowercase words joined by hyphens, at most 40 characters. */
export function taskSlug(title: string): string {
  const s = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/g, '');
  if (!s) throw new Error('The task needs a title with letters or numbers.');
  return s;
}

export function planWorktree(repoRoot: string, title: string, kind: BranchKind = 'feat'): WorktreePlan {
  const slug = taskSlug(title);
  const branch = `${kind}/${slug}`;
  const path = `${repoRoot.replace(/\/+$/, '')}/.claude/worktrees/${slug}`;
  return { branch, path, command: `git worktree add "${path}" -b ${branch}` };
}
