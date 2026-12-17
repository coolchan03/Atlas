/**
 * Git steps in coding chats (the Windows app, in a work folder that is a git repo):
 * - a branch per task: each coding chat gets its own branch, named atlas/ and a few words of its first task;
 * - a commit per step: each coding step commits only the files it wrote, so your own changes are never swept in;
 * - a pull request you approve: Atlas pushes the branch and opens the pull request only after you say yes, and never merges it.
 * The first time in a folder, Atlas asks once whether to use git steps there. Git commands run through the same shell as
 * run_shell, so its modes and folder limits apply.
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';

export type Run = (command: string, folder: string) => Promise<string>;
export type Confirm = (title: string, message: string, ok: string) => Promise<boolean>;

interface GitStepsState {
  enabled: boolean;
  /** The answer, per folder, to "use git steps here?". */
  folders: Record<string, 'yes' | 'no'>;
  /** The branch each coding chat works on. */
  branches: Record<string, string>;
  setEnabled: (on: boolean) => void;
  answer: (folder: string, yes: boolean) => void;
  setBranch: (chatId: string, branch: string) => void;
}

export const useGitSteps = create<GitStepsState>()(persist((set) => ({
  enabled: true,
  folders: {},
  branches: {},
  setEnabled: (enabled) => set({ enabled }),
  answer: (folder, yes) => set((s) => ({ folders: { ...s.folders, [folder]: yes ? 'yes' : 'no' } })),
  setBranch: (chatId, branch) => set((s) => ({ branches: { ...s.branches, [chatId]: branch } })),
}), { name: 'atlas-git-steps', storage: createJSONStorage(() => AsyncStorage) }));

/** A PowerShell string: single quotes, with any single quote doubled. */
export const psQuote = (s: string): string => `'${s.replace(/'/g, "''")}'`;

/** The branch for a task: atlas/ and its first few words, lower case, dashes between. */
export function branchFor(task: string, now = Date.now()): string {
  const words = task.toLowerCase().normalize('NFKD').replace(/[^a-z0-9\s-]/g, ' ').split(/\s+/).filter(Boolean).slice(0, 6);
  const slug = words.join('-').slice(0, 40).replace(/-+$/, '');
  return `atlas/${slug || `task-${now.toString(36)}`}`;
}

/** The commit title for a step: the task's first line, at most 72 characters. */
export function commitTitle(task: string): string {
  const line = task.split('\n').map((l) => l.trim()).find(Boolean) ?? 'Coding step';
  const one = line.replace(/\s+/g, ' ');
  return one.length > 72 ? `${one.slice(0, 69).replace(/\s+\S*$/, '')}...` : one;
}

/** Reads run_shell's reply: "Exit code N." and the output under it. */
export function parseRun(reply: string): { ok: boolean; out: string; ran: boolean } {
  const m = /^Exit code (-?\d+)\.\n?([\s\S]*)$/.exec(reply);
  if (!m) return { ok: false, out: reply, ran: false };
  const out = m[2] === '(no output)' ? '' : m[2].trim();
  return { ok: m[1] === '0', out, ran: true };
}

/** Owner and name from a GitHub remote address (https or ssh), or null for another host. */
export function githubRepoOf(remote: string): { owner: string; repo: string } | null {
  const m = /github\.com[:/]+([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/i.exec(remote.trim());
  return m ? { owner: m[1], repo: m[2] } : null;
}

const git = async (run: Run, folder: string, args: string) => parseRun(await run(`git ${args}`, folder));

/** Whether git steps apply in this folder, asking once per folder. */
async function appliesHere(run: Run, folder: string, confirm: Confirm): Promise<boolean> {
  const state = useGitSteps.getState();
  if (!state.enabled) return false;
  const inside = await git(run, folder, 'rev-parse --is-inside-work-tree');
  if (!inside.ok || inside.out !== 'true') return false;
  const said = state.folders[folder];
  if (said) return said === 'yes';
  const yes = await confirm('Use git steps in this folder?',
    `${folder} is a git repo. Atlantis can work on a branch of its own for each coding chat and commit each step there, with only the files it wrote. Nothing is pushed until you approve a pull request, and Atlantis never merges it.`,
    'Use git steps');
  useGitSteps.getState().answer(folder, yes);
  return yes;
}

/** Makes sure the chat's branch is checked out, making it the first time. An error message, or null. */
async function onBranch(run: Run, folder: string, branch: string): Promise<string | null> {
  const current = await git(run, folder, 'branch --show-current');
  if (current.ok && current.out === branch) return null;
  const exists = await git(run, folder, `rev-parse --verify --quiet ${psQuote(`refs/heads/${branch}`)}`);
  const switched = await git(run, folder, exists.ok ? `switch ${psQuote(branch)}` : `switch -c ${psQuote(branch)}`);
  return switched.ok ? null : `Could not switch to the branch ${branch}: ${switched.out.split('\n')[0] || 'git said no'}.`;
}

/**
 * The branch for a chat's first step: atlas/ and its task's words, with -2, -3 and so on when that branch is already there,
 * so two chats with the same first words never commit onto one branch, and a branch of the person's own is never taken over.
 */
async function freshBranch(run: Run, folder: string, task: string): Promise<string> {
  const base = branchFor(task);
  for (let n = 1; n < 20; n += 1) {
    const name = n === 1 ? base : `${base}-${n}`;
    const taken = await git(run, folder, `rev-parse --verify --quiet ${psQuote(`refs/heads/${name}`)}`);
    if (!taken.ok) return name;
  }
  return `${base}-${Date.now().toString(36)}`;
}

export interface CommitInput { chatId: string; folder: string; task: string; paths: string[]; run: Run; confirm: Confirm }

/**
 * Commits one coding step on the chat's branch. Returns a line for the chat, or '' when git steps do not apply
 * (not the Windows app, not a git repo, turned off, or the person said no for this folder).
 */
export async function commitStep({ chatId, folder, task, paths, run, confirm }: CommitInput): Promise<string> {
  const files = [...new Set(paths.filter(Boolean))];
  if (!files.length || !(await appliesHere(run, folder, confirm))) return '';
  const branch = useGitSteps.getState().branches[chatId] ?? (await freshBranch(run, folder, task));
  const problem = await onBranch(run, folder, branch);
  if (problem) return `${problem} The files are saved, but this step was not committed.`;
  useGitSteps.getState().setBranch(chatId, branch);
  const list = files.map(psQuote).join(' ');
  const added = await git(run, folder, `add -- ${list}`);
  if (!added.ok) return `The files are saved, but git could not add them: ${added.out.split('\n')[0]}`;
  const title = commitTitle(task);
  const committed = await git(run, folder, `commit -m ${psQuote(title)} -- ${list}`);
  if (!committed.ok) {
    return /nothing to commit|no changes added/i.test(committed.out) ? '' : `The files are saved, but the commit did not go through: ${committed.out.split('\n')[0]}`;
  }
  const sha = await git(run, folder, 'rev-parse --short HEAD');
  return `Committed "${title}"${sha.ok ? ` (${sha.out})` : ''} on the branch ${branch}.`;
}

export interface PullRequestInput {
  chatId: string; folder: string; title: string; body: string; run: Run; confirm: Confirm;
  /** Opens the pull request on GitHub when Atlas has a token for this repo; null when it cannot. */
  open: (repo: { owner: string; repo: string }, pr: { head: string; base: string; title: string; body: string }) => Promise<string | null>;
}

/** The default branch the pull request goes into, from origin's HEAD, else main. */
async function baseBranch(run: Run, folder: string): Promise<string> {
  const head = await git(run, folder, 'rev-parse --abbrev-ref origin/HEAD');
  return head.ok && head.out.startsWith('origin/') ? head.out.slice('origin/'.length) : 'main';
}

/** Pushes the chat's branch and opens a pull request, after the person says yes. Never merges. */
export async function openStepsPullRequest({ chatId, folder, title, body, run, confirm, open }: PullRequestInput): Promise<string> {
  const branch = useGitSteps.getState().branches[chatId];
  if (!branch) return 'This chat has no git steps branch yet. Git steps start with the first coding step in a git repo.';
  const base = await baseBranch(run, folder);
  const log = await git(run, folder, `log --oneline ${psQuote(`origin/${base}..${branch}`)}`);
  const stat = await git(run, folder, `diff --stat ${psQuote(`origin/${base}...${branch}`)}`);
  const commits = log.ok ? log.out : '';
  if (log.ok && !commits) return `The branch ${branch} has no commits that are not already on ${base}, so there is nothing to put in a pull request.`;
  const yes = await confirm('Open a pull request?',
    `Branch ${branch} into ${base}.\n\nCommits:\n${commits || '(could not list them)'}\n\n${stat.ok ? stat.out.split('\n').slice(-12).join('\n') : ''}\n\nAtlas will push the branch and open the pull request. Merging it is yours to do.`,
    'Push and open');
  if (!yes) return 'You said no, so nothing was pushed and no pull request was opened.';
  const pushed = await git(run, folder, `push -u origin ${psQuote(branch)}`);
  if (!pushed.ok) return `The push did not go through, so no pull request was opened: ${pushed.out.split('\n').slice(-3).join(' ')}`;
  const remote = await git(run, folder, 'remote get-url origin');
  const repo = remote.ok ? githubRepoOf(remote.out) : null;
  if (!repo) return `Pushed ${branch}. The remote is not on GitHub, so open the pull request on its own site.`;
  const url = await open(repo, { head: branch, base, title: title.trim() || commitTitle(commits.split('\n')[0]?.replace(/^\w+\s/, '') ?? branch), body }).catch(() => null);
  if (url) return `Opened the pull request: ${url}\nIt waits for your review. Atlantis will not merge it.`;
  return `Pushed ${branch}. To open the pull request, go to https://github.com/${repo.owner}/${repo.repo}/compare/${base}...${branch}?expand=1 (Atlas has no GitHub token for this repo in the GitHub screen).`;
}
