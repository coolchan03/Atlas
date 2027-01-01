/** CI triggers: approval gate, safe inputs, GitHub and GitLab dispatch/polling, bounded redacted errors. */
import {
  dispatchGitHubWorkflow, findGitHubRun, getGitHubRun, getGitLabPipeline, pollCiRun, triggerGitLabPipeline,
} from '../../../src/coding/parity/ciTriggers';
import type { HttpClient, HttpResult } from '../../../src/coding/parity/types';
import { EMPTY_ADMIN_POLICY } from '../../../src/admin/policy';

function json(status: number, body: unknown): HttpResult {
  return { ok: status >= 200 && status < 300, status, text: typeof body === 'string' ? body : JSON.stringify(body) };
}
function mockHttp(handler: (method: string, url: string, options?: { headers?: Record<string, string>; body?: string }) => HttpResult) {
  const request = jest.fn(handler);
  return { client: { request } as unknown as HttpClient, request };
}

it('previews a GitHub workflow dispatch without a request until approved', async () => {
  const http = mockHttp(() => json(204, ''));
  const waiting = await dispatchGitHubWorkflow({ owner: 'acme', repo: 'app', workflow: 'ci.yml', ref: 'main', inputs: { env: 'test' }, token: 'ghp_token', http: http.client });
  expect(waiting).toMatchObject({ dispatched: false, requiresApproval: true });
  expect(waiting.preview?.url).toBe('https://api.github.com/repos/acme/app/actions/workflows/ci.yml/dispatches');
  expect(JSON.parse(waiting.preview?.body ?? '{}')).toEqual({ ref: 'main', inputs: { env: 'test' } });
  expect(http.request).not.toHaveBeenCalled();
  expect(waiting.preview?.body).not.toContain('ghp_token');

  const sent = await dispatchGitHubWorkflow({ owner: 'acme', repo: 'app', workflow: 'ci.yml', ref: 'release/1.2', inputs: { env: 'test' }, token: 'ghp_token', http: http.client, approved: true });
  expect(sent).toEqual({ dispatched: true });
  expect(http.request).toHaveBeenCalledWith('POST', 'https://api.github.com/repos/acme/app/actions/workflows/ci.yml/dispatches', expect.objectContaining({
    headers: expect.objectContaining({ Authorization: 'Bearer ghp_token' }),
    body: JSON.stringify({ ref: 'release/1.2', inputs: { env: 'test' } }),
  }));
});

it('validates workflow names, refs, inputs and redacts failed GitHub responses', async () => {
  const http = mockHttp(() => json(401, { message: 'bad token ghp_abcdefghijklmnopqrstuvwxyz123456' }));
  const base = { owner: 'acme', repo: 'app', workflow: 'ci.yml', ref: 'main', http: http.client, approved: true };
  await expect(dispatchGitHubWorkflow({ ...base, owner: '../evil' })).rejects.toThrow(/not valid/);
  await expect(dispatchGitHubWorkflow({ ...base, ref: '-oops' })).rejects.toThrow(/not safe/);
  await expect(dispatchGitHubWorkflow({ ...base, inputs: { 'bad name': 'x' } })).rejects.toThrow(/input name/);
  await expect(dispatchGitHubWorkflow({ ...base, inputs: { env: 'x'.repeat(3_000) } })).rejects.toThrow(/too long/);
  await expect(dispatchGitHubWorkflow({ ...base, token: 'bad\nheader' })).rejects.toThrow(/not valid/);
  let error = '';
  try { await dispatchGitHubWorkflow({ ...base, token: 'ghp_token' }); } catch (caught) { error = (caught as Error).message; }
  expect(error).toContain('HTTP 401');
  expect(error).not.toContain('ghp_abcdefghijklmnopqrstuvwxyz123456');
  expect(error.length).toBeLessThan(500);
});

it('previews and triggers a GitLab pipeline with the trigger token only in the request body', async () => {
  const http = mockHttp(() => json(201, { id: 99, status: 'created', web_url: 'https://gitlab.com/group/app/-/pipelines/99' }));
  const input = { projectPath: 'group/app', ref: 'main', triggerToken: 'trigger-secret-value', variables: { ENV: 'test' }, host: 'gitlab.com', http: http.client };
  const waiting = await triggerGitLabPipeline(input);
  expect(waiting).toMatchObject({ triggered: false, requiresApproval: true });
  expect(waiting.preview?.body ?? '').not.toContain('trigger-secret-value');
  expect(http.request).not.toHaveBeenCalled();

  const done = await triggerGitLabPipeline({ ...input, approved: true });
  expect(done.triggered).toBe(true);
  expect(done.pipeline).toMatchObject({ id: '99', provider: 'gitlab', status: 'created' });
  const firstCall = http.request.mock.calls[0]!;
  const body = new URLSearchParams(firstCall[2]?.body);
  expect(body.get('token')).toBe('trigger-secret-value');
  expect(body.get('ref')).toBe('main');
  expect(body.get('variables[ENV]')).toBe('test');
  expect(firstCall[1]).toBe('https://gitlab.com/api/v4/projects/group%2Fapp/trigger/pipeline');
  await expect(triggerGitLabPipeline({ ...input, projectPath: 'nope', approved: true })).rejects.toThrow(/project path/);
  await expect(triggerGitLabPipeline({ ...input, triggerToken: '', approved: true })).rejects.toThrow(/trigger token/);
  await expect(triggerGitLabPipeline({ ...input, host: 'evil host', approved: true })).rejects.toThrow(/host/);
});

it('rejects missing pipeline ids and invalid responses', async () => {
  const missing = mockHttp(() => json(201, { status: 'created' }));
  await expect(triggerGitLabPipeline({ projectPath: 'group/app', ref: 'main', triggerToken: 'token-value', http: missing.client, approved: true })).rejects.toThrow(/pipeline id/);
  const invalid = mockHttp(() => json(201, 'not json'));
  await expect(triggerGitLabPipeline({ projectPath: 'group/app', ref: 'main', triggerToken: 'token-value', http: invalid.client, approved: true })).rejects.toThrow(/not valid JSON/);
});

it('reads GitHub and GitLab runs and finds the latest GitHub workflow run', async () => {
  const http = mockHttp((method, url) => {
    if (url.includes('/actions/runs/55')) return json(200, { id: 55, status: 'completed', conclusion: 'success', html_url: 'https://github.com/acme/app/actions/runs/55' });
    if (url.includes('/actions/workflows/ci.yml/runs')) return json(200, { workflow_runs: [{ id: 77, status: 'in_progress', html_url: 'https://github.com/acme/app/actions/runs/77' }] });
    if (url.includes('/pipelines/99')) return json(200, { id: 99, status: 'running', ref: 'main', web_url: 'https://gitlab.com/group/app/-/pipelines/99' });
    return json(404, {});
  });
  const gh = await getGitHubRun({ owner: 'acme', repo: 'app', runId: '55', token: 'ghp_token', http: http.client });
  expect(gh).toMatchObject({ id: '55', provider: 'github', status: 'completed', conclusion: 'success' });
  const latest = await findGitHubRun({ owner: 'acme', repo: 'app', workflow: 'ci.yml', ref: 'main', token: 'ghp_token', http: http.client });
  expect(latest).toMatchObject({ id: '77', status: 'in_progress' });
  const gl = await getGitLabPipeline({ projectPath: 'group/app', pipelineId: '99', apiToken: 'glpat-token', http: http.client });
  expect(gl).toMatchObject({ id: '99', provider: 'gitlab', status: 'running', ref: 'main' });
  await expect(getGitHubRun({ owner: 'acme', repo: 'app', runId: 'x', http: http.client })).rejects.toThrow(/run reference/);
  await expect(getGitLabPipeline({ projectPath: 'bad', pipelineId: '99', http: http.client })).rejects.toThrow(/pipeline reference/);
});

it('polls until a terminal status, handles timeout and uses injectable sleep', async () => {
  const sequence = [
    { id: '1', provider: 'github' as const, status: 'queued' },
    { id: '1', provider: 'github' as const, status: 'in_progress' },
    { id: '1', provider: 'github' as const, status: 'completed', conclusion: 'success' },
  ];
  const fetchRun = jest.fn(async () => sequence.shift() ?? sequence[0]);
  const sleep = jest.fn(async () => undefined);
  const result = await pollCiRun(fetchRun, { maxAttempts: 5, intervalMs: 10, sleep });
  expect(result).toMatchObject({ timedOut: false, attempts: 3, run: { status: 'completed' } });
  expect(sleep).toHaveBeenCalledTimes(2);

  const stuck = jest.fn(async () => ({ id: '2', provider: 'gitlab' as const, status: 'running' }));
  const timeout = await pollCiRun(stuck, { maxAttempts: 3, intervalMs: 0, sleep });
  expect(timeout).toMatchObject({ timedOut: true, attempts: 3, run: { status: 'running' } });
  expect(stuck).toHaveBeenCalledTimes(3);
  const failed = await pollCiRun(async () => ({ id: '3', provider: 'gitlab' as const, status: 'failed' }), { sleep });
  expect(failed).toMatchObject({ timedOut: false, attempts: 1 });
});

it('enforces admin policy for CI triggers and reads', async () => {
  const http = mockHttp(() => json(204, ''));
  const blocked = { ...EMPTY_ADMIN_POLICY, blockedTools: ['ci:github'] };
  await expect(dispatchGitHubWorkflow({ owner: 'acme', repo: 'app', workflow: 'ci.yml', ref: 'main', http: http.client, approved: true, policy: blocked })).rejects.toThrow(/blocked by policy/);
  expect(http.request).not.toHaveBeenCalled();
  await expect(dispatchGitHubWorkflow({ owner: 'acme', repo: 'app', workflow: 'ci.yml', ref: 'main', http: http.client, policy: { ...EMPTY_ADMIN_POLICY, offlineOnly: true } })).rejects.toThrow(/Offline-only/);
  await expect(getGitHubRun({ owner: 'acme', repo: 'app', runId: '1', http: http.client, policy: blocked })).rejects.toThrow(/blocked by policy/);
  const approvalPolicy = { ...EMPTY_ADMIN_POLICY, requireApprovalForExternalSend: true };
  const preview = await triggerGitLabPipeline({ projectPath: 'group/app', ref: 'main', triggerToken: 'token-value', http: http.client, policy: approvalPolicy });
  expect(preview).toMatchObject({ triggered: false, requiresApproval: true });
  expect(http.request).not.toHaveBeenCalled();
});
