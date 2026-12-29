/**
 * The GitHub REST calls Atlas makes, one function per action. Each takes a connection (token and repo) and
 * returns plain data. Policy (which repos, which branches) is checked by the tools before these are called.
 */
import { decodeUtf8Base64, encodeRefPath, encodeUtf8Base64 } from './githubEncoding';
import { fetchWithDeadline } from '../../utils/fetchWithDeadline';

const API = 'https://api.github.com';

export class GitHubError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'GitHubError';
    this.status = status;
  }
}

/** A repo to talk to, with the token that may use it. */
export interface Conn { token: string; owner: string; repo: string }

/** The message the person and the model see for each failure. */
export function friendlyError(status: number, message?: string): string {
  if (status === 401) return 'GitHub did not accept the token. Check it in Atlantis settings.';
  if (status === 403) return `GitHub refused this, so the token may lack that permission: ${message ?? 'forbidden'}`;
  if (status === 404) return 'GitHub cannot find that. Check the repo, branch or path, and that the token can see the repo.';
  if (status === 429) return 'GitHub is limiting requests right now. Try again in a few minutes.';
  return message ? `GitHub said: ${message}` : `GitHub returned an error (${status}).`;
}

interface Request { token: string; method: string; path: string; body?: unknown }

async function call<T>(req: Request): Promise<T> {
  const { token, method, path, body } = req;
  const res = await fetchWithDeadline(`${API}${path}`, {
    method,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      'Content-Type': 'application/json',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  let data: any;
  try { data = text ? JSON.parse(text) : undefined; } catch { data = undefined; }
  if (!res.ok) throw new GitHubError(friendlyError(res.status, data?.message), res.status);
  return data as T;
}

const repoPath = (c: Conn) => `/repos/${encodeURIComponent(c.owner)}/${encodeURIComponent(c.repo)}`;
const refQuery = (ref?: string) => (ref ? `?ref=${encodeURIComponent(ref)}` : '');

export interface RepoInfo { full_name: string; default_branch: string; html_url: string }
export const getUser = (token: string) => call<{ login: string }>({ token: token, method: 'GET', path: '/user' });
export const getRepo = (c: Conn) => call<RepoInfo>({ token: c.token, method: 'GET', path: repoPath(c) });

export interface DirEntry { name: string; path: string; type: string; size: number }
export async function listDirectory(c: Conn, path: string, ref?: string): Promise<DirEntry[]> {
  const data = await call<unknown>({ token: c.token, method: 'GET', path: `${repoPath(c)}/contents/${encodeRefPath(path)}${refQuery(ref)}` });
  return Array.isArray(data) ? data as DirEntry[] : [];
}

export interface FileContent { text: string; sha: string; size: number }
export async function readFile(c: Conn, path: string, ref?: string): Promise<FileContent> {
  const data = await call<{ type: string; content?: string; sha: string; size: number }>({ token: c.token, method: 'GET', path: `${repoPath(c)}/contents/${encodeRefPath(path)}${refQuery(ref)}` });
  if (data.type !== 'file') throw new GitHubError('That path is a folder. Use github_list to see what is in it.', 400);
  // GitHub returns no content for a file over 1 MB; an empty answer for a non-empty file must not read as an empty file.
  if (typeof data.content !== 'string' || (data.content === '' && data.size > 0)) throw new GitHubError('That file is too large for Atlantis to read. Check it on GitHub instead.', 413);
  return { text: decodeUtf8Base64(data.content), sha: data.sha, size: data.size };
}

/** The sha of a file on a branch, or null when the file is not there yet. */
export async function fileShaOnBranch(c: Conn, path: string, branch: string): Promise<string | null> {
  try {
    const data = await call<{ sha: string }>({ token: c.token, method: 'GET', path: `${repoPath(c)}/contents/${encodeRefPath(path)}${refQuery(branch)}` });
    return data.sha;
  } catch (e) {
    if (e instanceof GitHubError && e.status === 404) return null;
    throw e;
  }
}

async function branchSha(c: Conn, branch: string): Promise<string | null> {
  try {
    const ref = await call<{ object: { sha: string } }>({ token: c.token, method: 'GET', path: `${repoPath(c)}/git/ref/heads/${encodeRefPath(branch)}` });
    return ref.object.sha;
  } catch (e) {
    if (e instanceof GitHubError && e.status === 404) return null;
    throw e;
  }
}

/** Makes the branch from the default branch when it does not exist yet. Returns true when it was made now. */
export async function ensureBranch(c: Conn, branch: string, defaultBranch: string): Promise<boolean> {
  if (await branchSha(c, branch)) return false;
  const base = await branchSha(c, defaultBranch);
  if (!base) throw new GitHubError(`The default branch ${defaultBranch} could not be found.`, 404);
  await call({ token: c.token, method: 'POST', path: `${repoPath(c)}/git/refs`, body: { ref: `refs/heads/${branch}`, sha: base } });
  return true;
}

export interface PutFile { path: string; text: string; message: string; branch: string; sha?: string | null }
/** Commits one file to a branch. Returns the commit's web address. */
export async function putFile(c: Conn, input: PutFile): Promise<string> {
  const body: Record<string, unknown> = { message: input.message, content: encodeUtf8Base64(input.text), branch: input.branch };
  if (input.sha) body.sha = input.sha;
  const data = await call<{ commit: { html_url: string } }>({ token: c.token, method: 'PUT', path: `${repoPath(c)}/contents/${encodeRefPath(input.path)}`, body: body });
  return data.commit.html_url;
}

export interface PullRequest { number: number; title: string; html_url: string; state?: string; head: { ref: string; repo?: { full_name: string } | null }; base?: { ref: string } }
export const openPullRequest = (c: Conn, input: { head: string; base: string; title: string; body: string }) =>
  call<PullRequest>({ token: c.token, method: 'POST', path: `${repoPath(c)}/pulls`, body: input });
export const listPullRequests = (c: Conn) => call<PullRequest[]>({ token: c.token, method: 'GET', path: `${repoPath(c)}/pulls?state=open&per_page=20` });
export const getPullRequest = (c: Conn, number: number) => call<PullRequest>({ token: c.token, method: 'GET', path: `${repoPath(c)}/pulls/${number}` });
export const mergePullRequest = (c: Conn, number: number) =>
  call<{ merged: boolean; message: string }>({ token: c.token, method: 'PUT', path: `${repoPath(c)}/pulls/${number}/merge`, body: { merge_method: 'merge' } });

export interface Workflow { id: number; name: string; path: string; state: string }
export async function listWorkflows(c: Conn): Promise<Workflow[]> {
  return (await call<{ workflows: Workflow[] }>({ token: c.token, method: 'GET', path: `${repoPath(c)}/actions/workflows?per_page=50` })).workflows;
}

/** Starts a workflow that has a workflow_dispatch trigger. */
export const runWorkflow = (c: Conn, input: { workflow: string; ref: string; inputs?: Record<string, string> }) =>
  call<void>({ token: c.token, method: 'POST', path: `${repoPath(c)}/actions/workflows/${encodeURIComponent(input.workflow)}/dispatches`, body: input.inputs ? { ref: input.ref, inputs: input.inputs } : { ref: input.ref } });

export interface WorkflowRun { name: string; status: string; conclusion: string | null; html_url: string; head_branch: string; created_at: string }
export async function listRuns(c: Conn, branch?: string): Promise<WorkflowRun[]> {
  const query = branch ? `&branch=${encodeURIComponent(branch)}` : '';
  return (await call<{ workflow_runs: WorkflowRun[] }>({ token: c.token, method: 'GET', path: `${repoPath(c)}/actions/runs?per_page=10${query}` })).workflow_runs;
}

/** The repos the account can see (its own and its organizations'), most recently pushed first. Used to pick which ones to list. */
export interface AccountRepo { full_name: string; private: boolean; default_branch: string; pushed_at: string | null }
export const listAccountRepos = (token: string) =>
  call<AccountRepo[]>({ token, method: 'GET', path: '/user/repos?per_page=50&sort=pushed&affiliation=owner,collaborator,organization_member' });

/** Makes a new PRIVATE repo in the account. Public repos are never made from here. */
export const createPrivateRepo = (token: string, name: string, description: string) =>
  call<{ full_name: string; html_url: string; default_branch: string }>({ token, method: 'POST', path: '/user/repos', body: { name, description, private: true, auto_init: true } });
