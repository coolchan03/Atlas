/** Pull request and merge request review helpers for GitHub and GitLab. Posting always needs an explicit approval flag. */
import type { HttpClient } from './types';
import type { AdminPolicy } from '../../admin/types';
import { evaluatePolicy } from '../../admin/policy';
import { boundText, safeMessage } from './util';
import { maskSecretsAndCredentials, scanCodeChanges } from './securityChecks';

export interface ReviewTarget {
  provider: 'github' | 'gitlab';
  host: string;
  projectPath: string;
  number: number;
  webUrl: string;
}

export interface ReviewFile {
  filename: string;
  status?: string;
  additions?: number;
  deletions?: number;
  patch?: string;
}

export interface ReviewBundle {
  target: ReviewTarget;
  title: string;
  author?: string;
  sourceBranch?: string;
  targetBranch?: string;
  files: ReviewFile[];
  summary: string;
  checklist: string[];
  risk: 'low' | 'medium' | 'high';
  truncated: boolean;
}

export interface ReviewComment {
  path: string;
  line: number;
  body: string;
}

export interface FetchReviewInput {
  url: string;
  token?: string;
  http: HttpClient;
  policy?: AdminPolicy;
}

export interface SubmitReviewInput {
  bundle: ReviewBundle;
  token?: string;
  http: HttpClient;
  approved?: boolean;
  event?: 'COMMENT' | 'REQUEST_CHANGES' | 'APPROVE';
  body?: string;
  comments?: ReviewComment[];
  policy?: AdminPolicy;
}

const MAX_FILES = 100;
const MAX_FETCH_FILES = 300;
const PER_PAGE = 100;
const MAX_PATCH_CHARS = 2_000;
const MAX_SUMMARY_CHARS = 12_000;
const MAX_HTTP_TEXT = 4_000_000;

/** Parses a GitHub pull request or GitLab merge request web link. Rejects credentials in the URL. */
export function parseReviewTarget(link: string): ReviewTarget | null {
  if (typeof link !== 'string' || link.length > 2_000) return null;
  let url: URL;
  try { url = new URL(link.trim()); } catch { return null; }
  if ((url.protocol !== 'https:' && url.protocol !== 'http:') || url.username || url.password) return null;
  const host = url.hostname.toLowerCase();
  if (!/^[a-z0-9.-]+$/.test(host)) return null;
  const path = url.pathname.replace(/\/+$/, '');
  const github = /^\/([^/]+)\/([^/]+)\/pull\/(\d+)(?:\/.*)?$/.exec(path);
  if (github) {
    return { provider: 'github', host, projectPath: `${github[1]}/${github[2]}`, number: Number(github[3]), webUrl: url.toString() };
  }
  const gitlab = /^\/(.+)\/-\/merge_requests\/(\d+)(?:\/.*)?$/.exec(path);
  if (gitlab) {
    return { provider: 'gitlab', host, projectPath: gitlab[1].replace(/^\/+|\/+$/g, ''), number: Number(gitlab[2]), webUrl: url.toString() };
  }
  return null;
}

function apiBase(target: ReviewTarget): string {
  if (target.provider === 'github') return target.host === 'github.com' ? 'https://api.github.com' : `https://${target.host}/api/v3`;
  return `https://${target.host}/api/v4`;
}

function encodeProject(projectPath: string): string {
  return encodeURIComponent(projectPath);
}

function authHeaders(target: ReviewTarget, token?: string): Record<string, string> {
  const headers: Record<string, string> = target.provider === 'github'
    ? { Accept: 'application/vnd.github+json', 'User-Agent': 'Atlantis' }
    : { Accept: 'application/json' };
  if (token !== undefined && token !== '') {
    if (!token || /[\r\n]/.test(token)) throw new Error('The access token contains invalid characters.');
    if (target.provider === 'github') headers.Authorization = `Bearer ${token}`;
    else headers['PRIVATE-TOKEN'] = token;
  }
  return headers;
}

async function requestJson<T>(input: { http: HttpClient; method: string; url: string; headers: Record<string, string>; body?: string; action: string }): Promise<T> {
  let response;
  try { response = await input.http.request(input.method, input.url, { headers: input.headers, ...(input.body ? { body: input.body } : {}) }); }
  catch (error) { throw new Error(`${input.action} could not reach the server: ${safeMessage(error)}`); }
  if (!response.ok) {
    const detail = boundText(maskSecretsAndCredentials(response.text || ''), 300).text;
    const suffix = detail ? `: ${detail}` : '.';
    throw new Error(`${input.action} failed (HTTP ${response.status})${suffix}`);
  }
  if (response.text.length > MAX_HTTP_TEXT) throw new Error(`${input.action} returned a response that is too large.`);
  if (!response.text.trim()) return {} as T;
  try { return JSON.parse(response.text) as T; } catch { throw new Error(`${input.action} returned a response that is not valid JSON.`); }
}

function riskFrom(files: ReviewFile[], patchText: string, totalFiles = files.length): { risk: ReviewBundle['risk']; checklist: string[]; secretCount: number } {
  const checklist: string[] = [];
  const normalized = files.map((file) => file.filename.toLowerCase());
  const testFiles = normalized.filter((name) => /(^|\/)(tests?|__tests__|spec|specs)\//.test(name) || /\.(test|spec)\.[a-z0-9]+$/.test(name));
  checklist.push(testFiles.length ? `Tests changed: ${testFiles.slice(0, 5).join(', ')}` : 'No test file changed; ask for test evidence.');
  if (normalized.some((name) => /\.(sql|prisma)$/.test(name) || /migrat/.test(name))) checklist.push('Database or migration files changed; check rollback and compatibility.');
  if (normalized.some((name) => /(^|\/)(package\.json|requirements\.txt|go\.mod|cargo\.toml)$/.test(name))) checklist.push('Dependency files changed; run the dependency audit.');
  if (normalized.some((name) => /(^|\/)(Dockerfile|\.github\/workflows|\.gitlab-ci\.yml$)/.test(name))) checklist.push('Build or CI files changed; check permissions and secrets.');
  if (files.some((file) => (file.patch?.length ?? 0) > MAX_PATCH_CHARS)) checklist.push('A large patch was shortened; read the full file diff before approving.');
  const scan = scanCodeChanges([{ path: 'review.diff', content: patchText }]);
  const secretCount = scan.findings.length;
  if (secretCount) checklist.push(`${secretCount} secret or dangerous code pattern${secretCount === 1 ? '' : 's'} found in the diff.`);
  const changedLines = files.reduce((sum, file) => sum + (file.additions ?? 0) + (file.deletions ?? 0), 0);
  const risk: ReviewBundle['risk'] = secretCount > 0 || totalFiles > MAX_FILES ? 'high' : changedLines > 1_500 || totalFiles > 25 ? 'medium' : 'low';
  if (changedLines > 1_500 || files.length > 25) checklist.push('Large change; split or review carefully.');
  checklist.push('Check tests, error paths and permissions before approving.');
  return { risk, checklist, secretCount };
}

/** Bounded, secret-redacted review text. It never includes credentials even if the diff contains them. */
export function buildReviewSummary(input: { title?: string; body?: string; files: ReviewFile[]; maxChars?: number }): { summary: string; checklist: string[]; risk: ReviewBundle['risk']; truncated: boolean } {
  const files = input.files.slice(0, MAX_FILES);
  const patchText = files.map((file) => file.patch ?? '').join('\n');
  const assessed = riskFrom(files, patchText, input.files.length);
  const totalFiles = input.files.length;
  const totalAdds = files.reduce((sum, file) => sum + (file.additions ?? 0), 0);
  const totalDels = files.reduce((sum, file) => sum + (file.deletions ?? 0), 0);
  const shownFiles = totalFiles > files.length ? `first ${files.length} shown` : '';
  const description = input.body ? boundText(maskSecretsAndCredentials(input.body.replace(/\s+/g, ' ').trim()), 600).text : '';
  const fileLines = files.map((file) => {
    const stats = `${file.status ?? 'modified'} +${file.additions ?? 0} -${file.deletions ?? 0}`;
    const patch = file.patch ? boundText(maskSecretsAndCredentials(file.patch), MAX_PATCH_CHARS).text : '';
    const heading = `## ${boundText(maskSecretsAndCredentials(file.filename), 240).text} (${stats})`;
    return patch ? `${heading}\n${patch}` : heading;
  });
  const shown = shownFiles ? ` (${shownFiles})` : '';
  const lines = [
    `Review: ${maskSecretsAndCredentials(input.title || 'Untitled change')}`,
    `Files: ${totalFiles}${shown}; +${totalAdds} -${totalDels} in shown files.`,
    `Risk: ${assessed.risk}.`,
    description ? `Description: ${description}` : '',
    'Checklist:',
    ...assessed.checklist.map((item) => `- ${item}`),
    '',
    'Changed files:',
    ...fileLines,
  ].filter((line) => line !== '');
  const complete = lines.join('\n');
  const bounded = boundText(complete, input.maxChars ?? MAX_SUMMARY_CHARS);
  return { summary: bounded.text, checklist: assessed.checklist, risk: assessed.risk, truncated: bounded.truncated || totalFiles > files.length };
}

interface GitHubPr { title?: string; body?: string; user?: { login?: string }; head?: { ref?: string }; base?: { ref?: string }; changed_files?: number }
interface GitHubFile { filename?: string; status?: string; additions?: number; deletions?: number; patch?: string }

async function fetchGitHubFiles(base: string, headers: Record<string, string>, http: HttpClient): Promise<{ files: ReviewFile[]; truncated: boolean }> {
  const files: ReviewFile[] = [];
  let truncated = false;
  const maxPages = Math.ceil(MAX_FETCH_FILES / PER_PAGE);
  for (let page = 1; page <= maxPages; page += 1) {
    const raw = await requestJson<GitHubFile[]>({ http, method: 'GET', url: `${base}/files?per_page=${PER_PAGE}&page=${page}`, headers, action: 'GitHub pull request files' });
    const list = Array.isArray(raw) ? raw : [];
    for (const file of list) {
      if (files.length >= MAX_FETCH_FILES) { truncated = true; break; }
      files.push({ filename: String(file.filename ?? 'unknown'), status: file.status, additions: file.additions, deletions: file.deletions, patch: file.patch });
    }
    if (truncated) break;
    if (list.length < PER_PAGE) return { files, truncated };
    if (page === maxPages) truncated = true;
  }
  return { files, truncated };
}

async function fetchGitHub(target: ReviewTarget, token: string | undefined, http: HttpClient): Promise<ReviewBundle> {
  const headers = authHeaders(target, token);
  const [owner, repo] = target.projectPath.split('/');
  const base = `${apiBase(target)}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls/${target.number}`;
  const pr = await requestJson<GitHubPr>({ http, method: 'GET', url: base, headers, action: 'GitHub pull request' });
  const result = await fetchGitHubFiles(base, headers, http);
  const files = result.files;
  const summary = buildReviewSummary({ title: pr.title, body: pr.body, files });
  const totalChanged = typeof pr.changed_files === 'number' && Number.isFinite(pr.changed_files) ? pr.changed_files : 0;
  return {
    target, title: String(pr.title ?? 'Untitled pull request'), author: pr.user?.login,
    sourceBranch: pr.head?.ref, targetBranch: pr.base?.ref, files,
    ...summary,
    truncated: summary.truncated || result.truncated || totalChanged > files.length,
  };
}

interface GitLabMr { title?: string; description?: string; author?: { name?: string; username?: string }; source_branch?: string; target_branch?: string }
interface GitLabChange { old_path?: string; new_path?: string; diff?: string; new_file?: boolean; deleted_file?: boolean; renamed_file?: boolean }

async function fetchGitLab(target: ReviewTarget, token: string | undefined, http: HttpClient): Promise<ReviewBundle> {
  const headers = authHeaders(target, token);
  const base = `${apiBase(target)}/projects/${encodeProject(target.projectPath)}/merge_requests/${target.number}`;
  const mr = await requestJson<GitLabMr>({ http, method: 'GET', url: base, headers, action: 'GitLab merge request' });
  const changes = await requestJson<{ changes?: GitLabChange[] }>({ http, method: 'GET', url: `${base}/changes`, headers, action: 'GitLab merge request changes' });
  const rawChanges = Array.isArray(changes.changes) ? changes.changes.slice(0, MAX_FETCH_FILES) : [];
  const files: ReviewFile[] = rawChanges.map((change) => ({
    filename: String(change.new_path ?? change.old_path ?? 'unknown'),
    status: change.new_file ? 'added' : change.deleted_file ? 'removed' : change.renamed_file ? 'renamed' : 'modified',
    patch: change.diff,
  }));
  const summary = buildReviewSummary({ title: mr.title, body: mr.description, files });
  const totalChanges = Array.isArray(changes.changes) ? changes.changes.length : rawChanges.length;
  return {
    target, title: String(mr.title ?? 'Untitled merge request'), author: mr.author?.name ?? mr.author?.username,
    sourceBranch: mr.source_branch, targetBranch: mr.target_branch, files,
    ...summary,
    truncated: summary.truncated || totalChanges > rawChanges.length,
  };
}

/** Fetches the change and returns a bounded, redacted review. No POST is made here. */
export async function fetchReview(input: FetchReviewInput): Promise<ReviewBundle> {
  const target = parseReviewTarget(input.url);
  if (!target) throw new Error('Paste a GitHub pull request or GitLab merge request link.');
  if (input.policy) {
    const decision = evaluatePolicy(input.policy, { kind: 'tool', id: `pr-review:${target.provider}`, requiresNetwork: true });
    if (!decision.allowed) throw new Error(decision.reason);
  }
  return target.provider === 'github' ? fetchGitHub(target, input.token, input.http) : fetchGitLab(target, input.token, input.http);
}

function sanitizeComments(comments: ReviewComment[] | undefined): ReviewComment[] {
  return (comments ?? []).slice(0, 50).map((comment) => {
    if (typeof comment.path !== 'string' || !comment.path.trim() || comment.path.length > 240 || comment.path.split('').some((ch) => ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127)) {
      throw new Error('A review comment path is not safe.');
    }
    if (!Number.isInteger(comment.line) || comment.line < 1 || comment.line > 10_000_000) throw new Error('A review comment needs a valid line number.');
    if (typeof comment.body !== 'string' || !comment.body.trim()) throw new Error('A review comment needs text.');
    return { path: comment.path, line: comment.line, body: boundText(maskSecretsAndCredentials(comment.body), 2_000).text };
  });
}

/** Posts a review only when approved is exactly true. Otherwise returns a redacted payload preview. */
export async function submitReview(input: SubmitReviewInput): Promise<{ posted: boolean; requiresApproval?: boolean; url: string; payloadPreview?: { method: string; url: string; bodyPreview: string } }> {
  const target = input.bundle.target;
  if (input.policy) {
    const decision = evaluatePolicy(input.policy, { kind: 'tool', id: `pr-review:${target.provider}`, requiresNetwork: true, externalSend: true, approved: input.approved === true });
    if (!decision.allowed && !(decision.requiresApproval && input.approved !== true)) throw new Error(decision.reason);
  }
  const headers = { ...authHeaders(target, input.token), 'Content-Type': 'application/json' };
  const reviewBody = boundText(maskSecretsAndCredentials(input.body ?? input.bundle.summary), MAX_SUMMARY_CHARS).text;
  const comments = sanitizeComments(input.comments);
  let url: string;
  let payload: Record<string, unknown>;
  if (target.provider === 'github') {
    const [owner, repo] = target.projectPath.split('/');
    url = `${apiBase(target)}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls/${target.number}/reviews`;
    payload = { body: reviewBody, event: input.event ?? 'COMMENT', ...(comments.length ? { comments: comments.map((comment) => ({ path: comment.path, line: comment.line, body: comment.body })) } : {}) };
  } else {
    url = `${apiBase(target)}/projects/${encodeProject(target.projectPath)}/merge_requests/${target.number}/notes`;
    const notices = comments.map((comment) => `- ${comment.path}:${comment.line} ${comment.body}`).join('\n');
    const inline = notices ? `\n\nInline notes:\n${notices}` : '';
    payload = { body: boundText(`${reviewBody}${inline}`, 16_000).text };
  }
  const serialized = JSON.stringify(payload);
  if (input.approved !== true) {
    return { posted: false, requiresApproval: true, url, payloadPreview: { url, method: 'POST', bodyPreview: boundText(maskSecretsAndCredentials(serialized), 1_000).text } };
  }
  const result = await requestJson<Record<string, unknown>>({ http: input.http, method: 'POST', url, headers, body: serialized, action: target.provider === 'github' ? 'Posting the GitHub review' : 'Posting the GitLab note' });
  return { posted: true, url: String(result.html_url ?? result.web_url ?? url) };
}

/** Adapts a fetch implementation into the injected HTTP boundary used by review and CI helpers. */
export function createFetchHttpClient(fetchImpl: (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) => Promise<{ ok: boolean; status: number; text(): Promise<string> }>): HttpClient {
  return {
    async request(method, url, options = {}) {
      const response = await fetchImpl(url, { method, headers: options.headers, ...(options.body ? { body: options.body } : {}) });
      return { ok: response.ok, status: response.status, text: await response.text() };
    },
  };
}
