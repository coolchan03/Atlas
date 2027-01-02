/** CI triggers for GitHub workflow_dispatch and GitLab pipelines. Every trigger needs approved: true and is bounded. */
import type { HttpClient, Sleep } from './types';
import type { AdminPolicy } from '../../admin/types';
import { evaluatePolicy } from '../../admin/policy';
import { boundText, clampInt, safeMessage } from './util';
import { redactForSharing } from '../../utils/explainError';

export interface CiRunSummary {
  id: string;
  status: string;
  conclusion?: string;
  url?: string;
  provider: 'github' | 'gitlab';
  ref?: string;
}

export interface GitHubDispatchInput {
  owner: string;
  repo: string;
  workflow: string;
  ref: string;
  inputs?: Record<string, string>;
  token?: string;
  http: HttpClient;
  approved?: boolean;
  policy?: AdminPolicy;
}

export interface GitLabTriggerInput {
  projectPath: string;
  ref: string;
  triggerToken: string;
  variables?: Record<string, string>;
  apiToken?: string;
  host?: string;
  http: HttpClient;
  approved?: boolean;
  policy?: AdminPolicy;
}

export interface PollOptions {
  maxAttempts?: number;
  intervalMs?: number;
  sleep?: Sleep;
}

const SAFE_NAME = /^[A-Za-z0-9_.-]{1,120}$/;
const SAFE_REF = /^[A-Za-z0-9._/@-]{1,200}$/;
const MAX_INPUT_VALUE = 2_000;
const MAX_TEXT = 500_000;

function enforceCiPolicy(policy: AdminPolicy | undefined, id: string, options: { approved?: boolean; externalSend?: boolean } = {}): void {
  if (!policy) return;
  const approved = options.approved === true;
  const decision = evaluatePolicy(policy, { kind: 'tool', id, requiresNetwork: true, ...(options.externalSend ? { externalSend: true } : {}), approved });
  if (!decision.allowed && !(decision.requiresApproval && !approved)) throw new Error(decision.reason);
}

function checkToken(token: string, label: string): void {
  if (!token || token.length > 4_000 || /[\r\n]/.test(token)) throw new Error(`${label} is not valid.`);
}

function checkRef(ref: string): string {
  const value = ref.trim();
  if (!SAFE_REF.test(value) || value.startsWith('-') || value.includes('..')) throw new Error('The Git ref is not safe.');
  return value;
}

function checkInputs(inputs: Record<string, string> | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(inputs ?? {})) {
    if (!/^[A-Za-z_][A-Za-z0-9_-]{0,60}$/.test(key)) throw new Error('A CI input name is not valid.');
    if (typeof value !== 'string' || value.length > MAX_INPUT_VALUE || value.split('').some((ch) => ch === '\0' || ch === '\r' || ch === '\n')) {
      throw new Error('A CI input value is too long or invalid.');
    }
    out[key] = value;
  }
  if (Object.keys(out).length > 30) throw new Error('Too many CI inputs.');
  return out;
}

function githubHeaders(token?: string): Record<string, string> {
  if (token !== undefined) checkToken(token, 'The GitHub token');
  return {
    Accept: 'application/vnd.github+json', 'User-Agent': 'Atlantis', 'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

async function request(input: { http: HttpClient; method: string; url: string; headers: Record<string, string>; body?: string; action: string }) {
  let response;
  try { response = await input.http.request(input.method, input.url, { headers: input.headers, ...(input.body ? { body: input.body } : {}) }); }
  catch (error) { throw new Error(`${input.action} could not reach the server: ${safeMessage(error)}`); }
  if (!response.ok) {
    const detail = boundText(redactForSharing(response.text || ''), 300).text;
    const suffix = detail ? `: ${detail}` : '.';
    throw new Error(`${input.action} failed (HTTP ${response.status})${suffix}`);
  }
  if (response.text.length > MAX_TEXT) throw new Error(`${input.action} returned a response that is too large.`);
  return response.text;
}

/** Triggers a GitHub workflow_dispatch. Without approved: true it returns a preview and makes no request. */
export async function dispatchGitHubWorkflow(input: GitHubDispatchInput): Promise<{ dispatched: boolean; requiresApproval?: boolean; preview?: { method: string; url: string; body: string } }> {
  enforceCiPolicy(input.policy, 'ci:github', { approved: input.approved === true, externalSend: true });
  if (!SAFE_NAME.test(input.owner) || !SAFE_NAME.test(input.repo) || !SAFE_NAME.test(input.workflow)) throw new Error('The GitHub owner, repo or workflow name is not valid.');
  const ref = checkRef(input.ref);
  const inputs = checkInputs(input.inputs);
  const url = `https://api.github.com/repos/${encodeURIComponent(input.owner)}/${encodeURIComponent(input.repo)}/actions/workflows/${encodeURIComponent(input.workflow)}/dispatches`;
  const body = JSON.stringify({ ref, ...(Object.keys(inputs).length ? { inputs } : {}) });
  if (input.approved !== true) return { dispatched: false, requiresApproval: true, preview: { method: 'POST', url, body } };
  await request({ http: input.http, method: 'POST', url, headers: githubHeaders(input.token), body, action: 'Starting the GitHub workflow' });
  return { dispatched: true };
}

/** Triggers a GitLab pipeline through the trigger token. The token travels in the body and is never printed. */
export async function triggerGitLabPipeline(input: GitLabTriggerInput): Promise<{ triggered: boolean; requiresApproval?: boolean; pipeline?: CiRunSummary; preview?: { method: string; url: string; body: string } }> {
  enforceCiPolicy(input.policy, 'ci:gitlab', { approved: input.approved === true, externalSend: true });
  const project = input.projectPath.trim().replace(/^\/+|\/+$/g, '');
  if (!/^[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)+$/.test(project)) throw new Error('The GitLab project path is not valid.');
  checkToken(input.triggerToken, 'The GitLab trigger token');
  const ref = checkRef(input.ref);
  const variables = checkInputs(input.variables);
  const host = input.host?.trim() || 'gitlab.com';
  if (!/^[A-Za-z0-9.-]+$/.test(host)) throw new Error('The GitLab host is not valid.');
  const url = `https://${host}/api/v4/projects/${encodeURIComponent(project)}/trigger/pipeline`;
  const form = new URLSearchParams({ token: input.triggerToken, ref });
  for (const [key, value] of Object.entries(variables)) {
    const field = `variables[${key}]`;
    form.append(field, value);
  }
  const body = form.toString();
  const preview = { method: 'POST', url, body: redactForSharing(body) };
  if (input.approved !== true) return { triggered: false, requiresApproval: true, preview };
  const headers: Record<string, string> = { 'Content-Type': 'application/x-www-form-urlencoded' };
  if (input.apiToken) { checkToken(input.apiToken, 'The GitLab API token'); headers['PRIVATE-TOKEN'] = input.apiToken; }
  const text = await request({ http: input.http, method: 'POST', url, headers, body, action: 'Starting the GitLab pipeline' });
  let parsed: Record<string, unknown> = {};
  try { parsed = JSON.parse(text) as Record<string, unknown>; } catch { throw new Error('The GitLab pipeline response is not valid JSON.'); }
  const id = String(parsed.id ?? '').trim();
  if (!id) throw new Error('The GitLab pipeline response did not include a pipeline id.');
  return { triggered: true, pipeline: { id, provider: 'gitlab', status: String(parsed.status ?? 'created'), ref, url: typeof parsed.web_url === 'string' ? parsed.web_url : undefined } };
}

/** Reads one GitHub Actions run and returns a bounded status summary. */
export async function getGitHubRun(input: { owner: string; repo: string; runId: string; token?: string; http: HttpClient; policy?: AdminPolicy }): Promise<CiRunSummary> {
  enforceCiPolicy(input.policy, 'ci:github');
  if (!SAFE_NAME.test(input.owner) || !SAFE_NAME.test(input.repo) || !/^\d{1,20}$/.test(input.runId)) throw new Error('The GitHub run reference is not valid.');
  const url = `https://api.github.com/repos/${encodeURIComponent(input.owner)}/${encodeURIComponent(input.repo)}/actions/runs/${input.runId}`;
  const text = await request({ http: input.http, method: 'GET', url, headers: githubHeaders(input.token), action: 'Reading the GitHub run' });
  return parseGitHubRun(text);
}

/** Finds the newest workflow run for a workflow and branch. */
export async function findGitHubRun(input: { owner: string; repo: string; workflow: string; ref?: string; token?: string; http: HttpClient; policy?: AdminPolicy }): Promise<CiRunSummary | null> {
  enforceCiPolicy(input.policy, 'ci:github');
  if (!SAFE_NAME.test(input.owner) || !SAFE_NAME.test(input.repo) || !SAFE_NAME.test(input.workflow)) throw new Error('The GitHub workflow reference is not valid.');
  const ref = input.ref ? checkRef(input.ref) : '';
  const query = ref ? `?branch=${encodeURIComponent(ref)}&per_page=1` : '?per_page=1';
  const url = `https://api.github.com/repos/${encodeURIComponent(input.owner)}/${encodeURIComponent(input.repo)}/actions/workflows/${encodeURIComponent(input.workflow)}/runs${query}`;
  const text = await request({ http: input.http, method: 'GET', url, headers: githubHeaders(input.token), action: 'Listing GitHub runs' });
  let parsed: { workflow_runs?: Array<Record<string, unknown>> };
  try { parsed = JSON.parse(text) as { workflow_runs?: Array<Record<string, unknown>> }; } catch { throw new Error('The GitHub runs response is not valid JSON.'); }
  const run = parsed.workflow_runs?.[0];
  return run ? parseGitHubRunObject(run) : null;
}

function parseGitHubRunObject(run: Record<string, unknown>): CiRunSummary {
  const id = String(run.id ?? '').trim();
  if (!id) throw new Error('The GitHub run response did not include a run id.');
  return {
    id, provider: 'github', status: String(run.status ?? 'unknown'),
    ...(run.conclusion ? { conclusion: String(run.conclusion) } : {}),
    ...(typeof run.html_url === 'string' ? { url: run.html_url } : {}),
  };
}

function parseGitHubRun(text: string): CiRunSummary {
  let parsed: Record<string, unknown>;
  try { parsed = JSON.parse(text) as Record<string, unknown>; } catch { throw new Error('The GitHub run response is not valid JSON.'); }
  return parseGitHubRunObject(parsed);
}

/** Reads one GitLab pipeline. */
export async function getGitLabPipeline(input: { projectPath: string; pipelineId: string; apiToken?: string; host?: string; http: HttpClient; policy?: AdminPolicy }): Promise<CiRunSummary> {
  enforceCiPolicy(input.policy, 'ci:gitlab');
  const project = input.projectPath.trim().replace(/^\/+|\/+$/g, '');
  if (!/^[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)+$/.test(project) || !/^\d{1,20}$/.test(input.pipelineId)) throw new Error('The GitLab pipeline reference is not valid.');
  const host = input.host?.trim() || 'gitlab.com';
  if (!/^[A-Za-z0-9.-]+$/.test(host)) throw new Error('The GitLab host is not valid.');
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (input.apiToken) { checkToken(input.apiToken, 'The GitLab API token'); headers['PRIVATE-TOKEN'] = input.apiToken; }
  const url = `https://${host}/api/v4/projects/${encodeURIComponent(project)}/pipelines/${input.pipelineId}`;
  const text = await request({ http: input.http, method: 'GET', url, headers, action: 'Reading the GitLab pipeline' });
  let parsed: Record<string, unknown>;
  try { parsed = JSON.parse(text) as Record<string, unknown>; } catch { throw new Error('The GitLab pipeline response is not valid JSON.'); }
  return {
    id: String(parsed.id ?? input.pipelineId), provider: 'gitlab', status: String(parsed.status ?? 'unknown'),
    ...(typeof parsed.ref === 'string' ? { ref: parsed.ref } : {}),
    ...(typeof parsed.web_url === 'string' ? { url: parsed.web_url } : {}),
  };
}

/** Polls bounded times until a CI run reaches a terminal status. It stops on timeout without inventing a result. */
const TERMINAL_CI = new Set(['success', 'failure', 'failed', 'cancelled', 'canceled', 'skipped', 'timed_out', 'neutral', 'completed', 'manual']);

export async function pollCiRun<T extends CiRunSummary>(fetchRun: () => Promise<T>, options: PollOptions = {}): Promise<{ run: T | null; attempts: number; timedOut: boolean }> {
  const maxAttempts = clampInt(options.maxAttempts, 20, [1, 100]);
  const intervalMs = clampInt(options.intervalMs, 5_000, [0, 300_000]);
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  let run: T | null = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    run = await fetchRun();
    if (TERMINAL_CI.has(run.status.toLowerCase())) return { run, attempts: attempt, timedOut: false };
    if (attempt < maxAttempts) await sleep(intervalMs);
  }
  return { run, attempts: maxAttempts, timedOut: !TERMINAL_CI.has((run?.status ?? '').toLowerCase()) };
}
