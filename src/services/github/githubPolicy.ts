/**
 * The rules that keep the agent's GitHub access safe. Pure: no network, no storage.
 * Atlas only touches repos the person listed, writes only to branches it created under atlas/,
 * never writes to the default branch, and merges only the pull requests it opened.
 */

export const ATLAS_BRANCH_PREFIX = 'atlas/';
const REPO_NAME = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const BRANCH_NAME = /^atlas\/[A-Za-z0-9._/-]+$/;

/** "owner/name" split into its parts, or null when it is not a repo name. */
export function parseRepo(full: string): { owner: string; repo: string; full: string } | null {
  const trimmed = full.trim();
  if (!REPO_NAME.test(trimmed)) return null;
  const [owner, repo] = trimmed.split('/');
  return { owner, repo, full: `${owner}/${repo}` };
}

/** Whether the person listed this repo as one Atlas may use. Compared without regard to case, as GitHub does. */
export function isAllowedRepo(allowed: string[], full: string): boolean {
  const wanted = full.trim().toLowerCase();
  return allowed.some((r) => r.toLowerCase() === wanted);
}

/** An error message when Atlas may not write to this branch, or null when it may. */
export function branchWriteProblem(branch: string, defaultBranch: string): string | null {
  const name = branch.trim();
  if (!BRANCH_NAME.test(name) || name.includes('..') || name.endsWith('/') || name.endsWith('.lock')) {
    return `Atlantis writes only to its own branches, named ${ATLAS_BRANCH_PREFIX} followed by a short name (letters, digits, dots, dashes and slashes).`;
  }
  if (name === defaultBranch) return `Atlantis never writes to the default branch (${defaultBranch}). Use a branch named ${ATLAS_BRANCH_PREFIX}....`;
  return null;
}

/** An error message when a file path could escape the repo or is empty, or null when it is a plain repo path. */
export function pathProblem(path: string): string | null {
  const p = path.trim();
  if (!p) return 'Give the file path inside the repo, for example src/app.ts.';
  if (p.startsWith('/') || p.includes('\\') || p.split('/').some((part) => part === '..' || part === '')) {
    return 'The file path must be relative to the repo root, with no .. or empty parts.';
  }
  return null;
}

/** Whether a change touches a GitHub workflow file, which can run code on GitHub. The confirm says so. */
export const touchesWorkflow = (path: string): boolean => path.trim().startsWith('.github/workflows/');

/** Whether Atlas may merge a pull request from this head branch: only the branches it opened itself. */
export const isAtlasBranch = (branch: string): boolean => branch.startsWith(ATLAS_BRANCH_PREFIX);

/** Whether a pull request is one Atlas opened: a branch under atlas/ in this same repo, not a fork's branch with that name. */
export const isAtlasPullRequest = (pr: { head: { ref: string; repo?: { full_name: string } | null } }, full: string): boolean =>
  isAtlasBranch(pr.head.ref) && pr.head.repo?.full_name?.toLowerCase() === full.toLowerCase();

/** A branch name for a new change, made from a short label and the time, so it never clashes with an old one. */
export function newBranchName(label: string, now = Date.now()): string {
  const slug = label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'change';
  return `${ATLAS_BRANCH_PREFIX}${slug}-${now.toString(36)}`;
}
